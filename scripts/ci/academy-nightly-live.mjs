/**
 * The nightly live Poker Academy check (.github/workflows/academy-nightly-live-check.yml).
 *
 * The release verification (training-phase6-public-certificate.mjs) proves one
 * named revision, so it insists that the checked-out source IS that revision.
 * The nightly check asks a different question: does the Academy that is live
 * right now still work? It therefore takes the revision production reports
 * (/api/health) as the expected one, and the verifier confirms the deployment
 * it walks really serves that revision before anything else. It walks the
 * Academy only as the isolated qualification learner (academy-qa-learner.mjs).
 *
 * diagnoseNightly() runs the night in order and names exactly one primary
 * outcome, each with its own plain-words explanation and fix in the issue:
 *
 *   passed            everything checked and worked
 *   site-down         https://smarter.poker/api/health did not answer with a revision
 *   voice-broken      a recorded voice file or manifest is definitely missing or wrong
 *   voice-unknown     the voice CDN could not be read, so we could not tell
 *   secret-missing    the ACADEMY_QA_PASSWORD Actions secret is not set
 *   sign-in-refused   the secret is set but Supabase refused the sign-in
 *                     (the learner account does not exist, or the password differs)
 *   auth-unknown      Supabase Auth could not be reached, so we could not tell
 *   learner-unmarked  the sign-in worked but the account is not the marked learner
 *   academy-defect    the learner signed in and the Academy walk itself failed
 *
 * The voice check needs no sign-in, so it runs (and can fail the night) even
 * while the test learner is not set up. "Could not tell" is never a pass.
 */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateImmutableDeploymentUrl } from '../training-phase6-production-delivery-attestation.mjs';
import { collectAcademy } from './training-phase6-public-certificate.mjs';
import { ACADEMY_QA_LEARNER_EMAIL, AUTH_ORIGIN, assertAcademyQaLearner } from './academy-qa-learner.mjs';
import { checkLiveVoice } from './academy-voice-live.mjs';

export const HEALTH_URL = 'https://smarter.poker/api/health';
const REPO = 'Smarter-Poker/Smarter-Poker-World-Hub';
const WORKFLOW = 'academy-nightly-live-check.yml';

export function nightlyConfig(env) {
  assert.equal(env.GITHUB_REF, 'refs/heads/main', 'the nightly check runs from main');
  assert.match(env.SERVING_SHA || '', /^[a-f0-9]{40}$/, 'the serving revision is required');
  for (const key of ['ACADEMY_QA_PASSWORD', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'PUBLIC_EVIDENCE']) assert.ok(env[key], `${key} required`);
  assert.equal(env.NEXT_PUBLIC_SUPABASE_URL, 'https://kuklfnapbkmacvwxktbh.supabase.co');
  return { origin: validateImmutableDeploymentUrl(env.DEPLOYMENT_URL), expectedSha: env.SERVING_SHA, verifyRecovery: false, verifyReplay: false, academy: true };
}

export async function runNightly(env = process.env, runtime = {}) {
  const config = nightlyConfig(env);
  return await collectAcademy({ ...env, TRAINING_VERIFICATION: 'academy' }, config, runtime);
}

/** Reads what production serves. Returns { ok, sha, url } or { ok: false, detail }. Never throws. */
export async function resolveServing(fetchImpl = fetch, { attempts = 3, waitMs = 5000 } = {}) {
  let detail = 'no answer';
  for (let i = 0; i < attempts; i += 1) {
    if (i) await new Promise((r) => setTimeout(r, waitMs));
    try {
      const response = await fetchImpl(HEALTH_URL, { signal: AbortSignal.timeout(20000) });
      if (!response.ok) { detail = `HTTP ${response.status}`; continue; }
      let body;
      try { body = await response.json(); } catch { detail = 'answered, but not with JSON'; continue; }
      const sha = String(body?.commitSha || '');
      const host = String(body?.deploymentUrl || '');
      if (!/^[a-f0-9]{40}$/.test(sha) || !/^[a-z0-9-]+\.vercel\.app$/.test(host)) {
        detail = 'answered, but did not name the revision and deployment it serves';
        continue;
      }
      return { ok: true, sha, url: `https://${host}` };
    } catch (error) {
      detail = `no answer (${error?.name || 'error'})`;
    }
  }
  return { ok: false, detail };
}

