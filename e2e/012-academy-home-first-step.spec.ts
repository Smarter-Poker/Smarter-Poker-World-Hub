import { expect, test } from '@playwright/test';
import { advanceGuestCheckpoint } from './fixtures/academyGuestCheckpoint';
import { installRealtimeSessionGuard } from './fixtures/realtimeSessionGuard';
import { pinAcademyEntryVariant } from './fixtures/academyEntryVariant';
import { ENTRY_EXPERIMENT_KEY } from '../src/lib/academy/entryExperiment.mjs';
import { foundationPages } from '../src/content/academy/cardFoundations.mjs';
import { getLessonContent } from '../src/content/academy/lessonsIndex.js';

test.use({ storageState: { cookies: [], origins: [] } });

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
  // The first screen is an A/B test; these specs read the Lesson screen.
  await pinAcademyEntryVariant(context, 'a');
});

test('the Promise first screen describes the free course, keeps the same Start button and the same card height', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/hub/poker-academy');
  const lessonStack = page.locator('[data-academy-entry="a"]');
  await expect(lessonStack).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Meet The Cards' })).toBeVisible();
  const lessonHeight = await lessonStack.evaluate(el => el.getBoundingClientRect().height);

  // A visitor who drew the Promise screen: the stored draw decides, on this visit and the next.
  await page.evaluate(key => window.localStorage.setItem(key, JSON.stringify({ variant: 'b', exposed: false, started: false })), ENTRY_EXPERIMENT_KEY);
  await page.reload();
  const promiseStack = page.locator('[data-academy-entry="b"]');
  await expect(promiseStack).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Learn Poker From Your First Hand' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Meet The Cards' })).toHaveCount(0);
  await expect(promiseStack).toContainText(/\d+ Short Lessons In \d+ Chapters\. Lesson 1 Takes About \d+ Minutes\./);
  const start = page.getByRole('link', { name: 'Start My First Lesson', exact: true });
  await expect(start).toHaveAttribute('href', /course-1-1\?lesson=lesson-1-1-1$/);
  expect(await promiseStack.evaluate(el => el.getBoundingClientRect().height)).toBeCloseTo(lessonHeight, 0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  // The draw is kept: another visit shows the same screen.
  await page.reload();
  await expect(page.locator('[data-academy-entry="b"]')).toHaveCount(1);
});

