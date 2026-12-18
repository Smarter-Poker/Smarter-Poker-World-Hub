// The round three refusals have words, and a paused growth switch names itself.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { TRUST_CODES, trustErrorMessage } from '../src/lib/home-games/trustMessages.mjs';
import { FEATURE_SWITCHES, pausedMessage } from '../src/lib/home-games/featureSwitches.mjs';

test('every round three code has a message', () => {
  for (const code of ['HOST_VERIFICATION_REQUIRED', 'AGE_REVIEW_PENDING', 'FEATURE_PAUSED', 'NOT_A_COHOST', 'RATING_CLOSED']) {
    assert.ok(TRUST_CODES.includes(code), code);
    assert.ok(trustErrorMessage({ message: code }), code);
  }
  assert.match(trustErrorMessage({ code: 'P0001', message: 'AGE_REVIEW_PENDING' }), /Confirm Your Age/);
});

test('the growth brake has two switches and the screens name them', () => {
  assert.equal(FEATURE_SWITCHES.new_groups, 'New Groups');
  assert.equal(FEATURE_SWITCHES.joins, 'Join Requests');
  assert.equal(pausedMessage('joins'), 'Join Requests Is Paused Right Now. Try Again Later.');
  assert.match(readFileSync(new URL('../pages/hub/home-games/[slug].js', import.meta.url), 'utf8'), /=== 'FEATURE_PAUSED' \? pausedMessage\('joins'\)/);
  assert.match(readFileSync(new URL('../pages/hub/commander/home-games/create.js', import.meta.url), 'utf8'), /trustCode === 'FEATURE_PAUSED'\) throw new Error\(pausedMessage\('new_groups'\)\)/);
});
