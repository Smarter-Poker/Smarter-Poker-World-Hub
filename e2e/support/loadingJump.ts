import type { Browser, BrowserContextOptions } from '@playwright/test';

/**
 * How far a page jumps while it loads, as a slow phone shows it.
 *
 * On a fast machine the scripts arrive before the first paint, the loading screen is
 * never drawn and the jump measures 0. The Trivia budget saw it in 4 of 58 runs. Here
 * every script file is held back, so the loading screen is always drawn first.
 */
export const SCRIPT_DELAY_MS = 1_500;
/** Google's limit for a good page. */
export const JUMP_LIMIT = 0.1;

export async function measureLoadingJump(browser: Browser, url: string, context: BrowserContextOptions) {
  const visitor = await browser.newContext({ ...context, serviceWorkers: 'block', storageState: { cookies: [], origins: [] } });
  try {
    const page = await visitor.newPage();
    await page.addInitScript(() => {
      const moves: Array<{ value: number; what: string[] }> = [];
      Object.defineProperty(window, '__loadingMoves', { value: moves });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as Array<PerformanceEntry & { value: number; hadRecentInput: boolean; sources: Array<{ node?: Element; previousRect: DOMRect; currentRect: DOMRect }> }>) {
          if (entry.hadRecentInput) continue;
          moves.push({
            value: entry.value,
            what: entry.sources.map(({ node, previousRect, currentRect }) => `${node?.nodeName} ${node?.className ?? ''} ${Math.round(previousRect.y)} to ${Math.round(currentRect.y)}`),
          });
        }
      }).observe({ type: 'layout-shift', buffered: true });
    });
    let held = 0;
    // A page whose files are missing stands perfectly still: 0 from it means nothing.
    const missing: string[] = [];
    page.on('response', (answer) => {
      if (answer.status() >= 400 && /\/_next\/static\/.*\.(?:js|css)/.test(answer.url())) missing.push(new URL(answer.url()).pathname);
    });
    await page.route('**/_next/static/chunks/**', async (route) => {
      if (route.request().resourceType() === 'script') {
        held += 1;
        await new Promise((resolve) => setTimeout(resolve, SCRIPT_DELAY_MS));
      }
      await route.continue().catch(() => {});
    });
    const response = await page.goto(url, { waitUntil: 'load', timeout: 60_000 });
    // Long enough for a part that is fetched after the page itself, such as the map.
    await page.waitForTimeout(SCRIPT_DELAY_MS * 3);
    const moves = await page.evaluate(() => (window as typeof window & { __loadingMoves: Array<{ value: number; what: string[] }> }).__loadingMoves);
    return {
      status: response?.status() ?? 0,
      held,
      missing,
      jump: moves.reduce((sum, move) => sum + move.value, 0),
      moves: [...moves].sort((a, b) => b.value - a.value).slice(0, 3),
    };
  } finally {
    await visitor.close();
  }
}
