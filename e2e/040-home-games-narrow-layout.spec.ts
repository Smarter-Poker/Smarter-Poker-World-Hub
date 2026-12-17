import { expect, test, type Page } from '@playwright/test';

// Home Games at the narrowest phones (2026-12-17). Every public Home Games page
// that needs no sign-in, and My Poker Nights signed out, at 320 and 375 px:
// no sideways scroll, a visible primary heading, and every visible button at
// least 44 px tall (the minimum comfortable touch target).
test.use({ storageState: { cookies: [], origins: [] } });

const WIDTHS = [320, 375];
const STATIC_PAGES = ['/hub/home-games', '/hub/home-games/near-me', '/hub/my-poker-nights'];

async function assertNarrowLayout(page: Page, path: string, width: number) {
  await page.setViewportSize({ width, height: 740 });
  const response = await page.goto(path);
  expect(response?.status(), `${path} answers`).toBeLessThan(400);
  await page.waitForLoadState('networkidle').catch(() => {});

  const heading = page.locator('h1').first();
  await expect(heading, `${path} at ${width}px has a primary heading`).toBeVisible();
  expect((await heading.innerText()).trim().length, `${path} heading has text`).toBeGreaterThan(0);

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth, `${path} at ${width}px scrolls sideways`).toBeLessThanOrEqual(overflow.innerWidth);

  const short = await page.locator('button').evaluateAll(buttons => buttons
    .filter(button => {
      const style = getComputedStyle(button);
      const box = button.getBoundingClientRect();
      return style.visibility !== 'hidden' && style.display !== 'none' && box.width > 0 && box.height > 0;
    })
    .map(button => ({ label: (button.getAttribute('aria-label') || button.textContent || '').trim().slice(0, 40), height: Math.round(button.getBoundingClientRect().height * 10) / 10 }))
    .filter(button => button.height < 44));
  expect(short, `${path} at ${width}px buttons under 44px`).toEqual([]);
}

for (const width of WIDTHS) {
  for (const path of STATIC_PAGES) {
    test(`${path} fits a ${width}px phone`, async ({ page }) => {
      await assertNarrowLayout(page, path, width);
    });
  }

  test(`a public Home Game page fits a ${width}px phone`, async ({ page, request }) => {
    const listed = await request.get('/api/public/home-games/discover?limit=5');
    const body = listed.ok() ? await listed.json() : { groups: [] };
    const slug = (body.groups || []).map((group: { slug?: string | null }) => group.slug).find(Boolean);
    test.skip(!slug, 'No public Home Game page is listed by /api/public/home-games/discover in this environment');
    await assertNarrowLayout(page, `/hub/home-games/${encodeURIComponent(slug as string)}`, width);
  });
}
