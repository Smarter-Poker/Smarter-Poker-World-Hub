/**
 * The nightly live Academy check names exactly what is wrong.
 * scripts/ci/academy-nightly-live.mjs (diagnoseNightly, issueText) and
 * scripts/ci/academy-voice-live.mjs (checkLiveVoice).
 *
 * Each failure the owner can meet is its own outcome with its own fix, and
 * "could not tell" is never a pass (exit code 3, not 0).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  diagnoseNightly, issueText, classifySignInError, resolveServing, HEALTH_URL,
} from '../scripts/ci/academy-nightly-live.mjs';
import {
  checkLiveVoice, probeVoiceFile, sampleVoiceRequests, voiceRequestsFromManifest, VOICE_MANIFESTS, MIN_VOICE_BYTES,
} from '../scripts/ci/academy-voice-live.mjs';

const SHA = 'b'.repeat(40);
const HEALTH = { commitSha: SHA, deploymentUrl: 'hub-vanguard-abc123-smarter-poker.vercel.app' };
const LEARNER = {
  id: '11111111-1111-4111-8111-111111111111', email: 'academy-learner@probe.smarter.poker',
  app_metadata: { academy_qualification_fixture: true, purpose: 'academy-qualification' },
  user_metadata: { username: 'academy-qa-learner' },
};

function res(status, { json, headers = {} } = {}) {
  const h = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)]));
  return { status, ok: status >= 200 && status < 300, headers: { get: (k) => h.get(k.toLowerCase()) ?? null }, json: async () => json, body: null };
}

/** A fake internet: the health endpoint, the real committed manifests, and an audio CDN. */
function fakeFetch({ health = () => res(200, { json: HEALTH }), audio = () => res(200, { headers: { 'content-type': 'audio/mp4', 'content-length': 40000 } }), manifest } = {}) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET' });
    if (url === HEALTH_URL) return health();
    const m = /^https:\/\/smarter\.poker\/academy\/voice\/([a-z0-9-]+)\.json$/.exec(url);
    if (m) {
      if (manifest) { const out = manifest(m[1]); if (out) return out; }
      return res(200, { json: JSON.parse(fs.readFileSync(`public/academy/voice/${m[1]}.json`, 'utf8')) });
    }
    if (url.startsWith('https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/academy-voice/')) return audio(url, init);
    throw new Error('unexpected url ' + url);
  };
  fn.calls = calls;
  return fn;
}