/** Classifies a refused or failed password sign-in from the Supabase Auth error. */
export function classifySignInError(error) {
  const status = Number(error?.status);
  const code = String(error?.code || '');
  const message = String(error?.message || '');
  if (!Number.isFinite(status) || status === 0 || status === 429 || status >= 500 || /fetch|network|timed? ?out/i.test(error?.name || '')) {
    return { outcome: 'auth-unknown', detail: `Supabase Auth did not give an answer we can read (${status || 'no status'}${code ? ', ' + code : ''})` };
  }
  if (code === 'email_not_confirmed') return { outcome: 'sign-in-refused', reason: 'unconfirmed', detail: 'the account exists but its email is not confirmed' };
  if (code === 'user_banned') return { outcome: 'sign-in-refused', reason: 'banned', detail: 'the account exists but is banned' };
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(message)) {
    return { outcome: 'sign-in-refused', reason: 'credentials', detail: 'Supabase answered "invalid login credentials": the account does not exist, or its password is not the one in the secret' };
  }
  return { outcome: 'sign-in-refused', reason: 'other', detail: `Supabase refused the sign-in (HTTP ${status}${code ? ', ' + code : ''})` };
}

/** Signs in as the learner without walking anything. Never throws. */
export async function probeLearnerSignIn(env, createClient) {
  try {
    const client = createClient(AUTH_ORIGIN, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const login = await client.auth.signInWithPassword({ email: ACADEMY_QA_LEARNER_EMAIL, password: env.ACADEMY_QA_PASSWORD });
    if (login.error || !login.data?.session) return classifySignInError(login.error || { status: 0, message: 'no session' });
    const checked = await client.auth.getUser(login.data.session.access_token);
    if (checked.error) return classifySignInError(checked.error);
    try {
      assertAcademyQaLearner(checked.data?.user);
    } catch (error) {
      return { outcome: 'learner-unmarked', detail: String(error?.message || error) };
    }
    try { await client.auth.signOut({ scope: 'local' }); } catch { /* local only, never a person's session */ }
    return { outcome: 'signed-in' };
  } catch (error) {
    return { outcome: 'auth-unknown', detail: `the sign-in threw before Supabase answered (${error?.name || 'error'})` };
  }
}

/**
 * Runs the whole night and returns { outcome, exitCode, serving, voice, signIn, walk }.
 * runtime: { fetchImpl, createClient, runNightly, voice } for tests.
 */
export async function diagnoseNightly(env = process.env, runtime = {}) {
  const fetchImpl = runtime.fetchImpl || fetch;
  const result = { outcome: 'passed', serving: null, voice: null, signIn: null, walk: null };
  result.serving = await (runtime.resolveServing || resolveServing)(fetchImpl);
  if (!result.serving.ok) return finish(result, 'site-down');

  result.voice = await (runtime.checkVoice || checkLiveVoice)({ fetchImpl });
  const voiceOutcome = result.voice.status === 'failed' ? 'voice-broken' : result.voice.status === 'unknown' ? 'voice-unknown' : null;

  if (!env.ACADEMY_QA_PASSWORD) {
    result.signIn = { outcome: 'secret-missing' };
    return finish(result, voiceOutcome || 'secret-missing');
  }
  if (!env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    result.signIn = { outcome: 'secret-missing', detail: 'NEXT_PUBLIC_SUPABASE_ANON_KEY is not available to the workflow' };
    return finish(result, voiceOutcome || 'secret-missing');
  }
  const createClient = runtime.createClient || (await import('@supabase/supabase-js')).createClient;
  result.signIn = await probeLearnerSignIn(env, createClient);
  if (result.signIn.outcome !== 'signed-in') return finish(result, voiceOutcome || result.signIn.outcome);

  try {
    const walk = await (runtime.runNightly || runNightly)({ ...env, SERVING_SHA: result.serving.sha, DEPLOYMENT_URL: result.serving.url }, runtime.walkRuntime || {});
    result.walk = { outcome: walk?.status === 'passed' ? 'passed' : 'failed', status: walk?.status || 'unknown' };
    if (result.walk.outcome !== 'passed') result.walk.detail = `the walk finished with status ${result.walk.status}`;
  } catch (error) {
    result.walk = { outcome: 'failed', detail: String(error?.message || error).slice(0, 600) };
  }
  return finish(result, voiceOutcome || (result.walk.outcome === 'passed' ? 'passed' : 'academy-defect'));
}

function finish(result, outcome) {
  result.outcome = outcome;
  result.exitCode = outcome === 'passed' ? 0 : /unknown$/.test(outcome) ? 3 : 1;
  return result;
}

const SETUP_STEPS = [
  '1. On a trusted machine with the repository checked out and the Supabase service-role key for project `kuklfnapbkmacvwxktbh` (never paste it anywhere else), choose a new password of at least 24 characters and run once:',
  '   ```',
  '   ACADEMY_QA_SETUP=1 \\',
  '   NEXT_PUBLIC_SUPABASE_URL=https://kuklfnapbkmacvwxktbh.supabase.co \\',
  '   SUPABASE_SERVICE_ROLE_KEY=<service-role key> \\',
  '   ACADEMY_QA_PASSWORD=<the new password> \\',
  '   node scripts/ci/academy-qa-learner.mjs',
  '   ```',
  `   It creates (or, if it already exists and is marked, re-keys) the isolated learner \`${ACADEMY_QA_LEARNER_EMAIL}\` and prints \`{"status":"ready",...}\`. It refuses to touch any account that is not the marked learner.`,
  `2. Store the same password as the Actions secret \`ACADEMY_QA_PASSWORD\`: GitHub, ${REPO}, Settings, Secrets and variables, Actions, New repository secret (or \`gh secret set ACADEMY_QA_PASSWORD --repo ${REPO}\`). The secret \`NEXT_PUBLIC_SUPABASE_ANON_KEY\` must exist too.`,
  `3. Run the check again: Actions, Poker Academy Nightly Live Check, Run workflow on main (or \`gh workflow run ${WORKFLOW} --repo ${REPO} --ref main\`). A passing run closes this issue by itself.`,
];

/** Plain-words explanation and fix for each outcome. */
export function explainOutcome(outcome, result = {}) {
  const sha = result.serving?.sha || 'unknown';
  switch (outcome) {
    case 'site-down':
      return { title: 'smarter.poker Did Not Answer', what: `The site did not answer the health check at ${HEALTH_URL} with the revision it serves (${result.serving?.detail || 'no detail'}), so nothing else was checked.`,
        fix: ['1. Open https://smarter.poker and https://smarter.poker/api/health in a browser.', '2. If they fail, check the latest production deployment of the Vercel project hub-vanguard and its runtime errors.', '3. Once the site answers, run this check again (Actions, Poker Academy Nightly Live Check, Run workflow).'] };
    case 'voice-broken':
      return { title: 'A Recorded Voice File Is Missing Or Broken', what: 'The site points learners at recorded voice files that the Supabase CDN does not serve as audio. Learners hear the browser voice instead of the recording on those pages.',
        fix: ['1. Read the list of failing recordings below.', '2. Re-render and upload the voice with the Academy Voice workflow (.github/workflows/academy-voice.yml); it writes the audio to the academy-voice bucket and the manifests in public/academy/voice/.', '3. If a manifest names a file that was pruned, regenerate the manifest with scripts/academy-voice/exportNarrationManifest.mjs so the site and the bucket agree, and merge it.'] };
    case 'voice-unknown':
      return { title: 'The Recorded Voice Could Not Be Checked', what: 'The Supabase storage CDN did not give an answer we can read for some voice files (network error, rate limit or a server error). Nothing was proved missing, but this is not a pass.',
        fix: ['1. Check https://status.supabase.com for a storage incident.', '2. Run this check again. If it keeps happening, the list below names the files and answers.'] };
    case 'secret-missing':
      return { title: 'The Academy Test Learner Is Not Set Up', what: `The Actions secret ACADEMY_QA_PASSWORD is not set${result.signIn?.detail ? ' (' + result.signIn.detail + ')' : ''}, so the check cannot sign in as the isolated test learner and did not walk the Academy. The recorded voice was still checked (see below).`, fix: SETUP_STEPS };
    case 'sign-in-refused':
      return { title: 'The Academy Test Learner Could Not Sign In', what: `The secret ACADEMY_QA_PASSWORD is set, but Supabase refused the sign-in for ${ACADEMY_QA_LEARNER_EMAIL}: ${result.signIn?.detail || 'refused'}. Either the account was never created, or the secret holds a different password from the account.`,
        fix: ['Running the setup again fixes both cases: it creates the learner if it is missing and installs the password if it exists.', ...SETUP_STEPS] };
    case 'auth-unknown':
      return { title: 'Supabase Sign-In Could Not Be Checked', what: `Supabase Auth did not give an answer we can read (${result.signIn?.detail || 'no detail'}). The secret may be fine; we could not tell, and this is not a pass.`,
        fix: ['1. Check https://status.supabase.com for an Auth incident.', '2. Run this check again.'] };
    case 'learner-unmarked':
      return { title: 'The Test Learner Account Is Not The Marked Fixture', what: `The sign-in worked, but the account is not the marked isolated learner (${result.signIn?.detail || 'not marked'}). The check refuses to write progress to it.`,
        fix: ['1. Do not reuse a person\'s account. If someone signed up with this address, delete that account in Supabase Auth.', ...SETUP_STEPS] };
    case 'academy-defect':
      return { title: 'The Live Academy Failed Its Walk', what: `The test learner signed in, and the walk of the live Academy on revision ${sha} failed: ${result.walk?.detail || 'no detail'}. This is a real Academy defect (or production changed mid-run).`,
        fix: ['1. Download the evidence artifact of the run below (academy-nightly-<run id>) to see which step and width failed.', '2. Reproduce on https://smarter.poker/hub/poker-academy at that width and fix the cause through a pull request.', '3. Run this check again after the fix is live.'] };
    default:
      return { title: 'Passing', what: 'Everything checked worked.', fix: [] };
  }
}

/** The issue title and Markdown body for a result. */
export function issueText(result, { runUrl = '' } = {}) {
  const { title, what, fix } = explainOutcome(result.outcome, result);
  const lines = [`## ${title}`, '', `**Outcome code:** \`${result.outcome}\``, '', what, '', '## How To Fix It', '', ...fix, ''];
  lines.push('## Everything This Run Checked', '');
  lines.push(`- Site: ${result.serving?.ok ? `serving ${result.serving.sha} from ${result.serving.url}` : `not answering (${result.serving?.detail || 'not checked'})`}`);
  if (result.voice) {
    const checked = result.voice.manifests.reduce((n, m) => n + (m.checked || 0), 0);
    lines.push(`- Recorded voice: ${result.voice.status} (${result.voice.manifests.length} manifests, ${checked} recordings sampled)`);
    for (const p of result.voice.problems.slice(0, 40)) {
      lines.push(`  - ${p.kind === 'manifest' ? `manifest ${p.group}` : `${p.group}: ${p.label}`}: **${p.outcome}** (${p.detail || ''}) ${p.url || ''}`);
    }
  } else lines.push('- Recorded voice: not checked');
  lines.push(`- Test learner sign-in: ${result.signIn ? result.signIn.outcome + (result.signIn.detail ? ' (' + result.signIn.detail + ')' : '') : 'not checked'}`);
  lines.push(`- Academy walk: ${result.walk ? result.walk.outcome + (result.walk.detail ? ' (' + result.walk.detail + ')' : '') : 'not run'}`);
  lines.push('');
  if (runUrl) lines.push(`Run: ${runUrl}`, '');
  lines.push('This issue is rewritten by every failing nightly run and closed by the first passing one. The check only reads production; it never deploys, retries or repairs anything.');
  return { title: `Poker Academy Nightly Check: ${title}`, body: lines.join('\n') };
}

async function main(env = process.env) {
  assert.equal(env.GITHUB_REF, 'refs/heads/main', 'the nightly check runs from main');
  const result = await diagnoseNightly(env);
  const text = issueText(result, { runUrl: env.RUN_URL || '' });
  if (env.NIGHTLY_REPORT_DIR) {
    await mkdir(env.NIGHTLY_REPORT_DIR, { recursive: true });
    await writeFile(`${env.NIGHTLY_REPORT_DIR}/diagnosis.json`, JSON.stringify(result, null, 2));
    await writeFile(`${env.NIGHTLY_REPORT_DIR}/issue-title.txt`, text.title);
    await writeFile(`${env.NIGHTLY_REPORT_DIR}/issue-body.md`, text.body);
  }
  if (env.PUBLIC_EVIDENCE) await mkdir(dirname(env.PUBLIC_EVIDENCE), { recursive: true });
  console.log(`ACADEMY_NIGHTLY_OUTCOME=${result.outcome}`);
  console.log(text.body);
  return result.exitCode;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((code) => { process.exitCode = code; }).catch((error) => {
    console.error('ACADEMY_NIGHTLY_LIVE_CHECK_FAILED: ' + (error?.message || error));
    process.exitCode = 1;
  });
}
