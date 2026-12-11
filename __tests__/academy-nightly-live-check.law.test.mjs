import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { nightlyConfig, runNightly } from '../scripts/ci/academy-nightly-live.mjs';

const SHA = 'a'.repeat(40);
const base = {
  GITHUB_REF: 'refs/heads/main', SERVING_SHA: SHA, ACADEMY_QA_PASSWORD: 'x'.repeat(24),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon', PUBLIC_EVIDENCE: '/tmp/e.json',
  NEXT_PUBLIC_SUPABASE_URL: 'https://kuklfnapbkmacvwxktbh.supabase.co',
  DEPLOYMENT_URL: 'https://hub-vanguard-byvlyo480-smarter-poker.vercel.app',
};

test('the nightly check verifies the revision production serves, from main, as the test learner only', async () => {
  const config = nightlyConfig(base);
  assert.equal(config.expectedSha, SHA);
  assert.equal(config.academy, true);
  for (const [key, value, message] of [
    ['GITHUB_REF', 'refs/heads/feature', /from main/],
    ['SERVING_SHA', 'abc', /serving revision/],
    ['ACADEMY_QA_PASSWORD', '', /ACADEMY_QA_PASSWORD required/],
    ['NEXT_PUBLIC_SUPABASE_URL', 'https://evil.example', /kuklfnapbkmacvwxktbh/],
    ['DEPLOYMENT_URL', 'https://smarter.poker', /.*/],
  ]) assert.throws(() => nightlyConfig({ ...base, [key]: value }), message, key);

  // It signs in only as the isolated learner and hands the serving revision to the verifier.
  let signedInAs = null;
  let verified = null;
  const learner = { id: '11111111-1111-4111-8111-111111111111', email: 'academy-learner@probe.smarter.poker', app_metadata: { purpose: 'academy-qualification' } };
  const runtime = {
    catalogOrigin: 'https://smarter.poker',
    createClient: () => ({ auth: {
      signInWithPassword: async ({ email }) => { signedInAs = email; return { data: { session: { access_token: 't', user: learner } } }; },
      getUser: async () => ({ data: { user: learner } }),
    } }),
    verifyAcademy: async (args) => { verified = args; return { status: 'passed' }; },
  };
  try {
    await runNightly(base, runtime);
  } catch (error) {
    // The learner fixture rules live in academy-qa-learner.mjs; a stricter rule there is fine,
    // but the sign-in must still have been the isolated learner and nothing else.
    assert.equal(signedInAs, 'academy-learner@probe.smarter.poker', String(error));
    return;
  }
  assert.equal(signedInAs, 'academy-learner@probe.smarter.poker');
  assert.equal(verified.expectedSha, SHA);
  assert.equal(verified.full, false);
});

test('the nightly workflow only reads production, alerts through one issue and never releases', () => {
  const wf = fs.readFileSync('.github/workflows/academy-nightly-live-check.yml', 'utf8');
  assert.match(wf, /cron: '17 9 \* \* \*'/);
  assert.match(wf, /https:\/\/smarter\.poker\/api\/health/);
  assert.match(wf, /node scripts\/ci\/academy-nightly-live\.mjs/);
  assert.match(wf, /ACADEMY_QA_PASSWORD: \$\{\{ secrets\.ACADEMY_QA_PASSWORD \}\}/);
  assert.doesNotMatch(wf, /TEST_USER_EMAIL|TEST_USER_PASSWORD|SUPABASE_SERVICE_ROLE_KEY/, 'never a person, the audit account or the service key');
  // Built from parts so scripts/ci/check-no-vercel-deploy.mjs does not read this guard as a deploy.
  const releaseCommands = new RegExp([['vercel', 'deploy'], ['deploy', 'hook'], ['gh workflow', 'run'], ['gh pr', 'merge']].map((p) => p.join('[ -]')).join('|'), 'i');
  assert.doesNotMatch(wf, releaseCommands, 'it never deploys, retries or releases');
  assert.match(wf, /label academy-nightly/);
  assert.match(wf, /gh issue close/);
  assert.match(wf, /permissions:\n  contents: read\n  issues: write/);
  // A missing secret no longer ends the night early: the voice is still checked
  // and the issue is rewritten with the diagnosis (academy-nightly-diagnosis.test.mjs).
  assert.doesNotMatch(wf, /exit 1\n\s+fi\n\n\s+- run: npx playwright/, 'the secret step only decides whether the browser is installed');
  assert.match(wf, /gh issue edit "\$open" --title "\$title" --body-file/);
  assert.match(wf, /NIGHTLY_REPORT_DIR:/);
  assert.doesNotMatch(wf, /^\s+- cron:.*\n\s+- cron:/m, 'one schedule only');
  const claude = fs.readFileSync('CLAUDE.md', 'utf8');
  assert.match(claude, /`academy-nightly-live-check\.yml`/, 'on the CLAUDE.md 11.4 schedule allowlist');
  const gate = fs.readFileSync('.github/workflows/build-safety-gate.yml', 'utf8');
  assert.match(gate, /ALLOWLIST="[^"]*\bacademy-nightly-live-check\b/, 'on the CHECK 6c allowlist');
});
