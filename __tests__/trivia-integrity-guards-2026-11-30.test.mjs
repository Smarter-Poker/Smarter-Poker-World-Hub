/**
 * Regression guards for the 2026-11-30 Trivia integrity sweep.
 *
 * Each fix below was installed as a migration that rewrote a live definition. A later
 * migration that redefines the same object from an older copy would silently undo it, so
 * every guard here applies to the fixing migration AND to any later migration that
 * recreates the object.
 *
 *   1. A question is servable only after a verified FULL review of the revision being
 *      served (a model's cold-answer self-check passed 278 questions, 179 of which the
 *      2026-11-29 audit then had to pull), and never when its correct option is printed
 *      in the question.
 *   2. Daily, which shares one roster, obeys the 60-day no-repeat rule, and Daily's
 *      questions are reserved from every other mode inside the window.
 *   3. Horses are players (CLAUDE.md 10.5): session finalization records the same
 *      history, mastery, daily play and achievement events for them, and the monthly
 *      championship includes them by default and in its awards.
 *   4. The question health check sees per-difficulty supply, any repeat, the review
 *      backlog and the runway of the shared rosters.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../supabase/migrations/', import.meta.url);
const files = readdirSync(dir).filter((f) => /^\d{14}_.+\.sql$/.test(f)).sort();
const read = (f) => readFileSync(new URL(f, dir), 'utf8');

const ELIGIBILITY_FIX = '20261130040706_trivia_eligibility_requires_full_review.sql';
const PARITY_FIX = '20261130040904_trivia_daily_no_repeat_and_horse_parity.sql';
const HEALTH_FIX = '20261130041232_trivia_health_sees_supply_and_repeats.sql';

/** Migrations at or after `fix` whose text recreates `objectPattern`. */
function laterRedefinitions(fix, objectPattern) {
    const at = files.indexOf(fix);
    assert.ok(at >= 0, `${fix} is missing from supabase/migrations`);
    return files.slice(at + 1).filter((f) => objectPattern.test(read(f)));
}

test('the fixing migrations are present and installed in order', () => {
    for (const f of [ELIGIBILITY_FIX, PARITY_FIX, HEALTH_FIX]) assert.ok(files.includes(f), f);
    assert.ok(files.indexOf(ELIGIBILITY_FIX) < files.indexOf(PARITY_FIX));
    assert.ok(files.indexOf(PARITY_FIX) < files.indexOf(HEALTH_FIX));
});

test('eligibility requires a verified full review and rejects give-away questions', () => {
    const check = (sql, label) => {
        assert.match(sql, /'no_full_review'/, `${label}: no_full_review reason`);
        assert.match(sql, /prompt_version = 'human\/1'/, `${label}: full review is the human/1 rubric review`);
        assert.match(sql, /'answer_in_question'/, `${label}: answer_in_question reason`);
    };
    check(read(ELIGIBILITY_FIX), ELIGIBILITY_FIX);
    for (const f of laterRedefinitions(ELIGIBILITY_FIX, /CREATE\s+OR\s+REPLACE\s+VIEW\s+public\.trivia_question_eligibility_v1/i)) {
        check(read(f), f);
    }
});

test('a cold-answer verdict alone is never treated as a full review', () => {
    const sql = read(ELIGIBILITY_FIX);
    // The full-review set is built only from human/1 verified reviews, never cold-answer/1.
    const block = sql.slice(sql.indexOf('full_review AS ('), sql.indexOf('SELECT q.id AS question_id'));
    assert.doesNotMatch(block, /cold-answer/);
    assert.match(block, /rw\.verdict = 'verified'/);
});

