// LAW (Dan, 2026-12-22): a new player always has a Poker Avatar that was picked
// from, or assigned from, our own library. "That can never happen" was said of
// robin9719 (player 1035929), who sat at a Club Arena table with a bare "R".
//
// Why it broke: Step 2 of social signup (#4373, 2026-12-20) offered the Google /
// Facebook sign-in picture as a "My Photo" Poker Avatar. The validator accepted
// any https URL, the API saved it as profiles.arena_avatar_url, and the profile
// guard kept every https URL it did not think unsafe. Google's picture for an
// account with no photo is a letter on a coloured disc; Facebook's URL expires.
//
// Three layers, each pinned here so none can be loosened alone:
//   1. the validator accepts library paths only;
//   2. the signup page offers library portraits only;
//   3. the database guard replaces any Poker Avatar that is not first-party art,
//      and every later migration that redefines the guard must keep that rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  SIGNUP_AVATAR_OPTIONS,
  isValidSignupAvatarUrl,
  sanitizeSignupAvatarUrl,
} from '../src/lib/signupAvatars.mjs';
import { socialProfileValues } from '../src/lib/signupProfileDetails.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const SIGN_IN_PICTURES = [
  'https://lh3.googleusercontent.com/a/ACg8ocI1cs56cMJlhATgP5KLC29QIZgkjn=s96-c',
  'https://platform-lookaside.fbsbx.com/platform/profilepic/?asid=1&height=50&width=50&ext=1&hash=x',
  'https://graph.facebook.com/1/picture',
  'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/avatars/u/oauth-facebook.jpg',
  'https://smarter.poker/avatars/free/shark.webp',
];

test('the signup validator accepts library portraits and nothing else', () => {
  for (const opt of SIGNUP_AVATAR_OPTIONS) {
    assert.equal(sanitizeSignupAvatarUrl(opt.url), opt.url);
    assert.match(opt.url, /^\/avatars\/free\/[A-Za-z0-9._-]+\.webp$/);
  }
  for (const url of SIGN_IN_PICTURES) {
    assert.equal(isValidSignupAvatarUrl(url), false, `a URL is never a signup Poker Avatar: ${url}`);
    assert.equal(sanitizeSignupAvatarUrl(url), null);
  }
});

test('the signup API refuses a sign-in picture and never writes one as the Poker Avatar', () => {
  const base = {
    birthMonth: '05', birthYear: '1985', ageConfirmed: true,
    city: 'Stilwell', outsideUs: false, state: 'OK', pokerAlias: 'Robin9719',
  };
  const today = new Date('2026-12-22T12:00:00Z');
  for (const url of SIGN_IN_PICTURES) {
    const result = socialProfileValues({ ...base, avatarUrl: url }, today);
    assert.equal(result.error, 'Please Choose A Valid Poker Avatar');
    assert.equal(result.profile, undefined);
  }
  const picked = socialProfileValues({ ...base, avatarUrl: '/avatars/free/lion.webp' }, today);
  assert.equal(picked.profile.arena_avatar_url, '/avatars/free/lion.webp');
  assert.equal(picked.metadata.arena_avatar_url, '/avatars/free/lion.webp');
  // The social profile photo (avatar_url) stays the player's own sign-in picture.
  assert.equal('avatar_url' in picked.profile, false);
  assert.equal('avatar_url' in picked.metadata, false);
});

test('the signup page offers no sign-in picture as a Poker Avatar', () => {
  const signup = read('pages/auth/signup.js');
  assert.match(signup, /data-testid="signup-avatar-picker"/);
  for (const gone of ['signup-avatar-oauth', 'oauthAvatarUrl', 'safeOauthPhoto', 'My Photo', 'meta.picture']) {
    assert.equal(signup.includes(gone), false, `signup.js must not carry ${gone}`);
  }
  // Every write of arena_avatar_url in the page comes from the picker's value.
  const writes = signup.match(/arena_avatar_url:\s*[^,}\n]+/g) || [];
  assert.ok(writes.length >= 1);
  for (const w of writes) assert.match(w, /arena_avatar_url:\s*formData\.avatarUrl/);
});

test('the profile guard keeps the first-party rule in its newest definition', () => {
  const dir = path.join(ROOT, 'supabase', 'migrations');
  const defining = fs.readdirSync(dir)
    .filter((f) => /^\d{14}_.+\.sql$/.test(f))
    .sort()
    .filter((f) => /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.fn_profiles_default_ninja_avatar\s*\(/i
      .test(fs.readFileSync(path.join(dir, f), 'utf8')));
  assert.ok(defining.length >= 1, 'the guard must be defined by a tracked migration');
  const newest = defining[defining.length - 1];
  assert.ok(newest >= '20261223050954', `newest guard definition is ${newest}`);
  const sql = fs.readFileSync(path.join(dir, newest), 'utf8');
  const body = sql.slice(sql.search(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.fn_profiles_default_ninja_avatar/i));
  // The rule itself: not a same-origin path and not https on our own hosts -> library portrait.
  assert.ok(
    body.includes("NEW.arena_avatar_url ~* '^https://(([a-z0-9-]+\\.)*smarter\\.poker|kuklfnapbkmacvwxktbh\\.supabase\\.co)(/|$)'"),
    `${newest} redefines the profile guard without the first-party Poker Avatar rule`,
  );
  assert.match(body, /OR NOT \(\s*NEW\.arena_avatar_url ~ '\^\/\[\^\/\]'/);
});

test('handle_new_user still sends anything but a library path to the guard', () => {
  const dir = path.join(ROOT, 'supabase', 'migrations');
  const defining = fs.readdirSync(dir)
    .filter((f) => /^\d{14}_.+\.sql$/.test(f))
    .sort()
    .filter((f) => /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.handle_new_user\s*\(/i
      .test(fs.readFileSync(path.join(dir, f), 'utf8')));
  assert.ok(defining.length >= 1);
  const sql = fs.readFileSync(path.join(dir, defining[defining.length - 1]), 'utf8');
  assert.match(sql, /raw_user_meta_data->>'arena_avatar_url'[^\n]*\^\/avatars\/\(free\|vip\|table\)\//);
  assert.equal(/raw_user_meta_data->>'picture'[\s\S]{0,400}arena_avatar_url\s*=/.test(sql), false);
});
