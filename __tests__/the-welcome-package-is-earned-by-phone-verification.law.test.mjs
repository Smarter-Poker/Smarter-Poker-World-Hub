/**
 * LAW: the welcome package is earned by verifying a phone, never at birth.
 *
 * Owner instruction (Dan, 2026-10-07): the signup form stopped collecting a
 * phone number. A new player confirms email, signs in, and is shown
 * /hub/verify-phone; verifying the handset is what pays the welcome package
 * (the 30-day VIP card and the 500 welcome diamonds). It can be skipped and
 * reached later from the hub hamburger menu.
 *
 * Why a law: the package is real money, and three separate places used to
 * pay it unconditionally the moment a profile existed (the handle_new_user
 * trigger, ensure-profile's INSERT, and ensure-profile's later-login re-ask).
 * Phone verification is the single strongest anti-multi-account control the
 * platform has, and the package has to stay behind it. A second audit on
 * 2026-10-08 also found verify-otp re-granting the VIP card on every
 * re-verification, so first-verification-only is part of the law.
 *
 * VIP SIGNUP PROMO (Dan, 2026-12-14): "if they verify there phone number they
 * will still get 1 month vip, but only vip. no diamonds, no 25 chips." The
 * phone package is now the 30-day VIP card alone; the 500 Diamonds and the
 * 25 chips belong to the paid $1 VIP signup
 * (__tests__/vip-signup-promo-is-earned-by-the-dollar-signup.law.test.mjs).
 *
 * PHONE VERIFICATION PAYS 500 DIAMONDS, NEVER VIP (Dan, 2026-12-17):
 *   "eliminate the 'verify your phone number' for one month free vip, that
 *    doesn't exist anymore, its $1 VIP Only."
 *   "no don't retire it completly, they can still get 500 diamonds for
 *    verifying there phone number... make that the promo and thing to do to
 *    get more phone number validations."
 * The phone package is now 500 promotional Diamonds once per account, minted
 * by verify-otp under op signup:<uid>, and no VIP anywhere (verify-otp and
 * ensure-profile's INSERT both). The full rule is pinned by
 * __tests__/phone-verification-pays-diamonds-not-vip.law.test.mjs.
 *
 * This test reads source only. The installed database was read back when the
 * migration was applied; this keeps the repository from drifting away from it.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { prepareSignInFirstScreen } from '../src/lib/firstStops.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

const signup = read('pages/auth/signup.js');
const ensureProfile = read('pages/api/auth/ensure-profile.js');
const verifyOtp = read('pages/api/sms/verify-otp.js');
const verifyPage = read('pages/hub/verify-phone.js');
const hubIndex = read('pages/hub/index.js');
const menus = read('src/config/hamburgerMenus.js');
const appRoot = read('pages/_app.js');
const avatarCtx = read('src/contexts/AvatarContext.jsx');

test('callback phone onboarding precedes a club invite and preserves verified and Commander destinations', async () => {
  const callback = read('pages/auth/callback.js');
  const block = callback.slice(callback.indexOf('const destination = nextPath'), callback.indexOf('try {\n                    if (typeof window', callback.indexOf('const destination = nextPath')));
  assert.ok(block.includes('const dest ='), 'callback must select onboarding after its destination');
  const club = '/hub/club-arena/invite/shark-club?ref=1&i=ZG9YGMZ';
  for (const [needsPhone, commander, explicitNext, invite, expected] of [
    [true, false, null, club, `/hub/verify-phone?welcome=1&next=${encodeURIComponent(club)}`],
    [true, false, club, null, `/hub/verify-phone?welcome=1&next=${encodeURIComponent(club)}`],
    [true, false, null, null, '/hub/verify-phone?welcome=1'],
    [false, false, null, club, club],
    [false, false, null, null, '/hub'],
    [true, true, null, club, '/commander/dashboard'],
  ]) {
    const result = vm.runInNewContext(`${block}\ndest`, {
      askFirstScreen: await prepareSignInFirstScreen({ user: null }),
      nextPath: explicitNext, inviteDest: invite, newPlayerNeedsPhone: needsPhone,
      isCommanderOrigin: commander, encodeURIComponent,
      safeClubArenaPath: path => path?.startsWith('/hub/club-arena/') ? path : null,
    });
    assert.equal(result, expected);
  }
  const signup = read('pages/auth/signup.js');
  // 2026-12-25 (owner): a signup with a referral still opens the offer page
  // first. A signup with NO referral code goes to /hub/welcome (the tutorial,
  // then the Welcome Aboard card, whose Claim 500 Free Diamonds is the phone
  // offer). Neither lane enters the lobby with no offer made.
  assert.equal((signup.match(/: firstScreenAfterSignup\(next, clubNext, (?:authData|data)\?\.user\?\.user_metadata\)\);/g) || []).length, 2,
    'both auto-confirmed signup and email-code confirmation make the phone offer, invited or not');
  assert.match(signup, /newPlayerFirstScreen\(\{[\s\S]{0,260}\}\) \|\| `\/hub\/verify-phone\?welcome=1&next=\$\{encodeURIComponent\(next \|\| CLUB_LOBBY_PATH\)\}`/);
  assert.doesNotMatch(signup, /if \(next\) window\.location\.replace\(`\/hub\/verify-phone/, 'an uninvited signup must not skip the offer');
  assert.match(signup, /If You Do Not See The Code In Your Inbox, Check Your Spam Or Junk Folder\./);
});

test('the signup form collects no phone number and sends none in metadata', () => {
  assert.doesNotMatch(signup, /\/api\/sms\/(send|verify)-otp/, 'signup must not verify a phone');
  assert.doesNotMatch(signup, /type="tel"/, 'signup must have no phone input');
  assert.match(signup, /phone: null,\s*\n\s*phone_verified: false,/, 'signup metadata sends phone: null, phone_verified: false');
  assert.match(signup, /\/hub\/verify-phone\?welcome=1/, 'the post-signup screen hands off to the welcome screen');
});

test('the latest handle_new_user migration grants no VIP card and mints nothing at birth', () => {
  const dir = join(root, 'supabase/migrations');
  const files = readdirSync(dir).filter((f) => /^\d{14}_.*\.sql$/.test(f)).sort();
  const latest = [...files].reverse().find((f) => readFileSync(join(dir, f), 'utf8').includes('FUNCTION public.handle_new_user()'));
  assert.ok(latest, 'a migration defining handle_new_user exists');
  assert.ok(latest >= '20261007220628_', `the newest handle_new_user source is ${latest}; it must be the phone-verification one or later`);
  const body = readFileSync(join(dir, latest), 'utf8');
  const fn = body.slice(body.indexOf('FUNCTION public.handle_new_user()'), body.indexOf('$function$;', body.indexOf('FUNCTION public.handle_new_user()')));
  assert.doesNotMatch(fn, /fn_ca_mint/, 'handle_new_user must not mint at birth');
  assert.match(fn, /false, NULL, NULL,/, 'the profile is born with is_vip=false, vip_tier=NULL, vip_expires_at=NULL');
  assert.doesNotMatch(fn, /is_vip\s*=\s*CASE/, 'ON CONFLICT must not re-grant VIP');
});

test('ensure-profile grants no VIP card at birth (2026-12-17), and mints nothing', () => {
  assert.match(ensureProfile, /is_vip: false,\s*\n\s*vip_tier: null,\s*\n\s*vip_expires_at: null,/, 'no VIP on INSERT, phone or not');
  assert.doesNotMatch(ensureProfile, /grantWelcomeDiamonds|rpc\(\s*'fn_ca_mint'/, 'no welcome diamonds are minted at profile creation or later login');
  assert.match(ensureProfile, /diamonds: 0,/, 'the response reports no welcome diamonds');
  assert.match(ensureProfile, /\.select\('[^']*phone_verified[^']*'\)/, 'the EXISTS read selects phone_verified (it did not, once)');
  assert.match(ensureProfile, /withheldReason: 'phone_not_verified', claimAt: '\/hub\/verify-phone'/, 'the EXISTS response says the package is waiting on a phone');
  assert.match(ensureProfile, /const socialProfileCompleted = hadExplicitAlias;/, 'the social gate no longer requires a phone');
});

test('verify-otp is signed-in only, pays the 500 Diamonds once, never VIP, and honours the throwaway-inbox rule', () => {
  assert.match(verifyOtp, /if \(!authedUserId\) \{\s*\n\s*return res\.status\(401\)/, 'no session is a hard 401');
  assert.match(verifyOtp, /const firstVerification = profile\.phone_verified !== true;/, 'first verification is detected');
  assert.match(verifyOtp, /if \(!isDisposable && firstVerification\) \{/, 'the Diamonds are first-verification only and never for a disposable domain');
  assert.match(verifyOtp, /p_op_id: `signup:\$\{authedUserId\}`/, 'the Diamonds are minted under the lifetime-once welcome op');
  assert.doesNotMatch(verifyOtp, /updateFields\.(is_vip|vip_expires_at|vip_tier)/, 'phone verification grants no VIP');
  assert.doesNotMatch(verifyOtp, /rpc\(\s*['"]award_diamonds_v2['"]/, 'no catalog award on top of the 500');
  assert.match(verifyOtp, /return res\.status\(503\)\.json\(\{\s*\n\s*success: false,/, 'a failed profile write fails closed');
  assert.match(verifyOtp, /packageStatus,/, 'the response reports what happened to the package');
  assert.match(verifyOtp, /\.select\('id'\);/, 'the profile write must return its row; zero rows is not "verified"');
  const lib = read('src/lib/welcomePackage.js');
  assert.match(lib, /MINT_REGISTER_STARTED = '2026-09-03T01:53:41Z'/, 'accounts older than the register were paid at birth with no record');
  assert.match(lib, /created < Date\.parse\(MINT_REGISTER_STARTED\)/, 'from the register start on, the register decides (refused birth grants are still owed)');
  assert.match(lib, /`seed:\$\{userId\}`/, 'seed: register rows count as paid');
  assert.match(lib, /transaction_type\.eq\.signup_bonus/, 'signup_bonus rows count as paid');
});

test('the welcome screen exists, is a hub page with the global header, and is reachable from the menu', () => {
  assert.match(verifyPage, /useRequireAuth\(/, 'the page uses the repo auth guard');
  assert.match(verifyPage, /authedFetch\('\/api\/sms\/verify-otp'/, 'the page verifies through authedFetch (bearer token)');
  assert.match(verifyPage, /\.select\('phone_verified, is_vip, vip_tier'\)/, 'onboarding reads verified and VIP status without the private phone column');
  assert.doesNotMatch(verifyPage, /select\('[^']*\bphone\b[^_']/, 'the page must not select profiles.phone');
  assert.match(appRoot, /'\/hub\/verify-phone',/, '/hub/verify-phone inherits the approved global header');
  assert.match(menus, /createMenuItem\.navigation\(\s*\n\s*'Verify Phone Number',\s*\n\s*'\/hub\/verify-phone\?choice=phone'/, 'unverified players get the menu item, on the phone-only path');
  assert.match(hubIndex, /const firstScreen = await hubFirstScreen\(\{[\s\S]{0,1100}if \(firstScreen\) \{\s*sentToFirstScreen\.current = true;\s*Promise\.resolve\(router\.replace\(firstScreen\)\)/, 'the hub sends a young unverified player to the welcome for their lane');
  assert.match(hubIndex, /phone_prompt_dismissed_at/, 'the hub honours a dismissed prompt');
  // Superseded 2026-12-17 (Dan: "$1 VIP ONLY COVERS EVERYTHING"): the popup's art announces a free
  // 30-Day VIP Card, so it never opens at all (__tests__/vip-is-only-ever-bought.law.test.mjs).
  assert.doesNotMatch(avatarCtx, /setShowWelcomeModal\(\s*true\s*\)/, 'the "500 Diamonds + 30-Day VIP Card" popup never opens');
  assert.doesNotMatch(appRoot, /<PhoneVerifyGate/, 'the retired 90-day popup gate stays retired');
});

import { shouldOfferPhoneWelcome } from '../src/lib/phoneWelcome.js';
test('verified users and VIP card holders never receive phone onboarding', () => {
  for (const profile of [null, {}, {phone_verified:true}, {phone_verified:false,is_vip:true}, {phone_verified:false,vip_tier:'monthly'}, {phone_verified:false,vip_tier:'lifetime'}]) {
    assert.equal(shouldOfferPhoneWelcome(profile), false);
  }
  assert.equal(shouldOfferPhoneWelcome({phone_verified:false,is_vip:false,vip_tier:null}), true);
});

test('eligibility changes close the nudge and stale reads cannot restore it', () => {
  const nudge = readFileSync(new URL('../src/components/hub/WelcomePackageNudge.jsx', import.meta.url), 'utf8');
  const hub = readFileSync(new URL('../pages/hub/index.js', import.meta.url), 'utf8');
  assert.match(nudge, /if \(!open \|\| eligible !== true \|\| !userId\) return null/);
  assert.match(nudge, /\[eligible, userId\]/);
  assert.match(hub, /request !== generation/);
  assert.match(hub, /addEventListener\('profile-updated', checkPhoneWelcome\)/);
  assert.match(hub, /shouldOfferPhoneWelcome\(profile\)/);
  const social = read('src/components/gates/SocialProfileCompletionGate.jsx');
  assert.match(social, /shouldOfferPhoneWelcome\(profile\) &&/);
  assert.doesNotMatch(social, /profile\?\.phone_verified !== true &&/);
});
