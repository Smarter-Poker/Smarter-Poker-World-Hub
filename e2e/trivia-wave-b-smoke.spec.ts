import { test, expect } from '@playwright/test';

const TRIVIA_SMOKE_ROUTES = [
  '/hub/trivia',
  '/hub/trivia/tournaments',
  '/hub/trivia/pvp',
  '/hub/trivia/study',
  '/hub/trivia/stats',
  '/hub/trivia/quiz/icm-bubble-basics',
  '/hub/trivia/quiz/pot-odds-and-equity',
];

const VIEWPORTS = [
  { name: 'mobile-390x844', width: 390, height: 844 },
  { name: 'desktop-1440x900', width: 1440, height: 900 },
];

for (const viewport of VIEWPORTS) {
  test.describe(`Trivia Wave B Smoke (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    for (const route of TRIVIA_SMOKE_ROUTES) {
      test(`renders ${route} cleanly without horizontal overflow or uncaught errors`, async ({ page }) => {
        const pageErrors: string[] = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        const response = await page.goto(route, { waitUntil: 'domcontentloaded' });
        expect(response?.status(), `Expected HTTP 200 on ${route}`).toBe(200);

        await page.waitForTimeout(500);

        const overflow = await page.evaluate(() => {
          const docWidth = document.documentElement.scrollWidth;
          const winWidth = window.innerWidth;
          return { docWidth, winWidth, overflowPx: docWidth - winWidth };
        });

        expect(
          overflow.overflowPx,
          `Horizontal overflow on ${route} at ${viewport.name}: scrollWidth=${overflow.docWidth} vs innerWidth=${overflow.winWidth}`,
        ).toBeLessThanOrEqual(2);
        expect(pageErrors, `Uncaught pageerrors on ${route}: ${pageErrors.join(' | ')}`).toEqual([]);
      });
    }

    test('interactive public SEO quiz reveals instant explanation on answer tap', async ({ page }) => {
      const response = await page.goto('/hub/trivia/quiz/icm-bubble-basics', { waitUntil: 'domcontentloaded' });
      expect(response?.status()).toBe(200);

      const firstOption = page.locator('[data-quiz-option="icm-q1-0"]');
      await expect(firstOption).toBeVisible();
      await firstOption.click();

      const explanation = page.locator('[data-quiz-explanation="icm-q1"]');
      await expect(explanation).toBeVisible();
      await expect(explanation).toContainText('Correct:');
    });
  });
}
