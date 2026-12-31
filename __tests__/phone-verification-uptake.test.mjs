/**
 * Phone verification uptake (2026-10-23, DailyDigest.phone_verification_low).
 *
 *  - A sign-up that never reached Auth (iOS "Authentication request aborted")
 *    is retried once and, if the first had landed, signed straight in.
 *  - Every new player's first screen offers the welcome package, invited or
 *    not; a sign-in returning to Club Arena is routed through the offer too.
 *  - The offer names the perks: 1 month free VIP and 500 diamonds.
 *  - Every send attempt is logged durably (no phone, no code) for the digest.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isAbortedAuthRequest, signUpWithRecovery } from '../src/lib/signupOutcome.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const aborted = { data: { user: null, session: null }, error: { name: 'AuthRetryableFetchError', message: 'Authentication request aborted' } };
const payload = { email: 'player@example.invalid', password: 'Local-Only-Test-Password', options: {} };

test('an aborted auth request is recognised; ordinary refusals are not', () => {
  assert.equal(isAbortedAuthRequest(aborted.error), true);
  assert.equal(isAbortedAuthRequest({ name: 'AbortError', message: 'x' }), true);
  assert.equal(isAbortedAuthRequest({ message: 'Load failed' }), true);
  assert.equal(isAbortedAuthRequest({ code: 'user_already_exists', message: 'User already registered' }), false);
  assert.equal(isAbortedAuthRequest({ code: 'weak_password', message: 'Password is too weak' }), false);
  assert.equal(isAbortedAuthRequest(null), false);
});

test('a sign-up that succeeds first time is sent once', async () => {
  const calls = [];
  const ok = { data: { user: { id: 'u1', identities: [{}] }, session: { access_token: 't' } }, error: null };
  const out = await signUpWithRecovery({ signUp: async (p) => { calls.push(p); return ok; } }, payload);
  assert.equal(calls.length, 1);
  assert.equal(out, ok);
});

test('an aborted sign-up is retried once on a fresh request', async () => {
  const replies = [aborted, { data: { user: { id: 'u1', identities: [{}] }, session: { access_token: 't' } }, error: null }];
  let n = 0;
  const out = await signUpWithRecovery({ signUp: async () => replies[n++] }, payload);
  assert.equal(n, 2);
  assert.equal(out.data.user.id, 'u1');
});

test('an aborted sign-up that had landed signs the player in instead of refusing them', async () => {
  const signIns = [];
  const auth = {
    signUp: (() => { let n = 0; return async () => (n++ === 0 ? aborted : { data: null, error: { code: 'user_already_exists', message: 'User already registered' } }); })(),
    signInWithPassword: async (p) => { signIns.push(p); return { data: { user: { id: 'u1' }, session: { access_token: 't' } }, error: null }; },
  };
  const out = await signUpWithRecovery(auth, payload);
  assert.deepEqual(signIns, [{ email: payload.email, password: payload.password }]);
  assert.equal(out.error, null);
  assert.equal(out.recovered, true);
  assert.equal(out.data.session.access_token, 't');
});

test('signup uses the recovering sign-up and explains a dropped connection', () => {
  const signup = read('pages/auth/signup.js');
  assert.match(signup, /await signUpWithRecovery\(supabase\.auth, \{/);
  assert.doesNotMatch(signup, /await supabase\.auth\.signUp\(/);
  assert.match(signup, /isAbortedAuthRequest\(err\)/);
});

test('the post-signup screen leads with the welcome package and its perks', () => {
  const welcome = read('src/components/auth/SignupWelcome.jsx');
  // VIP SIGNUP PROMO (Dan, 2026-12-14): phone verification pays the VIP month only.
  assert.match(welcome, /Verify Your Phone Number To Get 500 Free Diamonds\. No Card Needed\./);
  assert.doesNotMatch(welcome, /500 Diamonds/);
  assert.ok(welcome.indexOf('onClick={onVerifyPhone}') < welcome.indexOf('onClick={onContinue}'), 'Verify is the primary action, Skip the secondary');
  assert.match(welcome, /Skip For Now/);
  const console = read('src/components/gates/VerificationConsole.jsx');
  assert.match(console, /Enter The Code To Claim 500 Free Diamonds'/);
  assert.match(read('src/config/hamburgerMenus.js'), /description: 'Get 500 Free Diamonds'/);
});

test('a sign-in returning to Club Arena passes through the welcome offer first', () => {
  const login = read('pages/auth/login.js');
  assert.match(login, /navigateWithFreshAuth\(await withPhoneWelcome\(getRedirectUrl\(\), data\?\.user\), router\)/);
  assert.match(login, /phone_prompt_dismissed_at\) return destination;/);
  // The World Hub's own rule answers; __tests__/every-door-asks-one-rule.law.test.mjs runs it.
  assert.match(login, /return askFirstScreen\(club\);/);
  assert.match(login, /shouldOfferPhoneWelcome\(profile\)/);
});

test('every send attempt is logged durably without the phone or the code', () => {
  const send = read('pages/api/sms/send-otp.js');
  const helper = send.slice(send.indexOf('async function logSendAttempt'), send.indexOf('/* ── Identity'));
  assert.match(helper, /\.from\('sms_otp_send_log'\)\.insert\(\{/);
  assert.doesNotMatch(helper, /cleanPhone|otpCode|phone:/);
  // A row nobody can be matched to cannot say who never got through (2026-12-31).
  assert.match(helper, /user_id: userId,/);
  assert.doesNotMatch(send, /await logSendAttempt\(supabase, (?!authedUserId)/);
  // The sent row carries Twilio Verify's verification id (2026-12-19).
  assert.match(send, /await logSendAttempt\(supabase, authedUserId, 'sent', null, verification\?\.id\);/);
  assert.match(send, /await logSendAttempt\(supabase, authedUserId, 'failed', error\?\.code \?\? null\);/);
  assert.match(send, /await logSendAttempt\(supabase, authedUserId, 'rate_limited'\);/);
  assert.ok(send.indexOf("logSendAttempt(supabase, authedUserId, 'sent', null, verification?.id)") > send.indexOf('sendTwilioVerification('), 'sent is logged only after the provider accepted the code');
});
