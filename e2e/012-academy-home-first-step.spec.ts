import { expect, test } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

test('Academy home presents one first lesson and keeps other destinations optional', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const response = await page.goto('/hub/poker-academy');
  expect(response?.status()).toBe(200);

  const start = page.getByRole('link', { name: 'Start My First Lesson' });
  await expect(start).toHaveAttribute('href', /course-1-1\?lesson=lesson-1-1-1$/);
  await expect(start).toBeVisible();
  const guide = page.getByText('Explore The Beginner Guide', { exact: true });
  const fiveSkills = page.getByRole('region', { name: 'Five Skills For Your First Table' });
  await expect(fiveSkills).toBeVisible();
  await expect(fiveSkills.getByRole('link', { name: /Start the five skills/i })).toBeHidden();
  await guide.click();
  await fiveSkills.getByText('Explore The Optional Five-Skill Path').click();
  await expect(fiveSkills.getByRole('link', { name: /Start the five skills/i })).toBeVisible();

  const navigation = page.getByRole('navigation', { name: 'Poker Academy', exact: true });
  await expect(navigation.getByRole('link', { name: 'Course Home' })).toBeHidden();
  await expect(navigation.getByRole('link', { name: 'Practice Table' })).toBeHidden();
  await expect(navigation.getByText('More Academy')).toBeVisible();

  const chapterMap = page.getByText(/Browse all 5 chapters and 100 lessons/i);
  await expect(chapterMap).toBeVisible();
  await expect(page.getByRole('button', { name: 'Chapter 2 Table Rules' })).toBeHidden();
  await navigation.getByText('More Academy').click();
  await expect(navigation.getByRole('link', { name: 'Practice Table' }))
    .toHaveAttribute('href', '/hub/training/academy/felt-lab');
  await expect(navigation.getByRole('link', { name: 'Training Games' }))
    .toHaveAttribute('href', '/hub/training');
  await expect(navigation.getByRole('link', { name: 'Roadmaps' }))
    .toHaveAttribute('href', '/learn/roadmaps');
  await navigation.getByText('More Academy').click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await chapterMap.click();
  await expect(page.getByRole('button', { name: 'Chapter 2 Table Rules' })).toBeVisible();
  await page.getByRole('button', { name: 'Chapter 2 Table Rules' }).click();
  await expect(page.locator('#academy-chapter h3')).toHaveText('Table Rules');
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
  await expect(page.getByText('Last Opened', { exact: true })).toBeVisible();
  await expect(page.getByText('Page 2 Of 100 · Chapter 1')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Continue Learning' })).toHaveAttribute('href', /lesson=lesson-1-1-2$/);
  await page.getByRole('region', { name: 'Course Overview' }).getByRole('button', { name: /After The Flop/i }).click();
  await expect(page.locator('#academy-chapter h3')).toHaveText('After The Flop');
});
