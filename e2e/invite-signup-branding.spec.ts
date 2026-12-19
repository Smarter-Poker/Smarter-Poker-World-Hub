import { test, expect } from '@playwright/test';

/**
 * Post-deploy / CI E2E canary for the Kings Club cold-lead invite funnel.
 * Never creates an account or submits OAuth; verifies branding, real invite
 * code, Google-first ordering, Route A PII-stripping prefill, Step 1 single
 * alert validation, clean no-invite signup, and /auth/login invite parity.
 */
const BASE = process.env.PLAYWRIGHT_BASE_URL || 'https://smarter.poker';

test.describe('Kings Club invite signup funnel', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('prefilled /i/ZG9YGMZ link strips PII from URL, renders Kings Club branding + trust strip, prefills fields, and shows single validation error', async ({ page }) => {
    await page.goto(
      `${BASE}/i/ZG9YGMZ?fn=Test&ln=Lead&email=test.lead%40example.com&phone=%2B15125550100`,
      { waitUntil: 'networkidle' }
    );

    await expect(page).toHaveURL(/\/auth\/signup\?.*invite=ZG9YGMZ/);
    const finalUrl = page.url();
    expect(finalUrl).not.toContain('fn=');
    expect(finalUrl).not.toContain('ln=');
    expect(finalUrl).not.toContain('email=');
    expect(finalUrl).not.toContain('phone=');

    await expect(page.locator('h1')).toContainText('Join KINGS CLUB On Smarter.Poker');
    await expect(page.getByTestId('club-invite-brand-card')).toBeVisible();
    await expect(page.getByTestId('club-invite-host')).toContainText('Invited By');
    await expect(page.getByTestId('signup-trust-strip')).toContainText('Free Account');
    await expect(page.getByTestId('signup-prefill-notice')).toContainText('We Filled In The Details You Already Gave Us');

    await expect(page.locator('#signup-first-name')).toHaveValue('Test');
    await expect(page.locator('#signup-last-name')).toHaveValue('Lead');
    await expect(page.locator('#signup-email')).toHaveValue('test.lead@example.com');
    await expect(page.locator('#signup-referral-code')).toHaveValue('ZG9YGMZ');

    // Google button must appear above Facebook button in normal mobile browsers
    const googleBox = await page.locator('.bridge-google').boundingBox();
    const fbBox = await page.locator('.bridge-facebook').boundingBox();
    expect(googleBox && fbBox && googleBox.y < fbBox.y).toBeTruthy();

    // Tapping Continue with empty password shows exactly one Still Needed alert and focuses password
    await page.locator('button[type="submit"]').click();
    await expect(page.getByText(/Still Needed: Password/)).toHaveCount(1);
    await expect(page.locator('#signup-password')).toBeFocused();
  });

  test('clean /auth/signup (no invite) shows default Create Free Account with no club card', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto(`${BASE}/auth/signup`, { waitUntil: 'networkidle' });
    await expect(page.locator('h1')).toHaveText('Create Free Account');
    await expect(page.getByTestId('club-invite-brand-card')).toHaveCount(0);
    await context.close();
  });

  test('/auth/login?invite=ZG9YGMZ displays the Kings Club invite banner for returning players', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto(`${BASE}/auth/login?invite=ZG9YGMZ`, { waitUntil: 'networkidle' });
    await expect(page.getByTestId('login-club-invite-banner')).toContainText('Sign In To Join KINGS CLUB');
    await context.close();
  });
});
