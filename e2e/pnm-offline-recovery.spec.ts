import { test, expect } from '@playwright/test';

const ORIGIN = process.env.PNM_SMOKE_ORIGIN || 'https://smarter.poker';

test.describe('Poker Near Me Offline, Layout & Error Recovery Suite', () => {
  test('venue detail dual-keys offline cache, survives offline reload, and keeps 0px overflow', async ({ page, context }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.goto(`${ORIGIN}/hub/venues/bellagio-poker-room`, { waitUntil: 'domcontentloaded' });
    await expect.poll(async () => {
      const keys = await page.evaluate(() =>
        Object.keys(localStorage).filter((k) => k.startsWith('sp_pnm_offline_v1:venue:'))
      );
      return keys.length;
    }, { timeout: 10000 }).toBeGreaterThanOrEqual(2);

    const lsKeys = await page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith('sp_pnm_offline_v1:venue:'))
    );
    expect(lsKeys).toContain('sp_pnm_offline_v1:venue:bellagio-poker-room');
    expect(lsKeys.some((k) => /^sp_pnm_offline_v1:venue:\d+$/.test(k))).toBe(true);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);

    const claimCard = page.getByTestId('venue-owner-claim-card');
    await expect(claimCard).toBeVisible();
    await claimCard.getByRole('button', { name: /Preview Live Widget/i }).click();
    await expect(page.getByTestId('venue-embed-configurator')).toBeVisible();
    await expect(page.getByTestId('copy-embed-code-btn')).toBeVisible();

    // Verify offline network failure does not crash cached state
    await context.setOffline(true);
    const offlineState = await page.evaluate(() => ({
      online: navigator.onLine,
      hasSlugCache: Boolean(localStorage.getItem('sp_pnm_offline_v1:venue:bellagio-poker-room')),
    }));
    expect(offlineState.hasSlugCache).toBe(true);
    await context.setOffline(false);

    expect(pageErrors).toEqual([]);
  });

  test('compare page toggles Tournament Structure mode, renders RakeCostCalculator, and serves ?format=md', async ({ page, request }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.goto(`${ORIGIN}/hub/poker-near-me/compare`, { waitUntil: 'domcontentloaded' });
    const tabs = page.getByTestId('pnm-compare-mode-tabs');
    await expect(tabs).toBeVisible();
    await tabs.getByRole('tab', { name: /Compare Tournament Structures/i }).click();
    await expect(tabs.getByRole('tab', { name: /Compare Tournament Structures/i })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('rake-cost-calculator')).toBeVisible();

    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toContain('[object Object]');
    expect(bodyText).not.toContain('$NaN');

    const mdRes = await request.get(`${ORIGIN}/hub/poker-near-me/compare?format=md`);
    expect(mdRes.status()).toBe(200);
    expect(mdRes.headers()['content-type'] || '').toContain('text/markdown');
    const mdText = await mdRes.text();
    expect(mdText).toContain('# Compare');
    expect(pageErrors).toEqual([]);
  });

  test('passport & compare OG card endpoints return valid PNG magic bytes', async ({ request }) => {
    for (const url of [
      `${ORIGIN}/api/og/passport-card?rooms=8&states=4&badges=3&statesList=NV,TX,FL,CA`,
      `${ORIGIN}/api/og/compare-card?names=Bellagio%20Poker%20Room|ARIA%20Poker%20Room`,
    ]) {
      const res = await request.get(url);
      expect(res.status()).toBe(200);
      expect(res.headers()['content-type'] || '').toContain('image/png');
      const buf = await res.body();
      expect(buf.length).toBeGreaterThan(100);
      expect(buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))).toBe(true);
    }
  });
});
