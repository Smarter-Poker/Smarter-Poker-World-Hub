import { test, expect } from '@playwright/test';
import { installRealtimeSessionGuard } from './fixtures/realtimeSessionGuard';

// ╔═══════════════════════════════════════════════════════════╗
// ║  PWA TESTS — Service Worker and Offline Capability        ║
// ║  Verifies PWA assets and manifest are properly served     ║
// ╚═══════════════════════════════════════════════════════════╝

test.describe('PWA — Manifest & Assets', () => {
  test('manifest.json is served with correct app name', async ({ request }) => {
    // public/manifest.json exists — verified
    const response = await request.get('/manifest.json');
    expect(response.status()).toBe(200);
    const manifest = await response.json();
    expect(manifest.name).toBeTruthy();
    expect(manifest.start_url).toBe('/hub');
    expect(manifest.display).toBe('standalone');
  });

  test('manifest.json has required PWA fields', async ({ request }) => {
    const response = await request.get('/manifest.json');
    const manifest = await response.json();
    // Required for installable PWA
    expect(manifest.icons).toBeTruthy();
    expect(manifest.theme_color).toBeTruthy();
    expect(manifest.background_color).toBeTruthy();
  });

  test('service worker capability exists in browser', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // Verify the browser supports service workers (prerequisite for PWA)
    const swSupported = await page.evaluate(() => 'serviceWorker' in navigator);
    expect(swSupported).toBeTruthy();
  });
});

test.describe('PWA — Security Headers (Vercel only)', () => {
  // NOTE: These headers are configured in vercel.json and only present
  // on Vercel deployments. They will NOT be present on localhost.
  // Tests are skipped when running against localhost.

  const isLocalhost = (process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000')
    .includes('localhost');

  test('security headers present on deployed site', async ({ request }) => {
    test.skip(isLocalhost, 'Security headers are Vercel-only, not present on localhost');

    const response = await request.get('/');
    const headers = response.headers();
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  });

  test('API routes have no-cache headers on deployed site', async ({ request }) => {
    test.skip(isLocalhost, 'Cache headers are Vercel-only, not present on localhost');

    const response = await request.get('/api/health');
    const cacheControl = response.headers()['cache-control'];
    expect(cacheControl).toContain('no-store');
  });
});

test.describe('PWA — Standalone Mobile Escape & Operator Console Chrome', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test.beforeEach(async ({ context }) => {
    await installRealtimeSessionGuard(context);
  });

  test('standalone launch clears trapped /admin/signup-health sp:last-route instead of hijacking /hub', async ({ page }) => {
    await page.addInitScript(() => {
      try {
        window.localStorage.setItem(
          'sp:last-route',
          JSON.stringify({ path: '/admin/signup-health#kings-club-tickets', at: Date.now() })
        );
        window.sessionStorage.removeItem('sp:session-alive');
        Object.defineProperty(window.navigator, 'standalone', { configurable: true, get: () => true });
      } catch (_e) {
        /* ignore */
      }
    });

    await page.goto('/hub', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(300);

    const pathname = await page.evaluate(() => window.location.pathname);
    expect(pathname).not.toMatch(/^\/admin(\/|$)/i);
    const saved = await page.evaluate(() => window.localStorage.getItem('sp:last-route'));
    if (saved !== null) {
      expect(JSON.parse(saved).path).not.toMatch(/^\/admin(\/|$)/i);
    }
  });

  test('/admin/signup-health renders sticky Back, Hub, and Consoles navigation on mobile', async ({ page }) => {
    // Prevent client-mode redirect to /auth/login when unauthenticated so shell chrome is inspectable
    await page.route('**/api/admin/auth-health-data**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          section: 'core',
          health: { new_users_15m: 1, new_users_1h: 2, new_users_24h: 10, errors_1h: 0, errors_24h: 0, last_probe_at: new Date().toISOString() },
          heartbeats: [],
          errors: [],
          dataSources: { supabase: true, posthog: true, guidePosthog: true, imap: true, resend: true, twilio: true },
          recentSignups: [],
          kingsClubTickets: [],
          generatedAt: new Date().toISOString(),
        }),
      })
    );
    await page.addInitScript(() => {
      const futureExp = Math.floor(Date.now() / 1000) + 3600;
      const fakeJwt = `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ exp: futureExp, sub: 'e2e-admin' }))}.sig`;
      window.localStorage.setItem('smarter-poker-auth', JSON.stringify({ access_token: fakeJwt }));
    });

    await page.goto('/admin/signup-health', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('button', { name: 'Go Back' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Hub', exact: true })).toHaveAttribute('href', '/hub');
    const consolesBtn = page.getByRole('button', { name: 'Consoles' });
    await expect(consolesBtn).toBeVisible();
    await consolesBtn.click();
    await expect(page.getByRole('menuitem', { name: 'Auth Health' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'World Hub' })).toHaveAttribute('href', '/hub');
  });

  test('/hub/admin/* offsets operator console bar cleanly below UniversalHeader', async ({ page }) => {
    await page.addInitScript(() => {
      const futureExp = Math.floor(Date.now() / 1000) + 3600;
      const fakeJwt = `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ exp: futureExp, sub: 'e2e-admin' }))}.sig`;
      window.localStorage.setItem('smarter-poker-auth', JSON.stringify({ access_token: fakeJwt }));
    });
    await page.goto('/hub/admin/home-game-operations', { waitUntil: 'domcontentloaded' });
    const bar = page.locator('[data-has-hub-header="true"]').first();
    await expect(bar).toBeVisible();
  });
});
