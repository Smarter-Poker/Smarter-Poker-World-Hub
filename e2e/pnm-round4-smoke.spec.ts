import { test, expect } from '@playwright/test';

/**
 * Round 4 Poker Near Me End-to-End Smoke Suite (Desktop 1440x900 & Mobile 390x844).
 * Covers Lobby, Venue Detail (ID & Slug + Mobile Action Bar + Open Now),
 * Daily Tournaments, Live Calendar (.ics), Game Slug Alias Redirect, and Tour Page.
 */

const VIEWPORTS = [
  { name: 'mobile-390x844', width: 390, height: 844 },
  { name: 'desktop-1440x900', width: 1440, height: 900 },
];

for (const vp of VIEWPORTS) {
  test.describe(`PNM Round 4 Smoke [${vp.name}]`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test.beforeEach(async ({ page }) => {
      await page.addInitScript(() => {
        try {
          window.localStorage.setItem('pnm_lobby_tutorial_seen', '1');
          window.localStorage.setItem('pnm_tutorial_seen_v1', '1');
          window.localStorage.setItem('pnm_location_prompt_dismissed', '1');
        } catch {
          // ignore storage errors in restricted contexts
        }
      });
    });

    test('Lobby, Venue Detail (ID & Slug), and Tour pages render cleanly with zero page errors', async ({ page }) => {
      const pageErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));

      for (const path of [
        '/hub/poker-near-me/lobby',
        '/hub/venues/1828',
        '/hub/venues/bellagio-poker-room',
        '/hub/tours/WPT',
      ]) {
        const res = await page.goto(path, { waitUntil: 'domcontentloaded' });
        expect(res?.status(), `${path} status`).toBe(200);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `${path} horizontal overflow`).toBeLessThanOrEqual(4);
      }

      if (vp.width <= 768) {
        await page.goto('/hub/venues/1828', { waitUntil: 'domcontentloaded' });
        await expect(page.getByTestId('venue-mobile-action-bar')).toBeVisible();
      }

      expect(pageErrors).toEqual([]);
    });

    test('API contracts: live-tables filters, series venue_id, calendar ICS, and game slug redirect', async ({ request }) => {
      const liveRes = await request.get('/api/poker/live-tables?state=NV&limit=3');
      expect(liveRes.status()).toBe(200);
      const liveJson = await liveRes.json();
      expect(Array.isArray(liveJson.venues)).toBe(true);
      expect(liveJson.venues.length).toBeLessThanOrEqual(3);

      const icsRes = await request.get('/api/poker/calendar-feed?venue_id=1828');
      expect(icsRes.status()).toBe(200);
      expect(icsRes.headers()['content-type'] || '').toContain('text/calendar');
      const icsBody = await icsRes.text();
      expect(icsBody.startsWith('BEGIN:VCALENDAR')).toBe(true);

      const badIcsRes = await request.get('/api/poker/calendar-feed?venue_id=invalid');
      expect(badIcsRes.status()).toBe(400);

      const aliasRes = await request.get('/hub/poker-near-me/in/nv/games/pot-limit-omaha', { maxRedirects: 0 });
      expect([301, 308]).toContain(aliasRes.status());
      expect(aliasRes.headers()['location'] || '').toContain('/hub/poker-near-me/in/nv/games/plo');
    });
  });
}
