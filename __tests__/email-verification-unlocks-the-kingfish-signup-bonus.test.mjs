/**
 * EMAIL VERIFICATION (Dan, 2026-12-02), and since 2026-12-08 NOT A CONDITION
 * OF ANY SIGNUP REWARD: "they get the chips and diamonds and vip for
 * verifying there phone, not the email." The link only confirms the address;
 * Club Arena migration 20261208223000 removed the email gate from the
 * 25-chip door.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signEmailVerifyToken, verifyEmailVerifyToken, emailFingerprint } from '../src/lib/email/emailVerifyToken.mjs';
import { sendEmailVerification, buildEmailVerifyUrl } from '../src/lib/email/sendEmailVerification.mjs';

const U = '9a9364e2-d774-4b74-a974-b31b7f4d87ac';
const S = 'test-secret';
const NOW = 1_800_000_000_000;

test('a signed link verifies for the account and address it was issued to', () => {
    const t = signEmailVerifyToken({ userId: U, email: 'Player@Example.com', nowMs: NOW, secret: S });
    const r = verifyEmailVerifyToken(t, { nowMs: NOW + 1000, secret: S });
    assert.equal(r.valid, true);
    assert.equal(r.userId, U);
    assert.equal(r.emailHash, emailFingerprint('player@example.com'));
});

test('a forged, altered or expired link is refused', () => {
    const t = signEmailVerifyToken({ userId: U, email: 'a@b.co', nowMs: NOW, secret: S });
    assert.equal(verifyEmailVerifyToken(t, { nowMs: NOW, secret: 'other' }).reason, 'bad_signature');
    assert.equal(verifyEmailVerifyToken(`${t}x`, { nowMs: NOW, secret: S }).valid, false);
    assert.equal(verifyEmailVerifyToken(t, { nowMs: NOW + 73 * 3600 * 1000, secret: S }).reason, 'expired');
    assert.equal(verifyEmailVerifyToken('', { secret: S }).reason, 'missing');
    assert.equal(signEmailVerifyToken({ userId: 'not-a-uuid', email: 'a@b.co', secret: S }), '');
});

test('the email carries the link and is sent at most once an hour per account', async () => {
    const calls = [];
    const send = async (m) => { calls.push(m); return { ok: true, id: 'x' }; };
    const r = await sendEmailVerification({ userId: U, email: 'a@b.co', nowMs: NOW, send, secret: S });
    assert.equal(r.ok, true);
    assert.equal(calls.length, 1);
    assert.ok(calls[0].text.includes(buildEmailVerifyUrl('').split('?')[0]));
    assert.equal(calls[0].idempotencyKey, `email-verify:${U}:${Math.floor(NOW / 3600000)}`);
    assert.doesNotMatch(calls[0].subject + calls[0].text + calls[0].html, /—/);
});

test('the link route stamps the trust column and asks the bonus door, and never decides who qualifies', () => {
    const src = readFileSync(new URL('../pages/api/email/verify.js', import.meta.url), 'utf8');
    const stamp = src.indexOf('.update({ email_verified: true })');
    const door = src.indexOf("supabase.rpc('fn_ca_kingfish_signup_bonus', { p_user_id: check.userId })");
    assert.ok(stamp > -1 && door > stamp);
    assert.ok(src.includes('emailFingerprint(email) !== check.emailHash'));
    assert.ok(!src.includes('fn_promo_disburse'));
    assert.ok(!src.includes('referred_by'));
});

test('phone verification sends the email link without being able to fail the verification', () => {
    const src = readFileSync(new URL('../pages/api/sms/verify-otp.js', import.meta.url), 'utf8');
    assert.ok(src.includes('await sendEmailVerification({ userId: authedUserId, email: authedEmail })'));
    assert.ok(src.includes("profile.email_verified !== true"));
    assert.ok(src.includes('emailVerificationSent,'));
});

test('the email never tells a player the chips wait for the email (2026-12-08)', async () => {
    const calls = [];
    const send = async (m) => { calls.push(m); return { ok: true, id: 'x' }; };
    await sendEmailVerification({ userId: U, email: 'a@b.co', nowMs: NOW, send, secret: S });
    const all = calls[0].subject + calls[0].text + calls[0].html;
    assert.doesNotMatch(all, /phone number and email are both verified/i);
    assert.match(calls[0].text, /come from verifying your phone number, not this email/);
    assert.match(calls[0].html, /come from verifying your phone number, not this email/);
    assert.doesNotMatch(all, /\$\s?\d/);
});
