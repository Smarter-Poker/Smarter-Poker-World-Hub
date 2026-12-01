// Trivia pool quality, 2026-12-01: pins the four installed migrations so a later rewrite
// cannot quietly undo them.
//
//   1. One valid player report takes a question out of play (policy 2, threshold 1).
//   2. Difficulty follows real players' answers once a question has 30 human answers;
//      horse answers never count; the eligibility view keeps its serving rules.
//   3. 783 independently reviewed sourced questions, each with its verified review.
//   4. 1,829 same-fact duplicates and wrong or unverifiable questions retired, with a
//      postflight that every roster still builds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const DIR = new URL('../supabase/migrations/', import.meta.url);
const files = readdirSync(DIR).filter(f => f.endsWith('.sql')).sort();
const read = f => readFileSync(new URL(f, DIR), 'utf8');
const REPORT = '20261201152646_trivia_one_valid_report_pulls_a_question.sql';
const DIFFICULTY = '20261201191122_trivia_difficulty_from_player_answers.sql';
const BANK = '20261201191336_trivia_question_bank_sourced_verified_20261201.sql';
const RETIRE = '20261201191340_trivia_retire_same_fact_duplicates_and_wrong_details_20261201.sql';

test('the migration history was read and the four migrations are present', () => {
    assert.ok(files.length > 500, `expected the migration history, found ${files.length} files`);
    for (const f of [REPORT, DIFFICULTY, BANK, RETIRE]) assert.ok(files.includes(f), f);
});

test('one valid report pulls a question: policy 2 sets the threshold to 1', () => {
    const sql = read(REPORT);
    assert.match(sql, /p\.policy_version := 2;/);
    assert.match(sql, /p\.report_quarantine_threshold := 1;/);
});

test('difficulty follows human answers only, and the view keeps its serving rules', () => {
    const sql = read(DIFFICULTY);
    assert.match(sql, /IF NEW\.actor_type IS DISTINCT FROM 'human' THEN\s*RETURN NULL;/, 'horse answers never count');
    assert.match(sql, /WHEN COALESCE\(p_answers, 0\) < 30 THEN NULL/);
    assert.match(sql, />= 0\.80 THEN 'easy'/);
    assert.match(sql, />= 0\.50 THEN 'medium'/);
    for (const rule of ["'''no_full_review'''", "prompt_version = ''human/1''", "'''answer_in_question'''"]) {
        assert.ok(sql.includes(rule), `postflight must assert ${rule}`);
    }
    // A later redefinition of the eligibility view must keep reading the calibration.
    const later = files.slice(files.indexOf(DIFFICULTY) + 1)
        .filter(f => /CREATE\s+OR\s+REPLACE\s+VIEW\s+public\.trivia_question_eligibility_v1/i.test(read(f)));
    for (const f of later) assert.match(read(f), /trivia_calibrated_difficulty_v1/, `${f} drops the calibration`);
});

test('the reviewed bank is pinned and every question gets its verified review', () => {
    const sql = read(BANK);
    assert.match(sql, /c50f50a4888e6b47cd6b120919858097ab5329c0cb6f2ba97a4dfe1fa868bae8/);
    assert.match(sql, /jsonb_array_length\(v_bank\) <> 783/);
    assert.match(sql, /trivia_record_question_review_v1\([\s\S]*'human\/1'/);
    const bank = JSON.parse(readFileSync(new URL('../supabase/data/trivia-question-bank-2026-12-01/sourced.json', import.meta.url), 'utf8'));
    assert.equal(bank.length, 783);
    for (const q of bank) {
        assert.equal(q.options.length, 4, q.question);
        assert.ok(q.correct_index >= 0 && q.correct_index < 4, q.question);
        assert.match(q.source_url, /^https:\/\//, q.question);
        assert.ok(!/—/.test(q.question + q.options.join('') + (q.explanation || '')), `em dash in ${q.question}`);
    }
});

test('retirements keep every kept question and prove every roster still builds', () => {
    const sql = read(RETIRE);
    assert.match(sql, /16105f308db85b3685a24b52a37cef0db979de7a62a02ccee2fd593c1fe7d166/);
    assert.match(sql, /v_keep_gone <> 0/);
    assert.match(sql, /thin_profiles/);
    assert.match(sql, /tournament_512/);
    const list = JSON.parse(readFileSync(new URL('../supabase/data/trivia-question-bank-2026-12-01/retire.json', import.meta.url), 'utf8'));
    assert.equal(list.length, 1829);
    const ids = new Set(list.map(r => r.question_id));
    assert.equal(ids.size, list.length, 'no question listed twice');
    for (const r of list) if (r.keep) assert.ok(!ids.has(r.keep), `kept question ${r.keep} is also retired`);
});
