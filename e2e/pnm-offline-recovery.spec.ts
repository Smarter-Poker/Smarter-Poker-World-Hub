import { test, expect } from '@playwright/test';

const ORIGIN = process.env.PNM_SMOKE_ORIGIN || 'https://smarter.poker';

test.describe('Poker Near Me Offline & Error Recovery Suite', () => {
  test('venue detail dual-keys offline cache and renders VenueOwnerClaimCard configurator', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.goto(`${ORIGIN}/hub/venues/bellagio-poker-room`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2000);

    const lsKeys = await page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith('sp_pnm_offline_v1:venue:'))
    );
    expect(lsKeys).toContain('sp_pnm_offline_v1:venue:bellagio-poker-room');

    const claimCard = page.getByTestId('venue-owner-claim-card');
    await expect(claimCard).toBeVisible();
    await claimCard.getByRole('button', { name: /Preview Live Widget/i }).click();
    await expect(page.getByTestId('venue-embed-configurator')).toBeVisible();
    await expect(page.getByTestId('copy-embed-code-btn')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('compare page toggles Tournament Structure mode and serves ?format=md', async ({ page, request }) => {
    await page.goto(`${ORIGIN}/hub/poker-near-me/compare`, { waitUntil: 'domcontentloaded' });
    const tabs = page.getByTestId('pnm-compare-mode-tabs');
    await expect(tabs).toBeVisible();
    await tabs.getByRole('tab', { name: /Compare Tournament Structures/i }).click();
    await expect(tabs.getByRole('tab', { name: /Compare Tournament Structures/i })).toHaveAttribute('aria-selected', 'true');

    const mdRes = await request.get(`${ORIGIN}/hub/poker-near-me/compare?format=md`);
    expect(mdRes.status()).toBe(200);
    expect(mdRes.headers()['content-type'] || '').toContain('text/markdown');
    const mdText = await mdRes.text();
    expect(mdText).toContain('# Compare');
  });

  test('passport OG card endpoint returns 200 image/png', async ({ request }) => {
    const res = await request.get(`${ORIGIN}/api/og/passport-card?rooms=8&states=4&badges=3&statesList=NV,TX,FL,CA`);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type'] || '').toContain('image/png');
  });
});
