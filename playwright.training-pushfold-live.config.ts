import { defineConfig, devices } from '@playwright/test';

/**
 * training-pushfold-live: signed-in check of the published push/fold training
 * games at a 375px phone viewport (e2e/training-pushfold-live.spec.ts). Run
 * only by the `training-pushfold-live` suite of
 * .github/workflows/e2e-tests.yml, always against https://smarter.poker.
 *
 * One worker, in order: the lobby, then one question of mtt-001, then one of
 * spins-004, all as the same account. No retries: a flake here is evidence
 * about production, and a retry would also answer a second question. The
 * sign-in is the shared e2e/00-auth.setup.ts (TEST_USER_EMAIL, the platform
 * service account; it refuses to guess an account). No trace or video: they
 * would carry the session.
 * TRAINING_CONCEPTS_ONLY=1 selects one answer in each of the eight reviewed concept banks;
 * the full and Safari scrolling modes retain their existing selections.
 */
const verifyFlop = process.env.TRAINING_FLOP_ONLY === '1';
const verifySafariScroll = process.env.TRAINING_SCROLL_WEBKIT === '1';
const verifyConceptsOnly = process.env.TRAINING_CONCEPTS_ONLY === '1';
const conceptTitle = /(?:psy-003: reviewed Cooler Cage|psy-001: reviewed Tilt Control|adv-013: reviewed Combo Counting|psy-019: reviewed Autopilot Escape|psy-020: reviewed Mind Master|psy-011: reviewed Session Stamina|psy-014: reviewed Bankroll Mind|psy-015: reviewed Winners Tilt) concepts save one answer and advance once$/;
if (verifyConceptsOnly && verifySafariScroll) {
  throw new Error('Select either concepts-only or scrolling-only verification, not both.');
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  workers: 1,
  timeout: verifyConceptsOnly ? 120_000 : 240_000,
  expect: { timeout: 20_000 },
  outputDir: 'test-results/training-pushfold-live/artifacts',
  reporter: [['list'], ['json', { outputFile: 'test-results/training-pushfold-live/report.json' }]],
  use: {
    baseURL: 'https://smarter.poker',
    trace: 'off',
    video: 'off',
    screenshot: 'only-on-failure',
    serviceWorkers: 'block',
    timezoneId: 'America/Chicago',
    locale: 'en-US',
  },
  projects: [
    { name: 'setup', testMatch: /00-auth\.setup\.ts$/ },
    {
      name: 'training-pushfold-live-mobile-375',
      testMatch: /training-pushfold-live\.spec\.ts$/,
      grep: verifyFlop ? /cash-002: a validated Pio spot/ : verifyConceptsOnly ? conceptTitle : verifySafariScroll ? /mtt-001:/ : undefined,
      grepInvert: verifyConceptsOnly ? undefined : conceptTitle,
      use: {
        ...(verifySafariScroll ? devices['iPhone 13'] : devices['Pixel 5']),
        viewport: { width: 375, height: 812 },
        storageState: 'playwright/.auth/user.json',
      },
      dependencies: ['setup'],
    },
  ],
});
