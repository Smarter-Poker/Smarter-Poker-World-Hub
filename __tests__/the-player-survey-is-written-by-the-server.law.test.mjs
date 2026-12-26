/**
 * The survey referral reward pays chips when a friend's survey row says it was
 * finished and rewarded. Until 2026-12-24 that row could be written straight
 * from a signed-in browser, so the evidence could be made up. Only the survey
 * API, on the service role, may write it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const DIR = 'supabase/migrations/';
const LOCK = '20261224205311_player_survey_is_written_by_the_server_only.sql';
const sql = (name) => readFileSync(DIR + name, 'utf8').replace(/--[^\n]*/g, '');

test('the lock takes both browser writes and both owner write policies', () => {
  const body = sql(LOCK);
  assert.match(body, /REVOKE INSERT, UPDATE ON public\.player_profile_survey FROM authenticated/);
  assert.match(body, /DROP POLICY IF EXISTS player_profile_survey_owner_insert/);
  assert.match(body, /DROP POLICY IF EXISTS player_profile_survey_owner_update/);
});

test('no later migration hands a browser the survey row again', () => {
  for (const name of readdirSync(DIR).filter((n) => n > LOCK && n.endsWith('.sql'))) {
    for (const statement of sql(name).split(';')) {
      if (!/\bplayer_profile_survey\b/.test(statement)) continue;
      assert.doesNotMatch(statement, /GRANT\s+(ALL|[^;]*(INSERT|UPDATE))[^;]*\bTO\b[^;]*\b(authenticated|anon|PUBLIC)\b/i, name);
      assert.doesNotMatch(statement, /CREATE POLICY[^;]*FOR (ALL|INSERT|UPDATE)/i, name);
    }
  }
});

test('every survey route writes with the service role', () => {
  for (const name of readdirSync('pages/api/player-survey')) {
    assert.match(readFileSync(`pages/api/player-survey/${name}`, 'utf8'), /requireServiceRoleKey\(/, name);
  }
});