test('a fresh phone opens each Academy destination without starting a lesson', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const response = await page.goto('/hub/poker-academy');
  expect(response?.status()).toBe(200);

  const start = page.getByRole('link', { name: 'Start My First Lesson', exact: true });
  await expect(start).toHaveAttribute('href', /course-1-1\?lesson=lesson-1-1-1$/);
  await expect(page.getByRole('heading', { name: 'Meet The Cards' })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Poker Academy', exact: true });
  await expect(nav.getByRole('link')).toHaveText(['Home', 'Chapters', 'Videos', 'Practice', 'My Study']);
  expect(await nav.getByRole('link').evaluateAll(links => links.every(link => {
    const box = link.getBoundingClientRect();
    return parseFloat(getComputedStyle(link).fontSize) >= 16 && box.left >= 0 && box.right <= innerWidth + 1;
  }))).toBe(true);
  expect(await start.evaluate(link => parseFloat(getComputedStyle(link).fontSize))).toBeGreaterThanOrEqual(18);
  expect(await page.locator('main#main').evaluate(main => parseFloat(getComputedStyle(main).paddingBottom))).toBeLessThanOrEqual(20);
  await expect(page.getByRole('region', { name: 'Course Overview' }).getByRole('button')).toHaveCount(6);
  await expect(page.locator('#video-library')).toHaveCount(0);
  await expect(page.getByText('Glossary & Study Tools', { exact: true })).toHaveCount(0);
  const sample = page.getByRole('link', { name: 'Try A Sample Hand', exact: true });
  await sample.click();
  const sampleHand = page.getByRole('region', { name: 'An Illustrated Hold’em Hand' });
  await expect(sampleHand).toBeVisible();
  const holeCard = sampleHand.getByRole('img', { name: /ace of hearts/i });
  expect(await holeCard.evaluate(card => card.getBoundingClientRect().width)).toBeGreaterThanOrEqual(70);
  await nav.getByRole('link', { name: 'Videos' }).click();
  const library = page.locator('#video-library');
  await expect(library).toBeVisible();
  const guides = library.getByRole('button', { name: /Watch Club Arena Guide/i });
  await expect(guides).toHaveCount(54);
  expect(await guides.first().locator('img').evaluate(image => image.getBoundingClientRect().width)).toBeGreaterThanOrEqual(70);
  expect(await guides.first().locator('strong').evaluate(title => parseFloat(getComputedStyle(title).fontSize))).toBeGreaterThanOrEqual(18);
  await library.getByRole('button', { name: /Lesson Examples/i }).click();
  await expect(guides).toHaveCount(28);
  await expect(guides.filter({ hasText: 'Meet The Cards: Rank, Suit And Your Best Five' })).toHaveCount(1);
  await expect(guides.filter({ hasText: 'Play Your First Real Session' })).toHaveCount(1);
  await library.getByRole('button', { name: /On-Demand Guides/i }).click();
  await expect(library.getByRole('button', { name: /Watch Club Arena Guide/i })).toHaveCount(26);
  await library.getByRole('button', { name: /Watch Club Arena Guide/i }).first().click();
  await expect(library.locator('video')).toBeVisible();
  await nav.getByRole('link', { name: 'My Study' }).click();
  await expect(page.getByText('Glossary & Study Tools', { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const glossary = page.getByText('Glossary & Study Tools', { exact: true });
  expect(await glossary.evaluate(summary => parseFloat(getComputedStyle(summary).fontSize))).toBeGreaterThanOrEqual(18);
  await nav.getByRole('link', { name: 'Home' }).click();
  await expect(start).toBeVisible();
  await expect(page.getByRole('link', { name: 'Continue Learning', exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a reader jumps by lesson number and returns to their actual last lesson', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/hub/poker-academy');
  await expect(page.getByRole('heading', { name: 'Course Overview' })).toBeVisible();
  const jump = page.getByRole('region', { name: 'Jump To Lesson' });
  const input = jump.getByLabel('Lesson Number');
  for (const value of ['0', '1.5', '101', 'abc']) {
    await input.fill(value);
    await input.press('Enter');
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(page).toHaveURL(/\/hub\/poker-academy$/);
  }
  await input.fill('100');
  await expect(jump).toContainText('Lesson 100');
  await expect(jump).toContainText('Chapter 5');
  await input.fill('2');
  await expect(jump).toContainText('How A Hand Is Won');
  await expect(jump.getByRole('button', { name: 'Go', exact: true })).toBeDisabled();
  await input.press('Enter');
  await expect(page).toHaveURL(/\/hub\/poker-academy$/);
  await page.getByRole('link', { name: 'Start My First Lesson' }).click();
  const next = page.getByRole('navigation', { name: 'Lesson pages' }).getByRole('button', { name: 'Next' });
  const map = page.locator('details').filter({ has: page.getByText('Lesson Map', { exact: true }) }).last();
  await map.locator('summary').click();
  await expect(map.locator('button').nth(1)).toBeDisabled();
  await map.locator('summary').click();
  await page.getByText('Watch Lesson Preview', { exact: true }).click();
  const preview = page.locator('[data-reader-screen] video');
  await expect(preview).toHaveAttribute('src', /openers\/meet-the-cards\.mp4$/);
  await preview.evaluate(async (v: HTMLVideoElement) => { v.muted = true; await v.play(); });
  await page.getByText('Review Step By Step', { exact: true }).click();
  const steps = page.locator('details[open]').filter({ has: page.getByText('Review Step By Step', { exact: true }) }).last();
  await preview.evaluate((v: HTMLVideoElement) => { v.pause(); v.currentTime = 0; });
  await steps.locator('button').nth(3).click();
  await expect.poll(() => preview.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(6);
  await page.getByText('Close Preview', { exact: true }).click();
  for (let step = 2; step <= foundationPages.length + 1; step++) {
    await advanceGuestCheckpoint(next);
    await expect(page).toHaveURL(new RegExp('step=' + step + '$'));
    if (step === 4) {
      const deal = page.getByText('Replay The Deal', { exact: true });
      await deal.click();
      const replay = deal.locator('..');
      for (const [street, count] of [['Flop', 3], ['Turn', 4], ['River', 5], ['Flop', 3]] as const) {
        await replay.getByRole('button', { name: street, exact: true }).click();
        await expect(replay.locator('[role="img"]')).toHaveCount(count);
      }
      await deal.click();
    }
  }
  await page.locator('[data-reader-screen="practice"]').getByRole('button', { name: /^the two queens$/i }).click();
  await advanceGuestCheckpoint(next);
  const check = getLessonContent('lesson-1-1-1').quickCheck;
  await page.locator('[data-reader-screen="check"] button[aria-pressed]').nth(check.answerIndex).click();
  await advanceGuestCheckpoint(next);
  await expect(page).toHaveURL(/lesson=lesson-1-1-2$/);
  await page.goto('/hub/poker-academy');
  await input.fill('2');
  await expect(jump.getByRole('button', { name: 'Go', exact: true })).toBeEnabled();
  await input.press('Enter');
  await expect(page).toHaveURL(/course-1-1\?lesson=lesson-1-1-2$/);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('sp_academy_last_visited_v1') || '{}').lessonId)).toBe('lesson-1-1-2');
  const pager = page.getByRole('navigation', { name: 'Lesson pages' });
  // The address changes a moment before the page does. Read the new title, never the old one.
  const title = page.locator('article[data-academy-reader] h1');
  const cover = await title.innerText();
  await advanceGuestCheckpoint(pager.getByRole('button', { name: /^Next\b/ }));
  await expect(page).toHaveURL(/lesson=lesson-1-1-2&step=2$/);
  await expect(title).not.toHaveText(cover);
  const topic = await title.innerText();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('sp_academy_last_visited_v1') || '{}').readerPage)).toBe(2);
  await page.goto('/hub/poker-academy');
  await expect(page.getByRole('heading', { name: /^How A Hand Is Won$/i })).toBeVisible();
  await expect(page.getByText(/Lesson 2 Of 100/i).first()).toBeVisible();
  const resume = page.getByRole('link', { name: 'Continue Learning' });
  await expect(resume).toHaveAttribute('href', /lesson=lesson-1-1-2&step=2$/);
  await resume.click();
  await expect(page.locator('article[data-academy-reader] h1')).toHaveText(topic);
  await page.goto('/hub/poker-academy');
  await page.getByRole('region', { name: 'Course Overview' }).getByRole('button', { name: /After The Flop/i }).click();
  await expect(page.locator('#academy-chapter h3')).toHaveText('After The Flop');
});

