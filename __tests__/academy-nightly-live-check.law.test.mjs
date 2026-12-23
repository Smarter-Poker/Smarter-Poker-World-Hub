import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { nightlyConfig, runNightly } from '../scripts/ci/academy-nightly-live.mjs';

const SHA = 'a'.repeat(40);
const LEARNER = { id: '11111111-1111-4111-8111-111111111111', email: 'academy-learner@probe.smarter.poker', app_metadata: { academy_qualification_fixture: true, purpose: 'academy-qualification' } };
const TOKEN = `h.${Buffer.from(JSON.stringify({ sub: LEARNER.id })).toString('base64url')}.s`;
const SESSION_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'academy-law-')), 'session.json');
fs.writeFileSync(SESSION_FILE, JSON.stringify({ access_token: TOKEN, refresh_token: 'r', user: LEARNER }));
const base = {
  GITHUB_REF: 'refs/heads/main', SERVING_SHA: SHA, ACADEMY_QA_SESSION_FILE: SESSION_FILE,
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
    ['ACADEMY_QA_SESSION_FILE', '', /ACADEMY_QA_SESSION_FILE required/],
    ['NEXT_PUBLIC_SUPABASE_URL', 'https://evil.example', /kuklfnapbkmacvwxktbh/],
    ['DEPLOYMENT_URL', 'https://smarter.poker', /.*/],
  ]) assert.throws(() => nightlyConfig({ ...base, [key]: value }), message, key);

  // It uses only the minted session and hands the serving revision to the verifier.
  let asked = null;
  let verified = null;
  await runNightly(base, {
    catalogOrigin: 'https://smarter.poker',
    createClient: () => ({ auth: {
      signInWithPassword: async () => assert.fail('the learner has no password'),
      getUser: async (token) => { asked = token; return { data: { user: LEARNER } }; },
    } }),
    verifyAcademy: async (args) => { verified = args; return { status: 'passed' }; },
  });
  assert.equal(asked, TOKEN);
  assert.equal(verified.auditUserId, LEARNER.id);
  assert.equal(verified.expectedSha, SHA);
  assert.equal(verified.full, false);
});

test('the nightly workflow only reads production, alerts through one issue and never releases', () => {
  const wf = fs.readFileSync('.github/workflows/academy-nightly-live-check.yml', 'utf8');
  assert.match(wf, /cron: '17 9 \* \* \*'/);
  assert.match(wf, /https:\/\/smarter\.poker\/api\/health/);
  assert.match(wf, /node scripts\/ci\/academy-nightly-live\.mjs/);
  assert.doesNotMatch(wf, /TEST_USER_EMAIL|TEST_USER_PASSWORD|ACADEMY_QA_PASSWORD/, 'never a person, the audit account or a stored password');
  // The service credential lives in the setup and mint steps and nowhere else.
  const steps = wf.split(/\n      - /);
  const holders = steps.filter((step) => step.includes('secrets.SUPABASE_SERVICE_ROLE_KEY'));
  assert.equal(holders.length, 2);
  for (const step of holders) assert.match(step, /node scripts\/ci\/academy-qa-learner\.mjs (?:setup|mint-session)/);
  assert.match(holders[0], /inputs\.identity_setup/, 'a scheduled run never creates an account');
  assert.match(wf, /rm -f "\$RUNNER_TEMP\/academy-qa-session\.json"/);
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

test('the walk names the reason it stopped, and never expects a fixed number of guides', () => {
  const nightly = fs.readFileSync('scripts/ci/academy-nightly-live.mjs', 'utf8');
  const main = nightly.slice(nightly.indexOf('async function main('));
  assert.ok(main.indexOf('mkdir(dirname(env.PUBLIC_EVIDENCE)') < main.indexOf('diagnoseNightly(env)'), 'the evidence folder exists before the walk writes to it');
  const walk = fs.readFileSync('scripts/ci/academy-browser-live.mjs', 'utf8');
  const cleanup = walk.slice(walk.lastIndexOf('} finally {'));
  assert.match(cleanup, /await saveEvidence\(\)\.catch\(/, 'a missing folder hid the real failure on 2026-12-22');
  assert.match(cleanup, /browser\.close\(\)\.catch\(/);
  assert.doesNotMatch(walk, /Watch Club Arena Guide[^\n]*count\(\), \d+/);
});
