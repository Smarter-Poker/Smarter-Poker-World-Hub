import { devices, expect, test } from '@playwright/test';
import { JUMP_LIMIT, measureLoadingJump } from './support/loadingJump';

/**
 * The pages that draw a loading screen first. Each of these threw its page down the phone
 * when the real content arrived (0.11 to 0.39, 2027-01-02). The live check
 * (e2e/loading-jump-live.spec.ts) measures every public Hub page every four hours.
 */
const ROUTES = [
  '/hub/trivia/cash', '/hub/trivia/mtt', '/hub/trivia/icm', '/hub/trivia/gto',
  '/hub/poker-series', '/hub/poker-tours', '/hub/poker-near-me/lobby', '/hub/promotions',
  '/hub/training/position-mastery', '/hub/training/tilt-guard', '/hub/training/autopilot', '/hub/training/gto-news',
  '/hub/personal-assistant/sandbox',
];
const { defaultBrowserType: _browser, ...phone } = devices['Pixel 5'];
const base = process.env.NEXT_PUBLIC_BASE_URL || process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000';

for (const route of ROUTES) {
  test(`the page does not jump while it loads: ${route}`, async ({ browser }) => {
    test.setTimeout(90_000);
    const seen = await measureLoadingJump(browser, new URL(route, base).toString(), phone);
    expect(seen.status, `${route} opened`).toBe(200);
    expect(seen.held, 'the scripts were held back, so the loading screen was drawn').toBeGreaterThan(0);
    expect(seen.missing, 'every script and style arrived').toEqual([]);
    expect(seen.jump, `${route} moved: ${JSON.stringify(seen.moves)}`).toBeLessThanOrEqual(JUMP_LIMIT);
  });
}
