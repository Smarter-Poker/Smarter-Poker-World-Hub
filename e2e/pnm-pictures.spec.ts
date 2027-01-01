// Poker Near Me compared with approved pictures of itself (owner, 2027-01-01).
//
// pnm-smarterdesign-render measures rules: colour, contrast, size, nothing covering a button.
// This catches what no rule names: an icon drawn at half size, a tab that lost its picture, a
// card that moved. Only parts that read the same at any hour are photographed.
//
// THE PICTURES ARE MADE BY CI, NEVER BY HAND: another machine draws letters differently. After
// an approved change, dispatch "Global Footer E2E" on the branch with update_pnm_pictures and
// commit the pnm-pictures artifact with the change. Never loosen the tolerance.
import { expect, test } from '@playwright/test';
import { FIXTURE_VENUE_ID, installPnmOffline } from './fixtures/pnmSmarterDesignFixtures';

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block', viewport: { width: 393, height: 852 }, contextOptions: { reducedMotion: 'reduce' } });

const PICTURES = [
  { name: 'tabs', path: '/hub/poker-near-me/lobby', part: 'nav.pnm-explore' },
  { name: 'lobby', path: '/hub/poker-near-me/lobby', part: '.pnm-nearby' },
  { name: 'map-controls', path: '/hub/poker-near-me/map', part: '.pnm-map-surface__header' },
  { name: 'map-filters', path: '/hub/poker-near-me/map', part: '.pnm-map-filter-disclosure', open: true },
  { name: 'room-bar', path: `/hub/venues/${FIXTURE_VENUE_ID}`, part: '[data-testid="venue-mobile-action-bar"]' },
];

for (const picture of PICTURES) {
  test(`${picture.name} looks the way it was approved`, async ({ page, context, baseURL }) => {
    test.setTimeout(90_000);
    await installPnmOffline(context, page, new URL(baseURL!).origin, false);
    await page.goto(picture.path, { waitUntil: 'load' });
    const part = page.locator(picture.part).first();
    await expect(part).toBeVisible({ timeout: 30_000 });
    if (picture.open) await part.locator('summary').click();
    await part.scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(() => part.locator('img').evaluateAll((all) => all.every((img) => (img as HTMLImageElement).complete))).toBe(true);
    await page.waitForTimeout(600);
    await expect(part).toHaveScreenshot(`${picture.name}.png`, { maxDiffPixelRatio: 0.01, animations: 'disabled' });
  });
}
