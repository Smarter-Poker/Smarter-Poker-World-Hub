/**
 * LAW: NO CHECK SIGNS IN THROUGH THE FORM, SO NO REPORT CARRIES A PASSWORD
 * (2026-12-22)
 *
 * Two failures, one cause. The World Hub live check typed the test account's
 * password into /login. The front door refuses automated browsers, so the check
 * failed on its bot score; and Playwright then wrote the page, password field
 * included, into a report that a public repository publishes.
 *
 * Every check now asks Supabase Auth for a session in Node and gives the browser
 * only that: e2e/fixtures/signedInSession.mjs.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { openHubSignedIn, passwordSession } from '../e2e/fixtures/signedInSession.mjs';

const root = new URL('../', import.meta.url);
const read = name => readFileSync(new URL(name, root), 'utf8');
const uncommented = source => source.split('\n').filter(line => !/^\s*(\*|\/\/)/.test(line)).join('\n');

/** Every browser spec, and every script a workflow runs. */
function checks() {
  const specs = readdirSync(new URL('e2e/', root), { recursive: true }).filter(name => /\.(ts|js|mjs)$/.test(name)).map(name => 'e2e/' + name);
  const scripts = new Set();
  for (const name of readdirSync(new URL('.github/workflows/', root)).filter(name => /\.ya?ml$/.test(name))) {
    for (const [script] of read('.github/workflows/' + name).matchAll(/scripts\/[\w./-]+\.(?:mjs|cjs|js|ts)/g)) if (existsSync(new URL(script, root))) scripts.add(script);
  }
  return [...specs, ...scripts];
}

test('no check types a real password into a page', () => {
  const found = checks();
  assert.ok(found.length > 100, 'the list of checks is empty or broken');
  // signup-real invents a throwaway password, 07-auth types a wrong one on purpose,
  // and 013 is a skipped record of intended wiring.
  const allowed = new Set(['e2e/signup-real.spec.ts', 'e2e/013-header-stats.spec.ts', 'e2e/fixtures/typePassword.ts']);
  const offenders = [];
  for (const name of found) {
    if (allowed.has(name)) continue;
    for (const line of uncommented(read(name)).split('\n')) {
      if (/typePassword\(|\.(fill|type|pressSequentially)\(/.test(line) && /type=\\?["']?password|_PASSWORD|[pP]assword\)|PASSWORD\)/.test(line) && !/'wrongpassword123'/.test(line)) offenders.push(name + ': ' + line.trim());
    }
  }
  assert.deepEqual(offenders, [], 'use passwordSession and openHubSignedIn from e2e/fixtures/signedInSession.mjs');
});

test('every workflow step that holds the test password can ask Supabase Auth itself', () => {
  for (const name of readdirSync(new URL('.github/workflows/', root)).filter(name => /\.ya?ml$/.test(name))) {
    for (const step of read('.github/workflows/' + name).split(/\n(?= {6}- )/)) {
      if (!/secrets\.TEST_USER_PASSWORD/.test(step)) continue;
      assert.match(step, /NEXT_PUBLIC_SUPABASE_ANON_KEY:/, `${name}: ${step.match(/name: (.*)/)?.[1]} would have no way in but the form`);
      assert.match(step, /SUPABASE_URL:/, `${name}: ${step.match(/name: (.*)/)?.[1]}`);
    }
  }
});

const account = { email: 'qa@example.invalid', password: 'made-up-secret', supabaseUrl: 'https://auth.example.invalid', anonKey: 'anon' };
const answer = (status, body) => async () => ({ ok: status < 400, status, json: async () => body });

test('a refused sign-in says why, and never repeats what was sent', async () => {
  const echo = { error_code: 'invalid_credentials', msg: account.password + account.email };
  await assert.rejects(passwordSession({ ...account, fetchImpl: answer(400, echo) }), error => {
    assert.match(error.message, /HTTP 400 invalid_credentials/);
    assert.doesNotMatch(error.message, /made-up-secret|qa@example/);
    return true;
  });
  await assert.rejects(passwordSession({ ...account, fetchImpl: async () => { throw new TypeError(account.password); } }), error => !/made-up-secret/.test(error.message));
  await assert.rejects(passwordSession({ ...account, password: '' }), /TEST_USER_PASSWORD not set/);
  await assert.rejects(passwordSession({ ...account, fetchImpl: answer(200, { access_token: 'a' }) }), /refused/, 'half a session is not a sign-in');
});

test('only the session reaches the browser, and a session the site drops is a failure', async () => {
  const session = await passwordSession({ ...account, fetchImpl: answer(200, { access_token: 'a', refresh_token: 'r', expires_in: 60, user: { id: 'u1' } }) });
  assert.ok(session.expires_at > Date.now() / 1000);
  const page = (kept, at = '/hub') => {
    const seen = [];
    return { seen, goto: async url => void seen.push(url), waitForTimeout: async () => {}, url: () => 'https://smarter.poker' + at,
      evaluate: async (_, given) => { seen.push(given); return kept; } };
  };
  const good = page('u1');
  assert.equal(await openHubSignedIn(good, session), 'u1');
  assert.doesNotMatch(JSON.stringify(good.seen), /made-up-secret/);
  assert.equal(good.seen.some(entry => typeof entry === 'string' && /login/.test(entry)), false);
  await assert.rejects(openHubSignedIn(page(null), session), /did not keep/);
  await assert.rejects(openHubSignedIn(page('u1', '/auth/login'), session), /did not keep/);
});

test('a CI run keeps no trace, which would hold the session', () => {
  assert.match(read('playwright.config.ts'), /trace: process\.env\.CI \? 'off'/);
});
