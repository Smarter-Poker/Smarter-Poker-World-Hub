import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isSignInFailure, runConfirmedMetaOAuthCanary } from '../src/lib/meta/oauthCanary.mjs';

// The canary runs once a day. Before 2027-01-01 one bad answer was the whole verdict.
const answers = (signIn) => {
  let asked = 0;
  return async (url) => {
    if (String(url).includes('/auth/v1/authorize')) {
      const ok = signIn[asked++];
      return ok
        ? new Response(null, { status: 302, headers: { location: 'https://www.facebook.com/dialog/oauth?client_id=838993589254717&scope=email+public_profile' } })
        : new Response('no', { status: 500 });
    }
    return new Response('<html></html>', { status: 200 });
  };
};
const run = async (...signIn) => {
  const waited = [];
  const report = await runConfirmedMetaOAuthCanary({ fetchImpl: answers(signIn) }, { wait: async (ms) => waited.push(ms) });
  return { report, waited };
};

test('a sign-in that works is asked once, whatever else failed', async () => {
  const { report, waited } = await run(true);
  assert.ok(report.failures.length > 0, 'the callbacks answer 200 here, which is a failure of another kind');
  assert.equal(report.signInFailuresInARow, 0);
  assert.deepEqual(waited, []);
});

test('one bad answer is not a closed door', async () => {
  const { report, waited } = await run(false, true);
  assert.equal(report.signInFailuresInARow, 0);
  assert.ok(!report.failures.some(isSignInFailure));
  assert.deepEqual(waited, [15000]);
});

test('two in a row are, and the alert says so', async () => {
  const { report } = await run(false, false);
  assert.equal(report.signInFailuresInARow, 2);
  const route = readFileSync(new URL('../pages/api/cron/meta-oauth-canary.js', import.meta.url), 'utf8');
  assert.match(route, /runConfirmedMetaOAuthCanary\(/);
  assert.match(route, /failures_in_a_row: report\.signInFailuresInARow/);
});

test('the callbacks and the tags on the home page are not signing in', () => {
  for (const f of ['deauthorize_callback_cannot_check_signatures', 'data_deletion_http_500', 'missing_fb_app_id_meta_tag', 'homepage_http_500', 'invite_preview_http_500'])
    assert.equal(isSignInFailure(f), false, f);
  for (const f of ['auth_authorize_no_redirect:500', 'wrong_meta_app_id:x', 'missing_expected_scopes:', 'meta_dialog_http_500', 'meta_app_not_active_error_detected'])
    assert.equal(isSignInFailure(f), true, f);
});
