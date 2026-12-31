// Every refusal the trust migration raises reaches the player as plain words.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { TRUST_CODES, trustErrorCode, trustErrorMessage, REPORT_TOPICS } from '../src/lib/home-games/trustMessages.mjs';
import { homeGameJoinOutcome } from '../src/lib/home-games/joinOutcome.mjs';

const root = resolve(import.meta.dirname, '..');
// The trust change ships as schema, functions and triggers (the live-table DDL
// guard reads each message whole); the codes and the CHECK list are read from all three.
const sql = ['20261217171640_home_game_trust_safety_schema.sql', '20261217183046_home_game_trust_safety.sql', '20261217183114_home_game_trust_safety_triggers.sql']
  .map(f => readFileSync(join(root, 'supabase/migrations', f), 'utf8')).join('\n');

test('every code the migration raises has a message', () => {
  const raised = new Set([...sql.matchAll(/RAISE EXCEPTION '([A-Z_]+)'/g)].map(m => m[1]));
  for (const code of raised) {
    if (code === 'ADMIN_REQUIRED' || code === 'AUTH_REQUIRED') continue;
    assert.ok(TRUST_CODES.includes(code), code);
    assert.ok(trustErrorMessage({ message: code }), code);
  }
});

test('the daily limit names which limit was reached', () => {
  assert.match(trustErrorMessage({ message: 'RATE_LIMITED', details: 'join' }), /Join Requests/);
  assert.match(trustErrorMessage({ message: 'RATE_LIMITED', details: 'invitation' }), /Invitation Links/);
  assert.match(trustErrorMessage({ message: 'RATE_LIMITED', details: 'announcement' }), /Announcements/);
  assert.match(trustErrorMessage({ message: 'RATE_LIMITED', details: 'report' }), /Reports/);
  assert.match(trustErrorMessage({ success: false, error: 'RATE_LIMITED', details: 'new_group', message: 'Daily limit of 3 reached.' }), /Three Home Games A Day/);
  // The create route's body for a listing limit (Commander homeGamesDbError.js).
  assert.match(trustErrorMessage({ success: false, error: 'PUBLIC_LISTING_QUOTA_EXCEEDED', details: null, message: null }), /Five Public Home Games/);
  assert.match(trustErrorMessage({ success: false, error: 'DUPLICATE_LISTING', details: null, message: null }), /Change The Name/);
  assert.equal(trustErrorMessage({ error: 'RATE_LIMITED', hint: 'Try again in 1 hour.' }), 'Try again in 1 hour.');
  assert.equal(trustErrorMessage({ message: 'something else' }), null);
  assert.equal(trustErrorCode('AGE_CONFIRMATION_REQUIRED'), 'AGE_CONFIRMATION_REQUIRED');
});

test('the listing refusal shows the wording to remove', () => {
  const detail = 'Remove "seat fee". Hosts Cannot Take A Rake, House Cut Or Any Fee For Hosting.';
  assert.equal(trustErrorMessage({ message: 'LISTING_TEXT_NOT_ALLOWED', details: detail }), detail);
});

test('a refused join shows the trust message instead of the raw code', () => {
  assert.equal(homeGameJoinOutcome({ success: false, error: 'AGE_CONFIRMATION_REQUIRED' }).message,
    trustErrorMessage('AGE_CONFIRMATION_REQUIRED'));
  // 2026-12-30: a code without its own sentence is still words, never the code.
  assert.match(homeGameJoinOutcome({ success: false, error: 'BANNED' }).message, /^That Is Not Available To You/);
});

test('report topics match the database check', () => {
  const allowed = sql.match(/topic text NOT NULL CHECK \(topic IN \(([^)]*)\)\)/)[1].match(/'([a-z]+)'/g).map(v => v.slice(1, -1));
  assert.deepEqual(REPORT_TOPICS.map(t => t.value), allowed);
});