const signInClient = (login, user = LEARNER) => () => ({ auth: {
  signInWithPassword: async () => login,
  getUser: async () => ({ data: { user } }),
  signOut: async () => ({}),
} });
const GOOD_LOGIN = { data: { session: { access_token: 't' } } };
const ENV = { GITHUB_REF: 'refs/heads/main', ACADEMY_QA_PASSWORD: 'x'.repeat(24), NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon', NEXT_PUBLIC_SUPABASE_URL: 'https://kuklfnapbkmacvwxktbh.supabase.co', PUBLIC_EVIDENCE: '/tmp/e.json' };
const quick = { resolveServing: (f) => resolveServing(f, { attempts: 1 }) };

test('every voice manifest yields the URLs the site requests, and the sample includes the ends', () => {
  assert.deepEqual(VOICE_MANIFESTS, ['phase-1', 'phase-2', 'phase-3', 'phase-4', 'phase-5', 'course-2', 'phrases']);
  for (const group of VOICE_MANIFESTS) {
    const requests = voiceRequestsFromManifest(group, JSON.parse(fs.readFileSync(`public/academy/voice/${group}.json`, 'utf8')));
    assert.ok(requests.length > 20, group);
    for (const r of requests) assert.match(r.url, /^https:\/\/kuklfnapbkmacvwxktbh\.supabase\.co\/storage\/v1\/object\/public\/academy-voice\/(en|es)\/[0-9a-f]+\.m4a$/);
    const sample = sampleVoiceRequests(requests, 8, 'seed');
    assert.equal(sample.length, 8);
    assert.equal(sample[0], requests[0]);
    assert.equal(sample.at(-1), requests.at(-1));
    assert.deepEqual(sample, sampleVoiceRequests(requests, 8, 'seed'), 'a seed reproduces its sample');
  }
  assert.equal(voiceRequestsFromManifest('phase-1', { group: 'phase-2' }), null, 'a manifest for another group is refused');
});

test('a voice file passes only as reachable audio of a real size; each failure has its own name', async () => {
  const url = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/academy-voice/en/abcdef12.m4a';
  const at = (r) => async () => r;
  assert.equal((await probeVoiceFile(url, at(res(200, { headers: { 'content-type': 'audio/mp4', 'content-length': 9000 } })))).outcome, 'ok');
  assert.equal((await probeVoiceFile(url, at(res(404)))).outcome, 'missing');
  assert.equal((await probeVoiceFile(url, at(res(400)))).outcome, 'missing');
  assert.equal((await probeVoiceFile(url, at(res(200, { headers: { 'content-type': 'text/html', 'content-length': 9000 } })))).outcome, 'wrong-type');
  assert.equal((await probeVoiceFile(url, at(res(200, { headers: { 'content-type': 'audio/mp4', 'content-length': MIN_VOICE_BYTES - 1 } })))).outcome, 'too-small');
  assert.equal((await probeVoiceFile(url, at(res(503)))).outcome, 'unknown');
  assert.equal((await probeVoiceFile(url, at(res(429)))).outcome, 'unknown');
  assert.equal((await probeVoiceFile(url, async () => { throw new TypeError('fetch failed'); })).outcome, 'unknown');
  // A CDN that refuses HEAD is asked for one byte, and the total size comes from Content-Range.
  const ranged = async (_u, init) => init.method === 'HEAD' ? res(405) : res(206, { headers: { 'content-type': 'audio/mp4', 'content-range': 'bytes 0-0/12345' } });
  const r = await probeVoiceFile(url, ranged);
  assert.equal(r.outcome, 'ok');
  assert.equal(r.bytes, 12345);
});

test('the voice check covers every manifest and separates broken from could-not-tell', async () => {
  const good = await checkLiveVoice({ fetchImpl: fakeFetch(), seed: 's' });
  assert.equal(good.status, 'passed');
  assert.equal(good.manifests.length, 7);
  assert.ok(good.manifests.every((m) => m.checked === 8 && m.ok === 8));

  let n = 0;
  const oneMissing = await checkLiveVoice({ fetchImpl: fakeFetch({ audio: () => (n++ === 3 ? res(404) : res(200, { headers: { 'content-type': 'audio/mp4', 'content-length': 40000 } })) }), seed: 's' });
  assert.equal(oneMissing.status, 'failed');
  assert.equal(oneMissing.problems.length, 1);
  assert.equal(oneMissing.problems[0].outcome, 'missing');

  const cdnDown = await checkLiveVoice({ fetchImpl: fakeFetch({ audio: () => res(502) }), seed: 's' });
  assert.equal(cdnDown.status, 'unknown', 'a CDN outage is never reported as a pass, nor as a missing file');

  const noManifest = await checkLiveVoice({ fetchImpl: fakeFetch({ manifest: (g) => (g === 'phrases' ? res(404) : null) }), seed: 's' });
  assert.equal(noManifest.status, 'failed');
  assert.deepEqual(noManifest.problems.map((p) => [p.kind, p.group, p.outcome]), [['manifest', 'phrases', 'missing']]);
});

test('sign-in errors are told apart: refused credentials versus an Auth outage', () => {
  assert.equal(classifySignInError({ status: 400, code: 'invalid_credentials', message: 'Invalid login credentials' }).outcome, 'sign-in-refused');
  assert.equal(classifySignInError({ status: 400, message: 'Invalid login credentials' }).reason, 'credentials');
  assert.equal(classifySignInError({ status: 400, code: 'email_not_confirmed' }).reason, 'unconfirmed');
  assert.equal(classifySignInError({ status: 500 }).outcome, 'auth-unknown');
  assert.equal(classifySignInError({ status: 429 }).outcome, 'auth-unknown');
  assert.equal(classifySignInError({ status: 0, name: 'AuthRetryableFetchError' }).outcome, 'auth-unknown');
  assert.equal(classifySignInError(undefined).outcome, 'auth-unknown');
});

test('each night has one named outcome, and only a full pass exits 0', async () => {
  const run = (env, runtime) => diagnoseNightly(env, { ...quick, fetchImpl: fakeFetch(), ...runtime });

  const down = await diagnoseNightly(ENV, { ...quick, fetchImpl: fakeFetch({ health: () => res(503) }) });
  assert.equal(down.outcome, 'site-down');
  assert.equal(down.exitCode, 1);
  assert.equal(down.voice, null, 'nothing else is checked when the site is down');

  const noHealthShape = await diagnoseNightly(ENV, { ...quick, fetchImpl: fakeFetch({ health: () => res(200, { json: { ok: true } }) }) });
  assert.equal(noHealthShape.outcome, 'site-down');

  // The owner's state on December 11: no secret. The voice is still checked.
  const noSecret = await run({ ...ENV, ACADEMY_QA_PASSWORD: '' }, { createClient: () => assert.fail('no sign-in without the secret') });
  assert.equal(noSecret.outcome, 'secret-missing');
  assert.equal(noSecret.voice.status, 'passed');
  assert.equal(noSecret.exitCode, 1);

  const refused = await run(ENV, { createClient: signInClient({ error: { status: 400, code: 'invalid_credentials', message: 'Invalid login credentials' }, data: {} }) });
  assert.equal(refused.outcome, 'sign-in-refused');

  const authDown = await run(ENV, { createClient: signInClient({ error: { status: 503 }, data: {} }) });
  assert.equal(authDown.outcome, 'auth-unknown');
  assert.equal(authDown.exitCode, 3, 'could not tell is its own exit code, never 0');

  const unmarked = await run(ENV, { createClient: signInClient(GOOD_LOGIN, { ...LEARNER, app_metadata: {} }) });
  assert.equal(unmarked.outcome, 'learner-unmarked');

  let walked = null;
  const defect = await run(ENV, { createClient: signInClient(GOOD_LOGIN), runNightly: async (env) => { walked = env; throw new Error('Try A Sample Hand link missing'); } });
  assert.equal(defect.outcome, 'academy-defect');
  assert.equal(walked.SERVING_SHA, SHA, 'the walk checks the revision production reports');
  assert.equal(walked.DEPLOYMENT_URL, 'https://' + HEALTH.deploymentUrl);
  assert.match(defect.walk.detail, /Sample Hand/);

  const pass = await run(ENV, { createClient: signInClient(GOOD_LOGIN), runNightly: async () => ({ status: 'passed' }) });
  assert.equal(pass.outcome, 'passed');
  assert.equal(pass.exitCode, 0);

  const voiceGone = await diagnoseNightly({ ...ENV, ACADEMY_QA_PASSWORD: '' }, { ...quick, fetchImpl: fakeFetch({ audio: () => res(404) }) });
  assert.equal(voiceGone.outcome, 'voice-broken', 'a missing recording is reported ahead of the missing secret');
  assert.equal(voiceGone.signIn.outcome, 'secret-missing', 'and the secret is still reported');
});

test('the issue says in plain words what is wrong and the exact steps to fix it', async () => {
  const noSecret = await diagnoseNightly({ ...ENV, ACADEMY_QA_PASSWORD: '' }, { ...quick, fetchImpl: fakeFetch() });
  const text = issueText(noSecret, { runUrl: 'https://github.com/x/runs/1' });
  assert.equal(text.title, 'Poker Academy Nightly Check: The Academy Test Learner Is Not Set Up');
  assert.match(text.body, /ACADEMY_QA_PASSWORD is not set/);
  assert.match(text.body, /ACADEMY_QA_SETUP=1/);
  assert.match(text.body, /node scripts\/ci\/academy-qa-learner\.mjs/);
  assert.match(text.body, /gh secret set ACADEMY_QA_PASSWORD/);
  assert.match(text.body, /Run workflow/);
  assert.match(text.body, /Recorded voice: passed \(7 manifests, 56 recordings sampled\)/);
  assert.match(text.body, /https:\/\/github\.com\/x\/runs\/1/);
  assert.doesNotMatch(text.body, /x{24}/, 'the password never reaches the issue');

  const titles = new Set();
  for (const outcome of ['site-down', 'voice-broken', 'voice-unknown', 'secret-missing', 'sign-in-refused', 'auth-unknown', 'learner-unmarked', 'academy-defect']) {
    const t = issueText({ outcome, serving: { ok: true, sha: SHA, url: 'u' }, voice: null, signIn: null, walk: null });
    titles.add(t.title);
    assert.match(t.body, /## How To Fix It\n\n\S/, outcome);
  }
  assert.equal(titles.size, 8, 'every outcome has its own title');
  assert.match(issueText({ outcome: 'sign-in-refused', signIn: { detail: 'd' } }).body, /account was never created, or the secret holds a different password/);
});
