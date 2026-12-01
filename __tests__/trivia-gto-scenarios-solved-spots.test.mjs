// 2026-12-01: the 'gto_scenarios' trivia category is filled only with questions
// whose answer key is a pure cell of a solved push/fold chart
// (public.memory_charts_gold), source 'chart-solved-spot-v1'. Owner rule: a
// poker action decision may only be graded against solver or computed-chart
// data. This pins the method of the installed migration and the independent
// checker (scripts/trivia/verify-gto-scenarios-solved-spots.mjs) so neither
// can drift into hand-typed or mixed-frequency answers.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { checkQuestion, handKey, parseSpot } from '../scripts/trivia/verify-gto-scenarios-solved-spots.mjs';

const MIGRATION = 'supabase/migrations/20261201154929_trivia_gto_scenarios_solved_spot_questions.sql';
const sql = fs.readFileSync(MIGRATION, 'utf8');
const generation = /-- BEGIN GENERATION\n([\s\S]*?)-- END GENERATION/.exec(sql)?.[1] ?? '';

test('the migration is recorded as installed with its exact bytes', () => {
  const history = JSON.parse(fs.readFileSync('supabase/history/installed-after-baseline.json', 'utf8'));
  const entry = history.files.find((f) => f.path === MIGRATION);
  assert.ok(entry, 'installed-after-baseline entry exists');
  assert.equal(entry.installedVersion, '20261201154929');
  assert.equal(entry.installedName, 'trivia_gto_scenarios_solved_spot_questions');
});