test('Daily draws only questions no player has seen, and its questions are reserved', () => {
    const sql = read(PARITY_FIX);
    assert.match(sql, /v_players := ARRAY\(SELECT DISTINCT h\.user_id FROM public\.trivia_user_question_history h/);
    assert.match(sql, /rs\.scope_kind = 'daily'/);
    assert.match(sql, /AND NOT \(v_daily \? p\.question_id::text\)/);
    for (const f of laterRedefinitions(PARITY_FIX, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.trivia_p3_candidates_v1/i)) {
        const later = read(f);
        assert.equal((later.match(/AND NOT \(v_seen \? p\.question_id::text\)/g) || []).length, 2, `${f}: seen exclusion`);
        assert.equal((later.match(/AND NOT \(v_daily \? p\.question_id::text\)/g) || []).length, 2, `${f}: daily reservation`);
    }
    for (const f of laterRedefinitions(PARITY_FIX, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.trivia_start_solo_session_v3/i)) {
        assert.doesNotMatch(read(f), /v_players := '\{\}'::uuid\[\]/, `${f}: Daily passes an empty player list again`);
    }
});

test('session finalization treats horses exactly like humans', () => {
    const sql = read(PARITY_FIX);
    assert.match(sql, /v_player := s\.user_id IS NOT NULL;/);
    for (const f of laterRedefinitions(PARITY_FIX, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.trivia_p3_finalize_session(_v4)?\s*\(/i)) {
        assert.doesNotMatch(read(f), /actor_type\s*=\s*'human'/, `${f}: finalization gated on human actors again`);
    }
});

test('the monthly championship includes horses by default and in its awards', () => {
    const sql = read(PARITY_FIX);
    assert.match(sql, /p_include_horses boolean DEFAULT true/);
    assert.match(sql, /trivia_monthly_championship_standings_v1\(v_month, true, 20\)/);
    for (const f of laterRedefinitions(PARITY_FIX, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.trivia_(monthly_championship_standings|championship_finalize_month|championship_event_status)_v1/i)) {
        const later = read(f);
        assert.doesNotMatch(later, /p_include_horses boolean DEFAULT false/, `${f}: horses excluded by default again`);
        assert.doesNotMatch(later, /trivia_monthly_championship_standings_v1\(v_month, false/, `${f}: awards exclude horses again`);
    }
});

test('the health check alarms on any repeat, the review backlog and shared-roster runway', () => {
    const sql = read(HEALTH_FIX);
    assert.match(sql, /IF v_tier2 > 0 THEN/);
    assert.match(sql, /'TriviaReviewQueueBacklog'/);
    assert.match(sql, /'TriviaNightlyRunwayLow'/);
    assert.match(sql, /'TriviaDailyRunwayLow'/);
    assert.match(sql, /difficulty_mix ->> 'medium'/);
    for (const f of laterRedefinitions(HEALTH_FIX, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.trivia_question_health_v1/i)) {
        const later = read(f);
        for (const alarm of ['TriviaReviewQueueBacklog', 'TriviaNightlyRunwayLow', 'TriviaDailyRunwayLow']) {
            assert.match(later, new RegExp(alarm), `${f}: ${alarm} removed`);
        }
        assert.doesNotMatch(later, /v_tier2::numeric \/ v_items > 0\.2/, `${f}: repeats tolerated up to 20% again`);
    }
});

test('every fixing migration pins the definition it rewrites and asserts its result', () => {
    for (const f of [ELIGIBILITY_FIX, PARITY_FIX, HEALTH_FIX]) {
        const sql = read(f);
        assert.match(sql, /md5\((pg_catalog\.)?pg_get_(viewdef|functiondef)\(/, `${f}: preflight md5`);
        assert.match(sql, /\$postflight\$/, `${f}: postflight assertions`);
    }
});

test('the reminder contract reports the 3-minute lead the dispatcher uses', () => {
    const fix = '20261130041730_trivia_nightly_reminder_lead_is_three_minutes.sql';
    const sql = read(fix);
    assert.match(sql, /'reminderLeadMinutes', 3/);
    for (const f of laterRedefinitions(fix, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.trivia_nightly_reminder_(status|toggle)_v1/i)) {
        assert.doesNotMatch(read(f), /'reminderLeadMinutes', 15/, `${f}: 15-minute lead reported again`);
    }
});
