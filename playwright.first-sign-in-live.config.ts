import { defineConfig, devices } from '@playwright/test';

/**
 * The new-player screens on the published site (e2e/041-first-sign-in-flow.spec.ts),
 * run only by .github/workflows/hub-live-check.yml. Same tests as the browser
 * gate, real pages. Every account, API and tracker request is answered or
 * refused inside the browser, so it signs nobody up and writes nothing.
 * One retry: a single slow page load is not an outage, two are.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: /041-first-sign-in-flow\.spec\.ts$/,
  forbidOnly: true,
  retries: 1,
  workers: 1,
  timeout: 120_000,
  maxFailures: 3,
  expect: { timeout: 20_000 },
  outputDir: 'test-results/first-sign-in-live/artifacts',
  reporter: [['list'], ['json', { outputFile: 'test-results/first-sign-in-live/report.json' }]],
  use: { ...devices['Pixel 5'], actionTimeout: 20_000, navigationTimeout: 45_000, baseURL: 'https://smarter.poker', trace: 'off', video: 'off', screenshot: 'only-on-failure', timezoneId: 'America/Chicago', locale: 'en-US' },
});