test('answers come from the chart: pure frequencies only, no hand-typed key, no randomness', () => {
  assert.ok(generation.length > 2000, 'GENERATION block found');
  assert.match(generation, /FROM public\.memory_charts_gold c/);
  assert.match(generation, /jsonb_each\(ch\.m\) h/);
  assert.match(generation, /WHERE cell\.f IN \(0, 1\) AND cell\.f \+ cell\.fo = 1/, 'pure frequency 1 or 0, fold its complement');
  assert.match(generation, /CASE WHEN q\.f = 1 THEN 0 ELSE 1 END correct_index/, 'answer index derived from the cell');
  assert.match(generation, /jsonb_build_array\(CASE q\.act WHEN 'call' THEN 'Call' ELSE 'Jam all-in' END, 'Fold'\) options/);
  assert.doesNotMatch(generation, /random\(/i);
  assert.match(generation, /c\.stack_depth BETWEEN 2 AND 12/);
  assert.match(generation, /NOT \(c\.hero_position = 'BB' AND c\.stack_depth < 3\)/, 'a big blind already all-in is never asked');
  // The 2026-07-19 no-ante 'Cash' / 'Tournament' rows are never a source.
  assert.match(generation, /c\.game_type = 'Tournament_bba'/);
  assert.match(generation, /c\.game_type IN \('Tournament_9max_bba', 'Tournament_6max_bba', 'Tournament_3max_bba'\)/);
  assert.doesNotMatch(generation, /'Cash'|game_type = 'Tournament'[^_]/);
});

test('no spot another question already asks, and none twice', () => {
  assert.match(generation, /taken AS \([\s\S]*?WHERE q\.source IS DISTINCT FROM 'chart-solved-spot-v1'/);
  assert.match(generation, /NOT EXISTS \(SELECT 1 FROM taken WHERE taken\.eqkey = cell\.eqkey\)/);
  assert.match(generation, /PARTITION BY pick\.eqkey/);
  assert.match(generation, /WHERE pick\.rn2 <= 3/, 'at most three hands per chart');
  assert.match(sql, /RAISE EXCEPTION 'aborted: a spot is asked twice'/);
  assert.match(sql, /RAISE EXCEPTION 'aborted: a spot another question asks was selected'/);
});

test('category, source and the verified review are recorded through the RPC after a chart re-read', () => {
  assert.match(sql, /c_src CONSTANT text := 'chart-solved-spot-v1'/);
  assert.match(sql, /SELECT t\.id, 'gto_scenarios', t\.difficulty/);
  assert.match(sql, /source = c_src AND category <> 'gto_scenarios'/);
  assert.match(sql, /public\.trivia_record_question_review_v1\(NULL, r\.id, r\.rev, c_actor, 'system', NULL, NULL,\s*'human\/1'/);
  assert.match(sql, /'method', 'chart re-read'/);
  assert.match(sql, /IF v_bad <> 0 OR v_ok <> v_n THEN/);
  assert.match(sql, /p\.min_timer_seconds <= 20/);
  assert.match(sql, /trivia_question_health_v1\(false\) -> 'metrics' -> 'empty_profile_categories'/);
  assert.doesNotMatch(sql, /audit_verified\s*=\s*true/i, 'never set verified by hand');
});

test('the bank has a floor and a difficulty mix', () => {
  const floor = /IF v_n NOT BETWEEN (\d+) AND (\d+)/.exec(sql);
  assert.ok(floor, 'size check present');
  assert.ok(Number(floor[1]) >= 700, `floor ${floor[1]} >= 700`);
  assert.match(sql, /v_easy \* 100 NOT BETWEEN v_n \* 15 AND v_n \* 25/);
  assert.match(sql, /v_med \* 100 NOT BETWEEN v_n \* 42 AND v_n \* 58/);
  assert.match(sql, /v_hard \* 100 NOT BETWEEN v_n \* 24 AND v_n \* 36/);
});

test('the independent checker reads the question text, not the generator metadata', () => {
  assert.equal(handKey('pocket 77'), '77');
  assert.equal(handKey('KA offsuit'), 'AKo');
  assert.equal(handKey('T9 suited'), 'T9s');
  assert.equal(handKey('AA suited'), null);

  const open = 'Tournament chip-EV spot: nine-handed, 1 BB big-blind ante, every player started the hand with 6 BB. You are first in from the hijack (4 players behind) with K9 suited. Jam all-in or fold?';
  assert.deepEqual(parseSpot(open), { tbl: 9, hero: 'HJ', va: 'fold_to_hero', depth: 6, hand: 'K9s', options: ['Jam all-in', 'Fold'] });
  assert.match(parseSpot(open.replace('(4 players', '(5 players')).error, /players behind/);

  const call = 'Tournament chip-EV spot: nine-handed, 1 BB big-blind ante, every player started the hand with 10 BB. The player in middle position +1 moves all-in first in; nobody has called and the small blind folds. You hold KJ offsuit in the big blind. Call or fold?';
  assert.equal(parseSpot(call).va, 'mpp1_push');
  assert.equal(parseSpot(call).hero, 'BB');

  const charts = new Map([
    ['Tournament_9max_bba|HJ|fold_to_hero|6', { K9s: { push: 1, fold: 0 }, K8s: { push: 0.89, fold: 0.11 } }],
    ['Tournament_9max_bba|BB|mpp1_push|10', { KJo: { call: 0, fold: 1 } }],
  ]);
  const q = (question, correct, options = ['Jam all-in', 'Fold']) => ({ question, options, correct_index: correct });
  assert.equal(checkQuestion(q(open, 0), charts).ok, true);
  assert.match(checkQuestion(q(open, 1), charts), /chart says "Jam all-in"/, 'a flipped key is caught');
  assert.match(checkQuestion(q(open.replace('K9 suited', 'K8 suited'), 0), charts), /not pure/, 'a mixed cell is never accepted');
  assert.match(checkQuestion(q(open.replace('K9 suited', 'K7 suited'), 1), charts), /not an explicit entry/);
  assert.equal(checkQuestion(q(call, 1, ['Call', 'Fold']), charts).ok, true);
  assert.match(checkQuestion(q(call, 0, ['Call', 'Fold']), charts), /chart says "Fold"/);
  assert.match(checkQuestion(q(call, 1, ['Jam all-in', 'Fold']), charts), /options/);
});
