import { test, expect } from '@playwright/test';

const ORIGIN = process.env.PNM_SMOKE_ORIGIN || 'https://smarter.poker';

test.describe('Poker Near Me Round 5 Smoke Suite', () => {
  test('compare page renders side-by-side rooms with zero console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));

    const res = await page.goto(`${ORIGIN}/hub/poker-near-me/compare`, { waitUntil: 'domcontentloaded' });
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: /Compare Poker Rooms/i })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('embed widget renders Bellagio live schedule cleanly', async ({ page }) => {
    const res = await page.goto(`${ORIGIN}/embed/poker-venue/bellagio-poker-room`, { waitUntil: 'domcontentloaded' });
    expect(res?.status()).toBe(200);
    await expect(page.getByText(/Powered by Smarter\.Poker/i)).toBeVisible();
  });

  test('Round 5 APIs satisfy payload budget, venue linking, and filter contracts', async ({ request }) => {
    const dailyRes = await request.get(`${ORIGIN}/api/poker/daily-tournaments?day=all&limit=200`);
    expect(dailyRes.status()).toBe(200);
    const dailyText = await dailyRes.text();
    expect(dailyText.length).toBeLessThan(1_500_000);
    const dailyJson = JSON.parse(dailyText);
    expect(Array.isArray(dailyJson.tournaments)).toBe(true);
    if (dailyJson.tournaments.length > 0) {
      expect('scrape_html_hash' in dailyJson.tournaments[0]).toBe(false);
    }

    const ploRes = await request.get(`${ORIGIN}/api/poker/live-tables?game=PLO&limit=5`);
    expect(ploRes.status()).toBe(200);
    const ploJson = await ploRes.json();
    expect(ploJson.venues.length).toBeLessThanOrEqual(5);
    for (const v of ploJson.venues) {
      for (const g of v.games || []) {
        const fam = String(g?.canonical?.family || '').toUpperCase();
        expect(['PLO', 'PLO8', 'BIG_O', 'LIMIT_OMAHA']).toContain(fam);
      }
    }

    const compactRes = await request.get(`${ORIGIN}/api/poker/live-tables?compact=1&limit=10`);
    expect(compactRes.status()).toBe(200);
    const compactJson = await compactRes.json();
    expect(compactJson.metadata?.filters_applied?.compact).toBe(true);

    const seriesRes = await request.get(`${ORIGIN}/api/poker/series?limit=100`);
    expect(seriesRes.status()).toBe(200);
    const seriesJson = await seriesRes.json();
    for (const s of seriesJson.data || []) {
      expect(String(s.series_name || '').trim().length).toBeGreaterThan(0);
    }
  });
});
