/**
 * Mobile signup friction (2026-12-03).
 * Source checks for autofill, the birth year floor, the missing-fields hint,
 * and the Permissions-Policy header, plus the pure paid-traffic next helper.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultSignupNext } from '../src/lib/signupExperience.mjs';

import { signupBirthMonthError, isNewSocialSignup, socialProfileValues } from '../src/lib/signupProfileDetails.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const FIELDS = [
  ['given-name', 'first-name'],
  ['family-name', 'last-name'],
  ['email', 'email'],
  ['new-password', 'password'],
  ['bday-month', 'birth-month'],
  ['bday-year', 'birth-year'],
  ['address-level2', 'city'],
  ['address-level1', 'state'],
  ['country-name', 'country'],
  ['username', 'alias'],
];

test('every signup field has its autocomplete token and every label has htmlFor', () => {
  const src = read('pages/auth/signup.js');
  const fields = src.slice(src.indexOf('const renderSignupFields'), src.indexOf('// RENDER'));
  for (const [token, id] of FIELDS) {
    assert.match(fields, new RegExp(`autoComplete="${token}"`), `${id} is missing autocomplete ${token}`);
    assert.match(fields, new RegExp(`htmlFor=\\{fid\\('${id}'\\)\\}`), `${id} label is not linked`);
  }
  assert.doesNotMatch(fields, /bday-day|birthDay/, 'birth precision stops at month');
  assert.match(fields, /inputMode="email"/);
  assert.match(fields, /autoCapitalize="none"/);
  assert.match(fields, /autoCorrect="off"/);
  assert.match(fields, /spellCheck=\{false\}/);
  assert.doesNotMatch(fields, /<label(?![^>]*htmlFor)[^>]*>/, 'a label in the shared fields is missing htmlFor');
});

test('the birth year list starts at currentYear - 18', () => {
  const src = read('pages/auth/signup.js');
  assert.match(src, /const years = Array\.from\(\{ length: 100 \}, \(_, i\) => String\(currentYear - 18 - i\)\);/);
});

test('defaultSignupNext sends paid traffic to training and keeps invite, redirect and the referral lobby', () => {
  assert.equal(defaultSignupNext({ firstTouch: { utm_medium: 'paid' } }), '/hub/training');
  assert.equal(defaultSignupNext({ firstTouch: { acquisition_utm_medium: 'paid' } }), '/hub/training');
  assert.equal(
    defaultSignupNext({ firstTouch: { utm_medium: 'paid' }, invitePath: '/hub/club-arena/invite/shark' }),
    '/hub/club-arena/invite/shark',
  );
  assert.equal(
    defaultSignupNext({ firstTouch: { utm_medium: 'paid' }, redirect: '/hub/series/1' }),
    '/hub/series/1',
  );
  // 2026-12-10: a referral flow keeps the club lobby; every other brand-new
  // player starts the Poker Academy (academy-signup-landing.test.mjs).
  assert.equal(defaultSignupNext({ firstTouch: { utm_medium: 'social' }, referral: true }), '/hub/club-arena/');
  assert.equal(defaultSignupNext({ referral: true }), '/hub/club-arena/');
  assert.equal(defaultSignupNext({ firstTouch: { utm_medium: 'social' } }), '/hub/training/academy?welcome=signup');
  assert.equal(defaultSignupNext({}), '/hub/training/academy?welcome=signup');
});

test('a disabled create account button explains the fields still needed', () => {
  const src = read('pages/auth/signup.js');
  assert.match(src, /Still Needed:/);
  assert.match(src, /18\+ Confirmation/);
  assert.match(src, /aria-invalid=/);
  assert.match(src, /aria-describedby=/);
});

test('Permissions-Policy drops the four unrecognised features', () => {
  const removed = ['bluetooth', 'ambient-light-sensor', 'browsing-topics', 'interest-cohort'];
  for (const file of ['next.config.js', 'vercel.json']) {
    const src = read(file);
    for (const feature of removed) {
      assert.ok(!src.includes(`${feature}=`), `${file} still sends ${feature}`);
    }
    assert.match(src, /Permissions-Policy/);
  }
});


test('birth month rejects underage and malformed values and requires a declaration in the cutoff month', () => {
  const now = new Date(2026, 5, 17);
  assert.equal(signupBirthMonthError('06', '2008', true, now), '');
  assert.ok(signupBirthMonthError('06', '2008', false, now));
  assert.ok(signupBirthMonthError('07', '2008', true, now));
  assert.ok(signupBirthMonthError('01', '2009', true, now));
  assert.equal(signupBirthMonthError('05', '2008', true, now), '');
  assert.equal(signupBirthMonthError('12', '2007', true, now), '');
  for (const [month, year] of [['', '2000'], ['13', '2000'], ['00', '1990'], ['03', '2e03']]) {
    assert.ok(signupBirthMonthError(month, year, true, now));
  }
});