test('an open Academy follows account changes and discards a delayed progress response after sign-out', async ({ page }) => {
  let received!: () => void;
  let release!: () => void;
  const requested = new Promise<void>(resolve => { received = resolve; });
  const delayed = new Promise<void>(resolve => { release = resolve; });
  const uid = 'a8000000-0000-4000-8000-000000000001';
  const cacheKey = 'sp_academy_progress_cache_v1';
  await page.route('**/api/training/academy/progress', async route => {
    received();
    await delayed;
    await route.fulfill({ json: { success: true, userId: uid, completedLessonIds: ['lesson-1-1-1'], bestScoresByTarget: {} } });
  });
  await page.goto('/hub/poker-academy');
  const first = page.getByRole('link', { name: 'Start My First Lesson', exact: true });
  await expect(first).toBeVisible();
  // Home renders the guest link on the server. Wait for its interactive page preview before sending a storage event.
  const jump = page.getByRole('region', { name: 'Jump To Lesson' });
  const lessonNumber = jump.getByLabel('Lesson Number');
  await expect(async () => {
    await lessonNumber.fill('');
    await lessonNumber.fill('2');
    await expect(jump).toContainText('How A Hand Is Won', { timeout: 1000 });
  }).toPass({ timeout: 15000 });
  await page.evaluate(id => {
    const payload = btoa(JSON.stringify({ sub: id, exp: Math.floor(Date.now() / 1000) + 3600 }));
    localStorage.setItem('smarter-poker-auth', JSON.stringify({
      access_token: 'eyJhbGciOiJIUzI1NiJ9.' + payload + '.mock', user: { id }, expires_at: Math.floor(Date.now() / 1000) + 3600,
    }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'smarter-poker-auth' }));
  }, uid);
  try {
    await requested;
    await expect(page.getByText('Loading Your Progress…')).toBeVisible();
    await page.evaluate(() => {
      localStorage.removeItem('smarter-poker-auth');
      localStorage.removeItem('sp-cached-header-user');
      window.dispatchEvent(new StorageEvent('storage', { key: 'smarter-poker-auth' }));
    });
    await expect(first).toBeVisible();
    const response = page.waitForResponse('**/api/training/academy/progress');
    release();
    await response;
    await expect(page.getByRole('link', { name: 'Continue Learning' })).toHaveCount(0);
    expect(await page.evaluate(key => localStorage.getItem(key), cacheKey)).toBeNull();
  } finally {
    release();
  }
});
