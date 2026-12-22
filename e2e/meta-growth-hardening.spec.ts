import { test, expect } from '@playwright/test';

const FB_IAB_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 [FBAN/FBIOS;FBAV/480.0.0.50.109;FBDV/iPhone16,1;FBMD/iPhone;FBSN/iOS;FBSV/18.0;FBSS/3;FBLC/en_US]';

async function stubExternalThirdParties(page) {
  const fbeventsRequests: string[] = [];
  await page.route('https://connect.facebook.net/**', async (route) => {
    fbeventsRequests.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: '/* stubbed fbevents.js for deterministic E2E */',
    });
  });
  await page.route('https://www.facebook.com/tr**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'image/gif', body: '' });
  });
  await page.route('https://us.i.posthog.com/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
  return { fbeventsRequests };
}

test.describe('Meta IAB Auth UX, Verified Pixel 1146750628163022, WebView Guard & /data-deletion', () => {
  test('Facebook IAB on /auth/signup sets first-party sp_meta_attr cookie, promotes Facebook first, pre-fills lead email, and guards Google WebView 403', async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL,
      userAgent: FB_IAB_UA,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await stubExternalThirdParties(page);

    await page.goto(
      '/auth/signup?utm_source=facebook&utm_medium=lead_ad&utm_campaign=gto_trainer_lead_ad&fbclid=IwAR_e2e_verify_12345&lead_id=987654321&email=leadtest%40example.com',
      { waitUntil: 'domcontentloaded' }
    );

    // 1. Edge middleware persisted first-party sp_meta_attr cookie
    const cookies = await context.cookies();
    const attrCookie = cookies.find((c) => c.name === 'sp_meta_attr');
    expect(attrCookie, 'middleware.ts must set sp_meta_attr cookie on Meta landing').toBeTruthy();
    const attrJson = JSON.parse(decodeURIComponent(attrCookie!.value));
    expect(attrJson.fbclid).toBe('IwAR_e2e_verify_12345');
    expect(attrJson.leadId).toBe('987654321');
    expect(attrJson.utmSource).toBe('facebook');

    // 2. Facebook-first CTA order + campaign headline + returning-player shortcut
    const providers = page.locator('.bridge-providers');
    await expect(providers).toHaveAttribute('data-facebook-first', 'true');
    const firstProvider = providers.locator('button.bridge-provider').first();
    await expect(firstProvider).toContainText('Continue With Facebook');
    await expect(page.getByTestId('signup-campaign-context')).toBeVisible();
    await expect(page.getByTestId('signup-iab-returning-shortcut')).toBeVisible();

    // 3. Lead recovery ?email= pre-fill works cleanly
    const emailInput = page.locator('input[type="email"]').first();
    await expect(emailInput).toHaveValue('leadtest@example.com');

    // 4. Inside Facebook IAB, dead-end Google button is hidden and visitors are routed straight to Email/Phone with Copy Link fallback
    await expect(providers.locator('button.bridge-google')).toHaveCount(0);
    const emailPhoneCta = page.getByTestId('signup-iab-email-phone-cta');
    await expect(emailPhoneCta).toBeVisible();
    await emailPhoneCta.click();
    expect(page.url()).toContain('/auth/signup');
    await expect(page.getByTestId('signup-iab-google-demoted')).toBeVisible();
    await expect(page.getByTestId('signup-iab-google-copy-fallback')).toBeVisible();

    expect(pageErrors).toEqual([]);
    await context.close();
  });

  test('Facebook IAB on /auth/login promotes Facebook first and hides Google WebView 403 with Copy Link fallback', async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL,
      userAgent: FB_IAB_UA,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await stubExternalThirdParties(page);

    await page.goto('/auth/login?utm_source=facebook', { waitUntil: 'domcontentloaded' });

    const providers = page.locator('.bridge-providers');
    await expect(providers).toHaveAttribute('data-facebook-first', 'true');
    await expect(providers.locator('button.bridge-provider').first()).toContainText('Continue With Facebook');
    await expect(providers.locator('button.bridge-google')).toHaveCount(0);
    expect(page.url()).toContain('/auth/login');
    await expect(page.getByTestId('login-iab-google-hidden')).toBeVisible();
    await expect(page.getByTestId('login-iab-copy-link-btn')).toBeVisible();

    expect(pageErrors).toEqual([]);
    await context.close();
  });

  test('Homepage boots verified Meta Pixel 1146750628163022 (never legacy 2162276821049992) and emits all Meta Sharing Debugger & domain tags', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    const { fbeventsRequests } = await stubExternalThirdParties(page);

    await page.goto('/', { waitUntil: 'domcontentloaded' });

    // Verify head meta tags
    const fbAppId = await page.locator('meta[property="fb:app_id"]').first().getAttribute('content');
    const domainVer = await page.locator('meta[name="facebook-domain-verification"]').first().getAttribute('content');
    const ogDesc = await page.locator('meta[property="og:description"]').first().getAttribute('content');
    const ogAlt = await page.locator('meta[property="og:image:alt"]').first().getAttribute('content');

    expect(fbAppId).toBe('838993589254717');
    expect(domainVer).toBe('4biffukm6rd9wm7ogpjnepwrimua7c');
    expect(ogDesc).toBeTruthy();
    expect(ogDesc!.length).toBeLessThanOrEqual(155);
    expect(ogAlt).toBeTruthy();

    // Verify Pixel 1146750628163022 booted and queued init + PageView
    await expect.poll(async () => {
      return await page.evaluate(() => {
        const w = window as unknown as { fbq?: { queue?: unknown[] } };
        if (!w.fbq || !Array.isArray(w.fbq.queue)) return [];
        return w.fbq.queue.map((args) => Array.from(args as ArrayLike<unknown>));
      });
    }, { timeout: 10000 }).toEqual(
      expect.arrayContaining([
        ['init', '1146750628163022'],
        expect.arrayContaining(['track', 'PageView']),
      ])
    );

    const queuedJson = await page.evaluate(() => {
      const w = window as unknown as { fbq?: { queue?: unknown[] } };
      return JSON.stringify((w.fbq?.queue || []).map((args) => Array.from(args as ArrayLike<unknown>)));
    });
    expect(queuedJson).not.toContain('2162276821049992');
    await expect.poll(
      () => fbeventsRequests.some((u) => u.includes('connect.facebook.net/en_US/fbevents.js')),
      { timeout: 10000 }
    ).toBe(true);
    expect(pageErrors).toEqual([]);
  });

  test('/data-deletion renders instructions with zero em dashes and displays mocked confirmation code status', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await stubExternalThirdParties(page);

    await page.route('**/api/auth/facebook-data-deletion?code=sp-del-e2etest', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          found: true,
          confirmation_code: 'sp-del-e2etest',
          status: 'completed',
          requested_at: '2026-12-19T00:00:00.000Z',
          completed_at: '2026-12-19T00:00:05.000Z',
        }),
      });
    });

    await page.goto('/data-deletion?code=sp-del-e2etest', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h1').first()).toContainText('User Data Deletion Instructions');
    await expect(page.getByTestId('data-deletion-status')).toBeVisible();
    await expect(page.getByTestId('data-deletion-status')).toContainText('sp-del-e2etest');
    await expect(page.getByTestId('data-deletion-status')).toContainText(/Completed/i);

    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toContain('—');
    expect(pageErrors).toEqual([]);
  });

  test('Kings Club invite (/auth/signup?invite=ZG9YGMZ) brands page, shows real code, keeps Google first, and preserves calm Facebook cancel banner after shallow URL cleanup', async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await stubExternalThirdParties(page);

    await page.route('**/api/auth/signup-referral', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          locked: true,
          referral: {
            code: 'ZG9YGMZ',
            kind: 'club',
            playerNumber: '1',
            alias: 'KingFish',
            inviterName: 'Dan Bekavac',
            inviterAvatarUrl: 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/avatars/47965354-0e56-43ef-931c-ddaab82af765/avatar.jpg',
            clubName: 'KINGS CLUB',
            clubNumber: '25450',
            clubLogoUrl: '/hub/club-arena/images/kings-club-logo.png',
            joinPath: '/hub/club-arena/invite/a41434bb-8d0c-400a-8f0d-e8b3d65afed4?ref=1&i=ZG9YGMZ',
          },
        }),
      });
    });

    await page.goto('/auth/signup?invite=ZG9YGMZ&ref=1', { waitUntil: 'domcontentloaded' });

    // 1. Branded Kings Club header, host card, and Step 2 explanation
    await expect(page.locator('h1').first()).toContainText('Join KINGS CLUB On Smarter.Poker');
    await expect(page.getByTestId('club-invite-brand-card')).toBeVisible();
    await expect(page.getByTestId('club-invite-host')).toContainText('Dan Bekavac (KingFish)');
    await expect(page.getByTestId('club-invite-step-note')).toContainText(/Step 2/i);

    // 2. Referral input shows REAL code ZG9YGMZ, never "1"
    await expect(page.locator('#signup-referral-code')).toHaveValue('ZG9YGMZ');

    // 3. Google button stays FIRST in normal mobile Safari/Chrome
    const providers = page.locator('.bridge-providers');
    await expect(providers).toHaveAttribute('data-facebook-first', 'false');
    await expect(providers.locator('button.bridge-provider').first()).toContainText('Continue With Google');

    // 4. Tapping Continue with empty fields is never silent
    await page.locator('button[type="submit"]').click();
    await expect(page.locator('.bridge-feedback[role="alert"]').first()).toContainText(/Still Needed/i);

    // 5. Cancelling Facebook returns immediately to /auth/signup with ?invite= preserved,
    //    strips ?authError=cancelled cleanly, AND keeps signup-info-notice visible without
    //    <PageErrorBoundary> remounting and wiping state.
    await page.evaluate(() => {
      sessionStorage.setItem('oauth_origin', '/auth/signup');
      sessionStorage.setItem('oauth_return_search', '?invite=ZG9YGMZ&ref=1');
    });
    await page.goto('/auth/callback?error=access_denied&error_reason=user_denied&error_description=Permissions+error', {
      waitUntil: 'domcontentloaded',
    });
    await expect(page).toHaveURL(/\/auth\/signup\?invite=ZG9YGMZ&ref=1$/, { timeout: 8000 });
    await expect(page.getByTestId('signup-info-notice')).toBeVisible();
    await expect(page.getByTestId('signup-info-notice')).toContainText(/cancelled/i);
    await expect(page.locator('body')).not.toContainText('Permissions error');

    // 6. /auth/login also keeps its OAuth error banner visible after shallow ?authError= cleanup
    await page.goto('/auth/login?authError=provider', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/auth\/login$/, { timeout: 8000 });
    await expect(page.locator('.bridge-feedback[role="alert"]').first()).toContainText(/did not complete/i);

    expect(pageErrors).toEqual([]);
    await context.close();
  });

  test('Mobile speed diet on /auth/* skips audio & health probes, /auth/login?invite=ZG9YGMZ brands Kings Club with Google first, and FB IAB exposes proactive Copy Invite Link', async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    const wastedRequests: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('request', (req) => {
      const u = req.url();
      if (u.includes('/audio/') || u.includes('/auth/v1/health')) {
        wastedRequests.push(u);
      }
    });
    await stubExternalThirdParties(page);

    await page.route('**/api/auth/signup-referral', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          locked: true,
          referral: {
            code: 'ZG9YGMZ',
            kind: 'club',
            playerNumber: '1',
            alias: 'KingFish',
            inviterName: 'Dan Bekavac',
            clubName: 'KINGS CLUB',
            clubNumber: '25450',
            clubLogoUrl: '/hub/club-arena/images/kings-club-logo.png',
            joinPath: '/hub/club-arena/invite/a41434bb-8d0c-400a-8f0d-e8b3d65afed4?ref=1&i=ZG9YGMZ',
          },
        }),
      });
    });

    // 1. /auth/signup speed diet: zero /audio/* and zero /auth/v1/health requests
    await page.goto('/auth/signup?invite=ZG9YGMZ', { waitUntil: 'load' });
    await expect(page.getByTestId('club-invite-brand-card')).toBeVisible();
    // Allow mount effects to settle so any unskipped audio/health probes would surface.
    await page.waitForTimeout(800);
    expect(wastedRequests, 'Mobile /auth/signup must skip SoundEngine audio and /auth/v1/health probes').toEqual([]);

    // 2. Branded /auth/login?invite=ZG9YGMZ renders club card and keeps Google first in standard Safari/Chrome
    await page.goto('/auth/login?invite=ZG9YGMZ', { waitUntil: 'domcontentloaded' });
    const loginProviders = page.locator('.bridge-providers');
    await expect(loginProviders).toHaveAttribute('data-facebook-first', 'false');
    await expect(loginProviders.locator('button.bridge-provider').first()).toContainText('Continue With Google');
    expect(pageErrors).toEqual([]);
    await context.close();

    // 3. Facebook IAB on /auth/signup shows proactive Copy Invite Link before any button is tapped
    const iabContext = await browser.newContext({
      baseURL,
      userAgent: FB_IAB_UA,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'block',
    });
    const iabPage = await iabContext.newPage();
    const iabErrors: string[] = [];
    iabPage.on('pageerror', (err) => iabErrors.push(err.message));
    await stubExternalThirdParties(iabPage);
    await iabPage.goto('/auth/signup?invite=ZG9YGMZ', { waitUntil: 'domcontentloaded' });
    await expect(iabPage.getByTestId('signup-iab-escape-banner')).toBeVisible();
    await expect(iabPage.getByTestId('signup-iab-copy-link-btn')).toBeVisible();
    expect(iabErrors).toEqual([]);
    await iabContext.close();
  });
});
