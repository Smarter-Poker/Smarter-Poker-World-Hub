import { test as setup, expect } from '@playwright/test';
import * as path from 'path';
import { openHubSignedIn, passwordSession } from './fixtures/signedInSession.mjs';
import { installTrainingConceptNetworkGuard } from './fixtures/trainingPushfoldLiveGuard.mjs';

const authFile = path.resolve(__dirname, '../playwright/.auth/user.json');

setup('authenticate', async ({ page }, testInfo) => {
  // Longer than every wait below together.
  setup.setTimeout(180000);
  // The bounded Training concept proof must keep tracker GETs and sockets
  // off the network before the first page loads, not only after sign-in. Other
  // suites retain their existing auth setup and transport behavior.
  const trainingConceptNetwork = process.env.TRAINING_CONCEPTS_ONLY === '1'
    ? await installTrainingConceptNetworkGuard(page.context(), { authOnly: true })
    : null;
  /**
   * Say what is missing, rather than throwing on undefined.
   *
   * Without this, an absent TEST_USER_PASSWORD reached the sign-in and produced
   * "page.fill: value: expected string, got undefined" - three times, once per
   * retry - which fails the setup project and with it all 244 tests. Nothing in
   * that message mentions a secret, an environment variable, or CI
   * configuration, and it is the first thing anyone reads when the suite is
   * red.
   *
   * This is NOT skipped when the value is absent. A suite that quietly passes
   * without ever signing in is worse than one that fails: every assertion after
   * this point would be made against a logged-out page and would still go
   * green.
   */
  if (!process.env.TEST_USER_PASSWORD) {
    throw new Error(
      'TEST_USER_PASSWORD is not set, so the E2E suite cannot sign in and every ' +
        'spec after this one would run logged out.\n' +
        '  CI:    add it as a repository secret and pass it in the "Run Playwright tests" ' +
        'step of .github/workflows/e2e-tests.yml\n' +
        '  local: it is already in .env.local'
    );
  }

  // 2026-09-04: the account comes from the environment, never from this file.
  // It used to be Dan's personal address, so every CI run signed in as him
  // ("KEEP MY ACCOUNT CLEAN"). TEST_USER_EMAIL is the platform service account;
  // CI passes it from a repository variable.
  if (!process.env.TEST_USER_EMAIL) {
    throw new Error('TEST_USER_EMAIL is not set - refusing to guess an account');
  }

  // Not through the form: its front door refuses automated browsers, by design.
  // The reasons, and the promise that no report carries a password, are in
  // fixtures/signedInSession.mjs. It also records the one-time notifications
  // question as answered, so it cannot open over an unrelated spec.
  await openHubSignedIn(page, await passwordSession());

  // Save authentication state to persist across all remaining Playwright worker nodes
  await page.context().storageState({ path: authFile });
  if (trainingConceptNetwork) {
    await testInfo.attach('training-concept-auth-network', {
      body: JSON.stringify(trainingConceptNetwork), contentType: 'application/json',
    });
    expect(trainingConceptNetwork.blockedSpend, 'Training auth attempted a spend (blocked)').toEqual([]);
    expect(trainingConceptNetwork.blockedOutsideWrites, 'Training auth attempted an unrelated write (blocked)').toEqual([]);
  }
});
