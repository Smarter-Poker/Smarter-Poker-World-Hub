import { defineConfig, devices } from '@playwright/test';

/**
 * hub-live: read-only signed-in check of the published World Hub
 * (e2e/hub-live.spec.ts), run only by the `hub-live` suite of
 * .github/workflows/e2e-tests.yml. The sign-in is the shared
 * e2e/00-auth.setup.ts and its platform service account.
 * No retries: a flake here is evidence about production.
 */
const signedIn = { storageState: 'playwright/.auth/user.json' };
export default defineConfig({
  testDir: './e2e',
  forbidOnly: true,
  retries: 0,
  workers: 2,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  outputDir: 'test-results/hub-live/artifacts',
  reporter: [['list'], ['json', { outputFile: 'test-results/hub-live/report.json' }]],
  use: { baseURL: 'https://smarter.poker', trace: 'off', video: 'off', screenshot: 'only-on-failure', serviceWorkers: 'block', timezoneId: 'America/Chicago', locale: 'en-US' },
  projects: [
    { name: 'setup', testMatch: /00-auth\.setup\.ts$/ },
    { name: 'hub-live-phone', testMatch: /hub-live\.spec\.ts$/, use: { ...devices['Pixel 5'], viewport: { width: 390, height: 664 }, ...signedIn }, dependencies: ['setup'] },
    { name: 'hub-live-desktop', testMatch: /hub-live\.spec\.ts$/, use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, ...signedIn }, dependencies: ['setup'] },
  ],
});
