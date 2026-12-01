// Owner rule (2026-11-29): a poker action decision may only be graded against
// solver or computed-chart data. This pins the migration that builds the
// push/fold trivia questions straight from public.memory_charts_gold: short
// stacks only, pure hands only, tournament category only, inserted and
// verified through the bank's own trigger and review RPC, never by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const MIGRATION = 'supabase/migrations/20261129233234_trivia_chart_verified_pushfold_questions.sql';
const sql = read(MIGRATION);
const body = sql.slice(sql.indexOf('BEGIN;'), sql.indexOf('COMMIT;'));
// What actually runs: no comment lines.
const exec = body.split('\n').filter((l) => l.trim() && !l.trim().startsWith('--')).join('\n');

test('questions come only from the two verified chart families, at 5 to 12 BB', () => {
  assert.match(exec, /FROM public\.memory_charts_gold c/);
  assert.match(exec, /c\.stack_depth BETWEEN 5 AND 12/);
  const families = exec.match(/c\.game_type = '([^']+)'/g) || [];
  assert.deepEqual(families.sort(), ["c.game_type = 'Tournament_9max_bba'", "c.game_type = 'Tournament_bba'"]);
  assert.match(exec, /IN \('UTG','UTG\+1','MP','MP\+1','HJ','CO','BTN'\)/);
  assert.match(exec, /IN \(\('SB','fold_to_hero'\), \('BB','sb_push'\)\)/);
});

test('only pure, explicit chart entries are asked, chosen without randomness', () => {
  assert.match(exec, /CROSS JOIN LATERAL jsonb_each\(c\.hand_matrix\) h/);
  assert.match(exec, /\(h\.value ->> a\.act\)::numeric IN \(0, 1\)/);
  assert.match(exec, /\(h\.value ->> a\.act\)::numeric \+ \(h\.value ->> 'fold'\)::numeric = 1/);
  assert.doesNotMatch(exec, /random\s*\(/i);
  // At most one hand per (chart, answer, edge): two per (chart, answer).
  assert.match(exec, /PARTITION BY g\.chart_id, g\.f, g\.edge\s+ORDER BY md5\(g\.chart_id::text \|\| g\.hand\)/);
  assert.match(exec, /WHERE k\.rn = 1;/);
});

test('tagged, tournament category only, never the cash category', () => {
  assert.match(exec, /c_src CONSTANT text := 'chart-nash-pushfold-v2'/);
  assert.match(exec, /SELECT t\.id, 'mtt_situations', /);
  assert.doesNotMatch(exec, /cash_game_situations/);
  assert.match(exec, /source = c_src AND category <> 'mtt_situations'/);
  for (const key of ['chart_id', 'game_type', 'stack_depth', 'seat', 'hand', 'frequency']) {
    assert.match(exec, new RegExp(`'${key}', t\\.`), `engine_metadata carries ${key}`);
  }
});

test('every option is a line the chart decides, and the wording is honest', () => {
  assert.match(exec, /jsonb_build_array\(CASE k\.act WHEN 'call' THEN 'Call' ELSE 'Jam all-in' END, 'Fold'\)/);
  assert.doesNotMatch(exec, /min-?raise|limp/i);
  assert.doesNotMatch(exec, /\bGTO\b|solver says|solver mixes/);
  assert.match(exec, /Exact two-player push\/fold equilibrium \(chip EV, 1 BB big-blind ante/);
  assert.match(exec, /Computed push\/fold equilibrium \(chip EV, 1 BB big-blind ante, nine-handed/);
  assert.match(exec, /a possible third caller is ignored/);
  const templates = exec.match(/'Tournament chip-EV spot:[^']+'/g) || [];
  assert.equal(templates.length, 3);
  for (const t of templates) {
    assert.match(t, /1 BB big-blind ante/);
    assert.match(t, /started the hand with %1\$s BB/);
    assert.match(t, /%2\$s/);
  }
});

test('the bank sanctioned path is used and nothing is bypassed', () => {
  // The only direct write is the INSERT of new questions; revision, curation,
  // verification and quarantine all go through the trigger and the RPCs.
  const writes = exec.match(/\b(UPDATE|DELETE FROM|INSERT INTO)\s+public\.\w+/gi) || [];
  assert.deepEqual(writes, ['INSERT INTO public.trivia_questions']);
  assert.match(exec, /ON CONFLICT \(id\) DO NOTHING/);
  assert.match(exec, /md5\(c_src \|\| ':' \|\| k\.chart_id \|\| ':' \|\| k\.hand\)::uuid id/);
  assert.doesNotMatch(exec, /audit_verified\s*(=|,\s*quality_score)/);
  assert.match(exec, /public\.trivia_record_question_review_v1\(NULL, r\.id, r\.rev, c_actor, 'system'/);
  assert.match(exec, /public\.trivia_quarantine_question_v1\(r\.id, 'unverified_action_answer_key', 'review', c_actor/);
  assert.doesNotMatch(exec, /session_replication_role|DISABLE TRIGGER/i);
  assert.doesNotMatch(exec, /\b(ALTER|DROP (TABLE|FUNCTION|VIEW|INDEX|TRIGGER|POLICY)|CREATE (OR REPLACE )?(FUNCTION|VIEW|INDEX|TABLE|TRIGGER|POLICY)|GRANT|REVOKE)\b/i);
  assert.match(exec, /CREATE TEMP TABLE trivia_chart_pushfold_v2 ON COMMIT DROP/);
});

test('it aborts on any chart disagreement and keeps the MTT rosters filled', () => {
  assert.match(exec, /IF v_bad <> 0 OR v_ok <> v_n THEN\s+RAISE EXCEPTION/);
  assert.match(exec, /v_n NOT BETWEEN 150 AND 250/);
  assert.match(exec, /p\.min_timer_seconds <= 20/);
  assert.match(exec, /z\.n < z\.qc/);
  assert.match(exec, /IF v_short IS NOT NULL THEN\s+RAISE EXCEPTION/);
});

test('exactly the 12 kept MTT questions are quarantined, none of the 9 cash ones', () => {
  const prior = read('supabase/migrations/20261129212432_trivia_quarantine_unverified_action_decisions.sql');
  const priorKeep = prior.slice(prior.indexOf('v_keep CONSTANT uuid[]'), prior.indexOf('];', prior.indexOf('v_keep CONSTANT uuid[]')));
  const cashPart = priorKeep.slice(0, priorKeep.indexOf('-- mtt_situations'));
  const mttPart = priorKeep.slice(priorKeep.indexOf('-- mtt_situations'));
  const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
  const mine = exec.slice(exec.indexOf('v_keep CONSTANT uuid[]'), exec.indexOf("}';")).match(uuid) || [];
  assert.equal(mine.length, 12);
  assert.deepEqual([...mine].sort(), [...(mttPart.match(uuid) || [])].sort());
  for (const id of cashPart.match(uuid) || []) assert.ok(!mine.includes(id), `${id} is a kept cash question`);
});

test('small enough to paste, and not recorded as installed', () => {
  const full = sql.replace(/\/\*[\s\S]*?\*\//g, '').split('\n')
    .filter((l) => l.trim() && !l.trim().startsWith('--')).join('\n');
  assert.ok(full.length < 9000, `executable SQL is ${full.length} characters`);
  assert.doesNotMatch(read('supabase/history/installed-after-baseline.json'), /20261130001000/);
});
