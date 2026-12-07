/**
 * Zero-`pageerror` browser canary for high-traffic World Hub routes.
 *
 * Covers `/hub/messenger`, `/hub/poker-near-me/lobby`, and a representative
 * venue detail page (`/hub/venues/1828`) so minified TDZ (`Cannot access '...'
 * before initialization`), uncaught `TypeError`, React `#185` / maximum update
 * depth loops, and error-boundary fallbacks fail PR CI automatically.
 */
import { expect, test } from '@playwright/test';
import { installRealtimeSessionGuard } from './fixtures/realtimeSessionGuard';

test.use({
  storageState: { cookies: [], origins: [] },
  serviceWorkers: 'block',
  contextOptions: { reducedMotion: 'reduce' },
});

const CANARY_ROUTES = [
  { name: 'Messenger', path: '/hub/messenger' },
  { name: 'Poker Near Me Lobby (Venues Directory)', path: '/hub/poker-near-me/lobby' },
  { name: 'Representative Venue Detail', path: '/hub/venues/1828' },
];

const FATAL_CONSOLE_PATTERNS = [
  /Minified React error #185/i,
  /Maximum update depth exceeded/i,
  /Cannot access ['"`][^'"`]+['"`] before initialization/i,
  /ChunkLoadError/i,
];

test.beforeEach(async ({ page, baseURL, context }) => {
  await installRealtimeSessionGuard(context);
  const origin = new URL(baseURL!).origin;
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    // Stub direct PostgREST traffic so placeholder-Supabase CI runs stay deterministic.
    if (url.pathname.startsWith('/rest/v1/')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: request.headers().accept?.includes('vnd.pgrst.object') ? 'null' : '[]',
      });
    }
    if (url.origin === origin) {
      return route.continue();
    }
    return route.abort();
  });
});

test.describe('High-traffic Hub routes zero-pageerror canary', () => {
  for (const target of CANARY_ROUTES) {
    test(`${target.name} (${target.path}) hydrates with zero pageerrors`, async ({ page }) => {
      const pageErrors: string[] = [];
      const fatalConsoleErrors: string[] = [];

      page.on('pageerror', (err) => {
        pageErrors.push(err?.stack || err?.message || String(err));
      });

      page.on('console', (msg) => {
        if (msg.type() !== 'error') return;
        const text = msg.text();
        if (FATAL_CONSOLE_PATTERNS.some((re) => re.test(text))) {
          fatalConsoleErrors.push(text);
        }
      });

      const response = await page.goto(target.path, {
        waitUntil: 'domcontentloaded',
        timeout: 30_000,
      });

      expect(response, `No HTTP response for ${target.path}`).not.toBeNull();
      expect(
        response!.status(),
        `Unexpected HTTP ${response!.status()} on ${target.path}`,
      ).toBeLessThan(400);

      // Give React hydration, lazy effects, and initial microtasks time to settle
      // so post-hydration TDZ / TypeError / React #185 loops surface reliably.
      await page.waitForLoadState('load', { timeout: 15_000 }).catch(() => {});
      await page.waitForTimeout(1500);

      await expect(page.getByText(/application error/i)).toHaveCount(0);
      await expect(page.getByText('Temporarily Unavailable', { exact: true })).toHaveCount(0);

      const bodyTextLength = await page.evaluate(() => document.body.innerText.trim().length);
      expect(
        bodyTextLength,
        `Route ${target.path} rendered blank or near-empty body (length=${bodyTextLength})`,
      ).toBeGreaterThan(20);

      expect(
        pageErrors,
        `Uncaught pageerror(s) on ${target.path}:\n${pageErrors.join('\n---\n')}`,
      ).toEqual([]);
      expect(
        fatalConsoleErrors,
        `Fatal runtime console error(s) on ${target.path}:\n${fatalConsoleErrors.join('\n---\n')}`,
      ).toEqual([]);
    });
  }
});
