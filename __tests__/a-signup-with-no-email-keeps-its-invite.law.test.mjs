// A FACEBOOK ACCOUNT THAT SHARES NO EMAIL IS STILL A SIGNUP (CLAUDE.md 10.73).
// The callback asked for an email before it saved anything, and the emailed link
// came back to the front page: 8 players in six days finished with no invite on
// record and no Step 2 (age, location, alias, avatar).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { attachEmailError, attachEmailReturnUrl, heldSignupNext, holdSocialSignup } from '../src/lib/auth/noEmailSignup.mjs';
import { mayBeginSocialSignup, isNewSocialSignup, renewFinishedSignup } from '../src/lib/signupProfileDetails.mjs';
import { STEP_2_PATH, hubFirstScreen, owesSignupDetails, prepareSignInFirstScreen } from '../src/lib/firstStops.mjs';
import { referralDestination } from '../src/lib/signupReferralAccount.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const INVITE = '/hub/club-arena/invite/shark?ref=1&i=ABC1234';

test('what is held on the account is the lane this player is owed', () => {
    assert.equal(heldSignupNext(), '/hub/welcome');
    assert.equal(heldSignupNext({ destination: '/hub/training' }), '/hub/welcome?next=%2Fhub%2Ftraining');
    assert.equal(heldSignupNext({ destination: INVITE }), `/hub/verify-phone?welcome=1&next=${encodeURIComponent(INVITE)}`);
    assert.equal(heldSignupNext({ referral: true }), '/hub/verify-phone?welcome=1&next=%2Fhub%2Fclub-arena%2F');
    // The invite bound by the server (its cookie) still wins over a held welcome page.
    const bound = referralDestination(heldSignupNext(), { kind: 'club', code: 'ABC1234', joinPath: INVITE });
    assert.equal(new URL(bound, 'https://smarter.poker').searchParams.get('next'), INVITE);
});

test('holding a signup: one begin, a second without a refused code, and a failure is a failure', async () => {
    const run = async (statuses, referralExpected = 'ABC1234') => {
        const sent = [];
        const held = await holdSocialSignup({
            accessToken: 't', accountId: 'p1', next: '/hub/welcome', referralExpected,
            fetchImpl: async (url, options) => {
                sent.push({ url, ...JSON.parse(options.body) });
                const status = statuses.shift();
                if (!status) throw new Error('offline');
                return new Response('{}', { status });
            },
        });
        return { held, sent };
    };
    const first = await run([200]);
    assert.equal(first.held, true);
    assert.deepEqual(first.sent, [{ url: '/api/profile/signup-details', action: 'begin', accountId: 'p1', next: '/hub/welcome', referralExpected: 'ABC1234' }]);
    const refused = await run([409, 200]);
    assert.equal(refused.held, true);
    assert.deepEqual(refused.sent.map((body) => body.referralExpected), ['ABC1234', null]);
    assert.equal((await run([503])).held, false);
    assert.equal((await run([])).held, false);
    assert.equal(await holdSocialSignup({ accessToken: null, accountId: 'p1' }), false);
});

test('an account with no email may begin Step 2 however old it is; a finished one may not', () => {
    const day = new Date(Date.now() - 86_400_000).toISOString();
    const account = (extra) => ({ created_at: day, last_sign_in_at: new Date().toISOString(), app_metadata: { provider: 'facebook' }, ...extra });
    assert.equal(isNewSocialSignup(account()), false);
    assert.equal(mayBeginSocialSignup(account()), true);
    assert.equal(mayBeginSocialSignup(account({ email: 'player@example.com' })), false);
    assert.equal(mayBeginSocialSignup(account({ app_metadata: { provider: 'email' } })), false);
    const route = read('pages/api/profile/signup-details.js');
    assert.match(route, /signup_profile_details_pending !== true && !mayBeginSocialSignup\(account\)/);
    // The finished answer is given first, so this never reopens a finished signup.
    assert.ok(route.indexOf('signup_profile_details_completed === true') < route.indexOf('!mayBeginSocialSignup(account)'));
});

test('the callback holds the signup before it can send a link, and the link comes back to it', () => {
    const callback = read('pages/auth/callback.js');
    const door = callback.slice(callback.indexOf('if (!user.email) {'), callback.indexOf('// ── 6. Ensure the profile exists'));
    assert.match(door, /saved = await holdSocialSignup\(/);
    const send = callback.slice(callback.indexOf('const handleAttachRecoveryEmail'), callback.indexOf('const handleCancelNoEmailSession'));
    assert.ok(send.indexOf('if (!held.saved)') > 0 && send.indexOf('if (!held.saved)') < send.indexOf('updateUser('));
    assert.match(send, /updateUser\(\s*\{ email: clean \},\s*\{ emailRedirectTo: attachEmailReturnUrl\(window\.location\.origin\) \}/);
    assert.equal(attachEmailReturnUrl('https://smarter.poker'), 'https://smarter.poker/auth/callback?signup_profile=1');
});

test('a player never reads the provider\'s own error text', () => {
    const raw = 'For security purposes, you can only request this after 41 seconds.';
    for (const error of [{ status: 429, message: raw }, { code: 'over_email_send_rate_limit' }, { message: raw }]) {
        assert.match(attachEmailError(error), /We Just Sent You A Link/);
    }
    assert.match(attachEmailError({ code: 'email_exists', status: 422 }), /Already Has A Smarter\.Poker Account/);
    assert.match(attachEmailError({ code: 'email_address_invalid' }), /Valid Email Address/);
    assert.match(attachEmailError(new Error('Failed to fetch')), /Could Not Send The Link/);
    assert.match(attachEmailError(undefined), /Could Not Send The Link/);
});

test('a player who left Step 2 is sent back to it, never past it to an offer', async () => {
    const user = (app) => ({ id: 'p1', created_at: '2026-12-25T18:00:00Z', app_metadata: { provider: 'facebook', ...app }, user_metadata: { club_invite_code: 'ABC1234' } });
    const readSteps = async () => assert.fail('the account is not asked what it has seen');
    const owed = user({ signup_profile_details_pending: true });
    assert.equal(owesSignupDetails(owed), true);
    assert.equal(await hubFirstScreen({ user: owed, readSteps }), STEP_2_PATH);
    assert.equal((await prepareSignInFirstScreen({ user: owed, readSteps }))(INVITE), STEP_2_PATH);
    // Finished, or never owed: the lanes are what they were.
    for (const app of [{ signup_profile_details_pending: true, signup_profile_details_completed: true }, {}]) {
        assert.equal(await hubFirstScreen({ user: user(app), readSteps: async () => [] }), '/hub/verify-phone?welcome=1');
    }
    assert.match(read('src/components/hub/WelcomePackageNudge.jsx'), /router\.push\('\/auth\/signup\?profile=social'\)/);
});

test('finishing Step 2 renews the session, so the finished step is not asked for again', async () => {
    let renewed = 0;
    await renewFinishedSignup({ refreshSession: async () => { renewed += 1; } });
    assert.equal(renewed, 1);
    await renewFinishedSignup({ refreshSession: async () => { throw new Error('offline'); } });
    await renewFinishedSignup(undefined);
    const start = Date.now();
    await renewFinishedSignup({ refreshSession: () => new Promise(() => {}) }, 30);
    assert.ok(Date.now() - start < 1000, 'a silent server never holds the player');
    assert.equal(read('pages/auth/signup.js').match(/renewFinishedSignup\(supabase\.auth\)/g)?.length, 2, 'both ways Step 2 ends');
});
