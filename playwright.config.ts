import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });

export default defineConfig({
  testDir: './e2e',
  snapshotPathTemplate: '{testDir}/{testFilePath}-snapshots/{arg}{ext}',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // The authenticated desktop/mobile matrix is too large for one serialized
  // CI worker (it exceeded a 90-minute job limit). Four workers keep the suite
  // bounded while leaving enough CPU and memory for the local Next.js server.
  workers: process.env.CI ? Number(process.env.PLAYWRIGHT_WORKERS || 4) : undefined,
  reporter: [['html', { open: 'never' }], ['list']],
  timeout: 30000,
  use: {
    baseURL:
      process.env.PLAYWRIGHT_BASE_URL ||
      process.env.NEXT_PUBLIC_BASE_URL ||
      'https://smarter.poker',
    trace: process.env.CI ? 'off' : 'on-first-retry',
    screenshot: 'only-on-failure',
    video: process.env.CI ? 'off' : 'retain-on-failure',
  },
  projects: [
    {
      name: 'setup',
      testMatch: /.*\.setup\.ts/,
    },
    {
      name: 'chromium',
      testMatch: /0.*\.spec\.ts/,
      // Channel SSR requires its own seeded provider. The mandatory footer job
      // runs it through videoLibraryChannelsBrowser.mjs after this same build.
      // bankroll-live, bankroll-write-live and training-pushfold-live run only against production, via their own configs.
      testIgnore: [/02[24]-world-menu-(visual|mobile-phase3)\.spec\.ts$/, /022-video-library-channels\.spec\.ts$/, /bankroll-live\.spec\.ts$/, /bankroll-write-live\.spec\.ts$/, /training-pushfold-live\.spec\.ts$/],
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'playwright/.auth/user.json',
      },
      dependencies: ['setup'],
    },
    {
      name: 'mobile-chrome',
      testMatch: /0.*\.spec\.ts/,
      // Channel SSR requires its own seeded provider. The mandatory footer job
      // runs it through videoLibraryChannelsBrowser.mjs after this same build.
      // bankroll-live, bankroll-write-live and training-pushfold-live run only against production, via their own configs.
      testIgnore: [/02[24]-world-menu-(visual|mobile-phase3)\.spec\.ts$/, /022-video-library-channels\.spec\.ts$/, /bankroll-live\.spec\.ts$/, /bankroll-write-live\.spec\.ts$/, /training-pushfold-live\.spec\.ts$/],
      use: {
        ...devices['Pixel 5'],
        storageState: 'playwright/.auth/user.json',
      },
      dependencies: ['setup'],
    },
    {
      // Phase 5 keeps the PNM cross-engine gate intentionally narrow: only the
      // dedicated route-family contract runs in Safari/WebKit, so the broader
      // authenticated Chromium suite does not multiply in CI.
      name: 'pnm-webkit',
      testMatch: /015-poker-near-me-phase-17\.spec\.ts$/,
      // The application's global push worker can deadlock Playwright's headless
      // WebKit process. Phase 17 owns page/history/accessibility behavior, not
      // push delivery, so keep that unrelated worker outside this narrow gate.
      use: { ...devices['Desktop Safari'], serviceWorkers: 'block' },
    },
    {
      name: 'pnm-mobile-webkit',
      testMatch: /015-poker-near-me-phase-17\.spec\.ts$/,
      use: { ...devices['iPhone 13'], serviceWorkers: 'block' },
    },
    {
      name: 'pa-webkit',
      testMatch: /021-personal-assistant\.spec\.ts$/,
      fullyParallel: false,
      use: {
        ...devices['Desktop Safari'],
        storageState: 'playwright/.auth/user.json',
      },
      dependencies: ['setup'],
    },
    {
      name: 'pa-mobile-webkit',
      testMatch: /021-personal-assistant\.spec\.ts$/,
      fullyParallel: false,
      use: {
        ...devices['iPhone 13'],
        storageState: 'playwright/.auth/user.json',
      },
      dependencies: ['setup'],
    },
    {
      name: 'footer-chromium',
      testMatch: /global-footer-visual\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'footer-webkit',
      testMatch: /global-footer-visual\.spec\.ts$/,
      // The global push worker can starve WebKit hydration while this project
      // walks every World route and viewport. Footer behavior does not own push
      // delivery, so keep that unrelated worker outside this visual contract.
      use: { ...devices['iPhone 13'], serviceWorkers: 'block' },
    },
    {
      // These two commerce-anatomy checks install their own deterministic
      // Marketplace session and API fixtures. Keep them independent from the
      // authenticated suite so --no-deps never requires a missing user.json.
      name: 'marketplace-audit-chromium',
      testMatch: /05-diamond-store\.spec\.ts$/,
      use: {
        ...devices['Desktop Chrome'],
        storageState: { cookies: [], origins: [] },
        serviceWorkers: 'block',
      },
    },
    {
      // Poker Near Me #SmarterDesign on rendered styles. Offline fixtures and
      // a synthetic session (no setup dependency); each test sets its own
      // viewport. The push worker is blocked for the reason footer-webkit gives.
      name: 'pnm-smarterdesign-chromium',
      testMatch: /pnm-smarterdesign-render\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], serviceWorkers: 'block' },
    },
    {
      // Approved pictures of Poker Near Me, drawn by CI's Chromium.
      name: 'pnm-pictures',
      testMatch: /pnm-pictures\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], serviceWorkers: 'block' },
    },
    {
      name: 'pnm-smarterdesign-webkit',
      testMatch: /pnm-smarterdesign-render\.spec\.ts$/,
      use: { ...devices['Desktop Safari'], serviceWorkers: 'block' },
    },
    {
      // Home Games with several signed-in phones on one in-memory room, a phone
      // that loses its signal, and every page at 320 pixels. Offline fixtures
      // and synthetic sessions (e2e/fixtures/homeGamesRoom.ts); no setup project.
      name: 'home-games-chromium',
      testMatch: /home-games-(live-seats|320)\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], serviceWorkers: 'block', storageState: { cookies: [], origins: [] } },
    },
    {
      name: 'home-games-webkit',
      testMatch: /home-games-(live-seats|320)\.spec\.ts$/,
      use: { ...devices['Desktop Safari'], serviceWorkers: 'block', storageState: { cookies: [], origins: [] } },
    },
    {
      name: 'world-menu-visual',
      testMatch: /022-world-menu-visual\.spec\.ts$/,
      fullyParallel: false,
      workers: 1,
      retries: 0,
      use: {
        ...devices['Desktop Chrome'],
        storageState: { cookies: [], origins: [] },
        serviceWorkers: 'block',
        locale: 'en-US',
        timezoneId: 'UTC',
      },
    },
    {
      name: 'world-menu-webkit',
      testMatch: /023-world-menu-webkit\.spec\.ts$/,
      fullyParallel: false,
      workers: 1,
      retries: 0,
      use: {
        ...devices['iPhone 13'],
        storageState: { cookies: [], origins: [] },
        serviceWorkers: 'block',
      },
    },
    {
      name: 'world-menu-phase3-chromium',
      testMatch: /024-world-menu-mobile-phase3\.spec\.ts$/,
      fullyParallel: false,
      workers: 1,
      retries: 0,
      use: {
        ...devices['iPhone 13'],
        storageState: { cookies: [], origins: [] },
        serviceWorkers: 'block',
      },
    },
    {
      name: 'world-menu-phase3-webkit',
      testMatch: /024-world-menu-mobile-phase3\.spec\.ts$/,
      fullyParallel: false,
      workers: 1,
      retries: 0,
      use: {
        ...devices['iPhone 13'],
        storageState: { cookies: [], origins: [] },
        serviceWorkers: 'block',
      },
    },
    {
      // Mobile performance budget for all thirteen non-Social World roots.
      // Unauthenticated, 375px,
      // throttled-CPU-free: it measures what ships, not the network.
      name: 'mobile-budget',
      testMatch: /mobile-budget\.spec\.ts$/,
      use: { ...devices['iPhone 13'], serviceWorkers: 'block' },
    },
    {
      // Phase 11 Trivia budget gate. It runs against the production build in
      // Global Footer E2E, takes four cold mobile samples per route, and keeps
      // service-worker cache hits out of the transfer-size measurements.
      name: 'trivia-performance',
      testMatch: /(trivia-performance-budget|loading-jump)\.spec\.ts$/,
      fullyParallel: true,
      retries: 0,
      use: {
        ...devices['Pixel 5'],
        browserName: 'chromium',
        serviceWorkers: 'block',
        storageState: { cookies: [], origins: [] },
      },
    },
    {
      // The installed-PWA rollback test must use a real service worker. Keep it
      // isolated and serial because unregister/re-register is origin-scoped.
      name: 'trivia-pwa',
      testMatch: /trivia-pwa-rollback\.spec\.ts$/,
      fullyParallel: false,
      workers: 1,
      retries: 0,
      use: {
        ...devices['Desktop Chrome'],
        serviceWorkers: 'allow',
        storageState: { cookies: [], origins: [] },
      },
    },
    {
      // Wave B Trivia mobile (390x844) and desktop (1440x900) layout & SEO smoke.
      name: 'trivia-wave-b-smoke',
      testMatch: /trivia-wave-b-smoke\.spec\.ts$/,
      fullyParallel: true,
      retries: 0,
      use: {
        ...devices['Desktop Chrome'],
        serviceWorkers: 'block',
        storageState: { cookies: [], origins: [] },
      },
    },
    {
      // Waves H-K conversion, offline playback, distribution, API guards and
      // the real credential-backed journey when its test account is configured.
      name: 'trivia-conversion',
      testMatch: /trivia-authenticated-e2e\.spec\.ts$/,
      fullyParallel: true,
      retries: 0,
      use: {
        ...devices['Desktop Chrome'],
        serviceWorkers: 'block',
        storageState: { cookies: [], origins: [] },
      },
    },
    {
      // Round 4 Poker Near Me desktop & mobile layout, SSR, and API smoke.
      name: 'pnm-round4-smoke',
      testMatch: /pnm-round4-smoke\.spec\.ts$/,
      fullyParallel: true,
      retries: 0,
      use: {
        ...devices['Desktop Chrome'],
        serviceWorkers: 'block',
        storageState: { cookies: [], origins: [] },
      },
    },
    {
      // Round 5 Poker Near Me compare, embed, payload budget, and filter smoke.
      name: 'pnm-round5-smoke',
      testMatch: /pnm-round5-smoke\.spec\.ts$/,
      fullyParallel: true,
      retries: 0,
      use: {
        ...devices['Desktop Chrome'],
        serviceWorkers: 'block',
        storageState: { cookies: [], origins: [] },
      },
    },
    {
      // Phase 5 Poker Near Me offline cache, embed configurator, compare 2.0, and passport OG smoke.
      name: 'pnm-offline-recovery',
      testMatch: /pnm-offline-recovery\.spec\.ts$/,
      fullyParallel: true,
      retries: 0,
      use: {
        ...devices['Desktop Chrome'],
        serviceWorkers: 'block',
        storageState: { cookies: [], origins: [] },
      },
    },
    {
      // Zero-to-Hero Poker Academy public + mocked-auth Chromium E2E suite.
      name: 'academy-chromium',
      testMatch: /(?:training-poker-academy|012-academy-home-first-step|033-academy-felt-lab-mobile-first-step)\.spec\.ts$/,
      fullyParallel: true,
      retries: 1,
      use: {
        ...devices['Desktop Chrome'],
        serviceWorkers: 'block',
        storageState: { cookies: [], origins: [] },
      },
    },
    {
      // Zero-to-Hero Poker Academy Mobile Safari / WebKit (iPhone 13) smoke suite.
      name: 'academy-mobile-webkit',
      testMatch: /training-poker-academy-mobile-webkit\.spec\.ts$/,
      fullyParallel: true,
      retries: 1,
      use: {
        ...devices['iPhone 13'],
        serviceWorkers: 'block',
        storageState: { cookies: [], origins: [] },
      },
    },
    {
      // Poker Academy device pass before release (e2e/academy-mobile-devices.spec.ts):
      // the key flows under iPhone (WebKit) and Pixel (Chromium) emulation.
      name: 'academy-device-iphone',
      testMatch: /academy-mobile-devices\.spec\.ts$/,
      fullyParallel: true,
      retries: 1,
      use: { ...devices['iPhone 13'], serviceWorkers: 'block', storageState: { cookies: [], origins: [] } },
    },
    {
      name: 'academy-device-pixel',
      testMatch: /academy-mobile-devices\.spec\.ts$/,
      fullyParallel: true,
      retries: 1,
      use: { ...devices['Pixel 7'], serviceWorkers: 'block', storageState: { cookies: [], origins: [] } },
    },
    {
      // Phase 2 Meta IAB auth UX, verified Pixel 1146750628163022, WebView guard & /data-deletion gate.
      name: 'meta-growth-chromium',
      testMatch: /meta-growth-hardening\.spec\.ts$/,
      fullyParallel: true,
      retries: 0,
      use: {
        ...devices['Desktop Chrome'],
        serviceWorkers: 'block',
        storageState: { cookies: [], origins: [] },
      },
    },
  ],
});
