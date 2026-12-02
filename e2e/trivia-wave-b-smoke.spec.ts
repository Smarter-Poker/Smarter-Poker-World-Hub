import { test, expect } from '@playwright/test';

const TRIVIA_SMOKE_ROUTES = [
  '/hub/trivia',
  '/hub/trivia/tournaments',
  '/hub/trivia/pvp',
  '/hub/trivia/study',
  '/hub/trivia/stats',
  '/hub/trivia/quiz',
  '/hub/trivia/quiz/icm-bubble-basics',
  '/hub/trivia/quiz/pot-odds-and-equity',
  '/hub/trivia/quiz/river-bluff-catching',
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

    test('public quiz library filters topics and leaderboard switches Nightly Season tab cleanly', async ({ page }) => {
      const quizResp = await page.goto('/hub/trivia/quiz', { waitUntil: 'domcontentloaded' });
      expect(quizResp?.status()).toBe(200);
      await expect(page.locator('[data-public-quiz-index="true"]')).toBeVisible();
      const advBtn = page.locator('[data-quiz-level-filter="advanced"]');
      await expect(advBtn).toBeVisible();
      await advBtn.click();
      await expect(advBtn).toHaveAttribute('aria-pressed', 'true');

      const lbResp = await page.goto('/hub/trivia/leaderboard', { waitUntil: 'domcontentloaded' });
      expect(lbResp?.status()).toBe(200);
      const seasonTab = page.locator('[data-nightly-season-board="true"]');
      await expect(seasonTab).toBeVisible();
      await seasonTab.click();
      await expect(seasonTab).toHaveAttribute('aria-pressed', 'true');
    });

    test('settings renders Shot-Clock Ticks toggle and tournaments accepts round deep-link cleanly', async ({ page }) => {
      const settingsResp = await page.goto('/hub/trivia/settings', { waitUntil: 'domcontentloaded' });
      expect(settingsResp?.status()).toBe(200);
      await expect(page.locator('#trivia-setting-shot-clock-ticks')).toBeVisible();

      const tournResp = await page.goto('/hub/trivia/tournaments?round=2&tab=bracket', { waitUntil: 'domcontentloaded' });
      expect(tournResp?.status()).toBe(200);
    });

    test('public quiz score challenge banner, next-quiz cards, and ?format=md mirror work cleanly', async ({ page, request }) => {
      const challengeResp = await page.goto('/hub/trivia/quiz/river-bluff-catching?targetScore=4', { waitUntil: 'domcontentloaded' });
      expect(challengeResp?.status()).toBe(200);
      await expect(page.locator('[data-quiz-target-challenge="true"]')).toContainText('4 / 5');
      await expect(page.locator('[data-quiz-next-recommended="true"]')).toBeVisible();

      const mdResp = await request.get('/hub/trivia/quiz/river-bluff-catching?format=md');
      expect(mdResp.status()).toBe(200);
      expect(mdResp.headers()['content-type'] || '').toContain('text/markdown');
      const mdBody = await mdResp.text();
      expect(mdBody).toContain('# River Bluff Catching Quiz');
    });
  });
}
