/**
 * Full-Journey Playwright E2E Spec: Social Media <-> Club Social Page <-> Poker Near Me <-> Embed <-> Wall TV
 * Covers both Desktop (1280x800) and iPhone Mobile (390x844) viewports.
 */
import { test, expect } from '@playwright/test';

const BASE_URL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile-390', width: 390, height: 844 },
];

for (const vp of VIEWPORTS) {
  test.describe(`PNM + Social Live Triangle (${vp.name})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('Social Media, Club Social Page, PNM Lobby, Venue Detail, Embed & Wall TV render cleanly', async ({ page }) => {
      const consoleErrors = [];
      page.on('pageerror', (err) => consoleErrors.push(err.message));

      // 1. Club Social Page
      const clubRes = await page.goto(`${BASE_URL}/hub/social-pages/the-felt-society`, { waitUntil: 'domcontentloaded' });
      expect(clubRes?.status()).toBeLessThan(400);

      // 2. Poker Near Me Lobby
      const pnmRes = await page.goto(`${BASE_URL}/hub/poker-near-me/lobby`, { waitUntil: 'domcontentloaded' });
      expect(pnmRes?.status()).toBeLessThan(400);

      // 3. Commander Venue Detail
      const venueRes = await page.goto(`${BASE_URL}/hub/venues/1996`, { waitUntil: 'domcontentloaded' });
      expect(venueRes?.status()).toBeLessThan(400);

      // 4. Zero-Config Embed Board
      const embedRes = await page.goto(`${BASE_URL}/embed/club/the-felt-society`, { waitUntil: 'domcontentloaded' });
      expect(embedRes?.status()).toBeLessThan(400);

      // 5. Room Wall-TV Display Board
      const tvRes = await page.goto(`${BASE_URL}/display/the-felt-society`, { waitUntil: 'domcontentloaded' });
      expect(tvRes?.status()).toBeLessThan(400);
      await expect(page.getByTestId('room-wall-tv-display')).toBeVisible();

      expect(consoleErrors).toEqual([]);
    });
  });
}
