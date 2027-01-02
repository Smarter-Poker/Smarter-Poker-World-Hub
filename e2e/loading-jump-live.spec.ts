import { devices, expect, test } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { JUMP_LIMIT, measureLoadingJump } from './support/loadingJump';

/**
 * Every public World Hub page that ends in an About section, read from the pages themselves,
 * so a page added tomorrow is measured tomorrow. Opened signed out and only read.
 */
const PAGES = join(process.cwd(), 'pages');
const routes = readdirSync(join(PAGES, 'hub'), { recursive: true })
  .map((file) => `hub/${String(file)}`)
  .filter((file) => /\.[jt]sx?$/.test(file) && !file.includes('['))
  .filter((file) => readFileSync(join(PAGES, file), 'utf8').includes('<HubPageSummary'))
  .map((file) => '/' + file.replace(/\.[jt]sx?$/, '').replace(/\/index$/, ''))
  .sort();
const { defaultBrowserType: _browser, ...phone } = devices['Pixel 5'];
const AT_ONCE = 4;

test('no public page jumps while it loads', async ({ browser, baseURL }, info) => {
  test.setTimeout(600_000);
  expect(routes.length, 'the pages were found').toBeGreaterThan(60);
  const left = [...routes];
  const seen: Record<string, Awaited<ReturnType<typeof measureLoadingJump>>> = {};
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let route = left.shift(); route; route = left.shift()) {
      seen[route] = await measureLoadingJump(browser, new URL(route, baseURL).toString(), phone);
    }
  }));
  await info.attach('loading-jumps', { body: JSON.stringify(seen, null, 2), contentType: 'application/json' });
  const unread = Object.entries(seen).filter(([, page]) => page.status !== 200 || page.held === 0 || page.missing.length > 0);
  expect(unread.map(([route, page]) => `${route} ${page.status} ${page.held} ${page.missing[0] ?? ''}`), 'pages that could not be measured').toEqual([]);
  // Measured twice before it is called a fault: one slow answer on the way is not the page's.
  const jumped: Array<[string, Awaited<ReturnType<typeof measureLoadingJump>>]> = [];
  for (const [route, first] of Object.entries(seen)) {
    if (first.jump <= JUMP_LIMIT) continue;
    const again = await measureLoadingJump(browser, new URL(route, baseURL).toString(), phone);
    if (again.jump > JUMP_LIMIT) jumped.push([route, again]);
  }
  expect(jumped.map(([route, page]) => `${route} ${page.jump.toFixed(3)} ${JSON.stringify(page.moves[0])}`), 'pages that jump').toEqual([]);
});
