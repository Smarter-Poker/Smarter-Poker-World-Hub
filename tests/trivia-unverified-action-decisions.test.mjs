// Owner rule (2026-11-29): a poker action decision may only be graded against
// solver or computed-chart data. The strategy trivia bank is model- and
// hand-written, so (1) no mode copy may call its questions solver-based, and
// (2) the quarantine migration must go through the existing quarantine RPC,
// keep the two single-category solo modes startable, and abort if the bank moved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TRIVIA_MODES } from '../src/config/triviaModeRegistry.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const MIGRATION = 'supabase/migrations/20261129212432_trivia_quarantine_unverified_action_decisions.sql';

test('no trivia mode copy claims its questions are solver-based', () => {
  for (const file of [
    'src/config/triviaModeRegistry.mjs',
    'src/config/triviaLobbyPresentation.mjs',
    'src/lib/trivia/triviaEngine.ts',
    'pages/hub/trivia/gto.js',
  ]) {
    assert.doesNotMatch(read(file), /solver[- ]based/i, `${file} still says solver-based`);
  }
  const strategy = read('src/components/trivia/StrategyTrivia.jsx');
  assert.doesNotMatch(strategy, /subtitle: '[^']*Solver/);
  assert.doesNotMatch(strategy, /station: '[^']*Solver/);
  const gto = TRIVIA_MODES.find((mode) => mode.id === 'gto');
  assert.ok(gto, 'gto mode is registered');
  assert.doesNotMatch(gto.description, /solver/i);
});

test('the quarantine migration uses the existing mechanism and guards the bank', () => {
  const sql = read(MIGRATION);
  const body = sql.slice(sql.indexOf('BEGIN;'), sql.indexOf('COMMIT;'));
  assert.match(body, /c_reason\s+CONSTANT text := 'unverified_action_answer_key'/);
  assert.match(body, /c_source\s+CONSTANT text := 'review'/);
  assert.match(body, /public\.trivia_quarantine_question_v1\(r\.id, c_reason, c_source, c_actor/);
  // Data only: no direct writes to the bank or the quarantine table, no persistent DDL.
  assert.doesNotMatch(body, /\b(UPDATE|DELETE FROM|INSERT INTO)\s+public\./i);
  assert.doesNotMatch(body, /\b(ALTER|DROP (TABLE|FUNCTION|VIEW|INDEX|TRIGGER|POLICY)|CREATE (OR REPLACE )?(FUNCTION|VIEW|INDEX|TABLE|TRIGGER|POLICY)|GRANT|REVOKE)\b/i);
  assert.match(body, /CREATE TEMP TABLE trivia_unverified_action_matches ON COMMIT DROP/);
  // Aborts if the bank moved, and never leaves a roster below its question_count.
  assert.match(body, /NOT BETWEEN 1100 AND 1180/);
  assert.match(body, /z\.n < z\.question_count/);
  // 21 questions stay servable so solo.cash and solo.mtt can still build a 20-question roster.
  const keepStart = body.indexOf('v_keep CONSTANT uuid[]');
  const keep = body.slice(keepStart, body.indexOf('];', keepStart));
  const ids = keep.match(/'[0-9a-f-]{36}'::uuid/g) || [];
  assert.equal(ids.length, 21);
  assert.equal(new Set(ids).size, 21);
});

test('the migration is not recorded as installed', () => {
  assert.doesNotMatch(read('supabase/history/installed-after-baseline.json'), /20261129230000/);
});
