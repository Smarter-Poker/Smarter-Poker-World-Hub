// The round three refusals have words, and a paused growth switch names itself.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { TRUST_CODES, trustErrorMessage } from '../src/lib/home-games/trustMessages.mjs';
import { FEATURE_SWITCHES, pausedMessage } from '../src/lib/home-games/featureSwitches.mjs';

test('every round three code has a message', () => {
  // Read from the installed migration, never retyped: the first version listed
  // NOT_A_COHOST, which no function raises (it raises TARGET_NOT_COHOST).
  const sql = readFileSync(new URL('../supabase/migrations/20261218041100_home_game_round3.sql', import.meta.url), 'utf8');
  const raised = [...new Set([...sql.matchAll(/RAISE EXCEPTION '{1,2}([A-Z][A-Z_]+)'{1,2}/g)].map((m) => m[1]))];
  assert.ok(raised.length >= 12, 'the scan found the codes');
  // Answered by the screen's own fallback sentence: sign-in, and things that are gone or staff only.
  const own = ['AUTH_REQUIRED', 'NOT_ALLOWED', 'GROUP_UNAVAILABLE', 'GAME_UNAVAILABLE', 'ALERT_UNAVAILABLE', 'FLAG_UNAVAILABLE', 'INVALID_SOURCE', 'INVALID_REQUEST', 'INVALID_SWITCH', 'REASON_REQUIRED', 'UNKNOWN_SWITCH', 'PRIVATE_GROUP'];
  for (const code of raised.filter((c) => !own.includes(c))) {
    assert.ok(TRUST_CODES.includes(code), code + ' has no wording');
    assert.ok(trustErrorMessage({ code: 'P0001', message: code }), code);
  }
});

test('the growth brake has two switches and the screens name them', () => {
  assert.equal(FEATURE_SWITCHES.new_groups, 'New Groups');
  assert.equal(FEATURE_SWITCHES.joins, 'Join Requests');
  assert.equal(pausedMessage('joins'), 'Join Requests Is Paused Right Now. Try Again Later.');
  assert.match(readFileSync(new URL('../pages/hub/home-games/[slug].js', import.meta.url), 'utf8'), /=== 'FEATURE_PAUSED' \? pausedMessage\('joins'\)/);
  assert.match(readFileSync(new URL('../pages/hub/commander/home-games/create.js', import.meta.url), 'utf8'), /trustCode === 'FEATURE_PAUSED'\) throw new Error\(pausedMessage\('new_groups'\)\)/);
});
