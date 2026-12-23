/**
 * Phase 68B True 1-Tap Google, Passwordless Magic-Link Signup & KINGS CLUB Activation Law Test:
 * 1. SmarterQuickSignupSheet does NOT append signup_profile=1 on SEO Google OAuth unlocks.
 * 2. SmarterQuickSignupSheet passes shouldCreateUser: true on magic-link signInWithOtp so new
 *    organic visitors can create an account in 1 click without the 10-field registration wall.
 * 3. SmarterUnlockedWelcomeBanner surfaces a direct Join KINGS CLUB Free CTA alongside
 *    500 Free Diamonds and 107 GTO Games.
 * 4. firstTouch.mjs classifies club-commander, guides, daily-spot, and freerolls as SEO landings.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 68B: SmarterQuickSignupSheet delivers true 1-tap Google and passwordless magic-link signup', () => {
  const sheet = read('src/components/seo/SmarterQuickSignupSheet.jsx');
  assert.ok(!sheet.includes("cbParams.set('signup_profile', '1')"), 'SEO QuickSignupSheet must not force signup_profile=1 wall');
  assert.ok(sheet.includes('shouldCreateUser: true'), 'SEO QuickSignupSheet magic link must allow passwordless new account creation');
});

test('Phase 68B: SmarterUnlockedWelcomeBanner guides newly unlocked organic users into KINGS CLUB', () => {
  const banner = read('src/components/seo/SmarterUnlockedWelcomeBanner.jsx');
  assert.ok(banner.includes('data-testid="unlocked-banner-join-kings-club"'), 'Unlocked banner must include Join KINGS CLUB CTA');
  assert.ok(banner.includes('href="/hub/club-arena"'), 'Unlocked banner must link directly to Club Arena');
});

test('Phase 68B: firstTouch.mjs tracks club-commander, guides, daily-spot, and freerolls as SEO landings', () => {
  const ft = read('src/lib/acquisition/firstTouch.mjs');
  for (const prefix of ['club-commander', 'guides', 'daily-spot', 'freerolls']) {
    assert.ok(ft.includes(`'${prefix}'`), `firstTouch.mjs SEO_SINGLE_PREFIXES missing ${prefix}`);
  }
});
