import { defineConfig, devices } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

/**
 * hub-live: read-only signed-in check of the published World Hub
 * (e2e/hub-live.spec.ts), run only by .github/workflows/hub-live-check.yml.
 *
 * It plays as the isolated ordinary player vip-menu@probe.smarter.poker, which
 * has no password. The workflow mints one session first and this file only
 * reads it, so no password is ever involved. No retries: a flake here is
 * evidence about production.
 */
const baseURL = 'https://smarter.poker';
const file = process.env.HUB_LIVE_SESSION_FILE;
if (!file || !existsSync(file)) throw new Error('HUB_LIVE_SESSION_FILE is missing: the workflow mints the test player session first');
const session = readFileSync(file, 'utf8');
const userId = JSON.parse(session).user.id;
const signedIn = { storageState: { cookies: [], origins: [{ origin: baseURL, localStorage: [
  { name: 'smarter-poker-auth', value: session },
  // Poker Arena allows one device per account, so the player always has this
  // one: VIP_MENU_QA_DEVICE_ID in scripts/ci/vip-menu-qa-identity.mjs.
  { name: 'ca_device_id', value: '5f1c0e2a-7b3d-4c8e-9a61-2d4f8b3c9e17' },
  // The one-time notifications question is not what this check is about.
  { name: `sp_firstrun_notif_v2_${userId}`, value: '1' },
] }] } };

export default defineConfig({
  testDir: './e2e',
  testMatch: /(hub|earn-diamonds|loading-jump|diamond-wallet)-live\.spec\.ts$/,
  forbidOnly: true,
  retries: 0,
  workers: 2,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  outputDir: 'test-results/hub-live/artifacts',
  reporter: [['list'], ['json', { outputFile: 'test-results/hub-live/report.json' }]],
  use: { baseURL, trace: 'off', video: 'off', screenshot: 'only-on-failure', serviceWorkers: 'block', timezoneId: 'America/Chicago', locale: 'en-US' },
  projects: [
    { name: 'hub-live-phone', use: { ...devices['Pixel 5'], viewport: { width: 390, height: 664 }, ...signedIn } },
    // Every browser on an iPhone is WebKit. Claiming a daily reward is the one action checked there.
    { name: 'hub-live-iphone', grep: /waiting daily reward/, use: { ...devices['iPhone 13'], ...signedIn } },
    { name: 'hub-live-desktop', testIgnore: /loading-jump-live/, use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, ...signedIn } },
  ],
});
