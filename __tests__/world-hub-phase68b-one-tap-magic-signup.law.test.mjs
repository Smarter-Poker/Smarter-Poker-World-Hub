/**
 * Phase 68B KINGS CLUB Activation & SEO Landing Attribution Law Test:
 * 1. SmarterQuickSignupSheet preserves Step-2 identity/age compliance (signup_profile=1 on OAuth
 *    and shouldCreateUser: false on returning-player Magic Link).
 * 2. SmarterUnlockedWelcomeBanner surfaces a direct <a href="/hub/club-arena"> Join KINGS CLUB Free
 *    CTA alongside 500 Free Diamonds and 107 GTO Games.
 * 3. firstTouch.mjs (and its public/start/lib/firstTouch.mjs mirror) classifies club-commander,
 *    guides, and daily-spot as SEO landings.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 68B: SmarterQuickSignupSheet preserves Step-2 OAuth and returning-player Magic Link security laws', () => {
  const sheet = read('src/components/seo/SmarterQuickSignupSheet.jsx');
  assert.ok(sheet.includes("cbParams.set('signup_profile', '1')"), 'SEO QuickSignupSheet OAuth must keep signup_profile=1');
  assert.ok(sheet.includes('shouldCreateUser: false'), 'SEO QuickSignupSheet Magic Link must enforce shouldCreateUser: false');
});

test('Phase 68B: SmarterUnlockedWelcomeBanner guides newly unlocked organic users into KINGS CLUB via full-page rewrite anchor', () => {
  const banner = read('src/components/seo/SmarterUnlockedWelcomeBanner.jsx');
  assert.ok(banner.includes('data-testid="unlocked-banner-join-kings-club"'), 'Unlocked banner must include Join KINGS CLUB CTA');
  assert.ok(banner.includes('href="/hub/club-arena"'), 'Unlocked banner must link directly to Club Arena');
  assert.match(banner, /<a[\s\S]{0,200}href="\/hub\/club-arena"/, 'Unlocked banner must use <a href> for /hub/club-arena rewrite');
});

test('Phase 68B: firstTouch.mjs and public mirror track club-commander, guides, and daily-spot as SEO landings', () => {
  const ft = read('src/lib/acquisition/firstTouch.mjs');
  const pubFt = read('public/start/lib/firstTouch.mjs');
  assert.equal(pubFt, ft, 'public/start/lib/firstTouch.mjs must stay byte-identical to src/lib/acquisition/firstTouch.mjs');
  for (const prefix of ['club-commander', 'guides', 'daily-spot']) {
    assert.ok(ft.includes(`'${prefix}'`), `firstTouch.mjs SEO_SINGLE_PREFIXES missing ${prefix}`);
  }
});
