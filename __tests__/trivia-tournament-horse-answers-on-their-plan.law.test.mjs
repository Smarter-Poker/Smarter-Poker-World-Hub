/**
 * A horse's Nightly and Matinee answers are judged at the instants its
 * committed plan fixed, never when the worker happened to arrive (ledger 180,
 * 2026-12-17).
 *
 * The behaviour is proven on a real PostgreSQL by
 * scripts/trivia/pvp-runback-replica/tournament.sql (a lagging worker, a worker
 * that never came, and a person's seat), which CI runs. These checks keep that
 * proof wired in and keep later migrations from undoing the fix.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const migrations = readdirSync(new URL('../supabase/migrations/', import.meta.url))
    .filter((name) => /^\d{14}_.*\.sql$/.test(name)).sort();
const fix = migrations.filter((name) => name.endsWith('_trivia_tournament_horse_answers_on_their_plan.sql'));
const sql = fix.length === 1 ? read(`supabase/migrations/${fix[0]}`).replace(/--.*$/gm, '') : '';

test('exactly one migration carries the fix and it pins every body it changes', () => {
    assert.equal(fix.length, 1);
    for (const fn of ['trivia_tournament_drive_horse_seat', 'trivia_session_open_question_v3',
        'trivia_session_answer_base_v3', 'trivia_tournament_resolve_matchup']) {
        assert.match(sql, new RegExp(`'public\\.${fn}\\(`), fn);
    }
});

test('the plan times come from the round start and the committed think and response times', () => {
    assert.match(sql, /rd\.opens_at \+ make_interval\(secs => \(sum\(a\.think_ms\) OVER w \+ sum\(a\.response_ms\) OVER w - a\.response_ms\) \/ 1000\.0\)/);
    assert.match(sql, /WINDOW w AS \(PARTITION BY a\.matchup_id, a\.seat_no ORDER BY a\.position\)/);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.trivia_tournament_horse_plan_times_v1\(uuid\) FROM PUBLIC, anon, authenticated/);
});

test('the driver waits for the plan, records the planned instants and never stops at the deadline', () => {
    const driver = sql.slice(sql.indexOf('FUNCTION public.trivia_tournament_drive_horse_seat'));
    assert.match(driver, /EXIT WHEN v_now < t\.planned_open;/);
    assert.match(driver, /EXIT WHEN v_now < t\.planned_answer;/);
    assert.match(driver, /SET opened_at = t\.planned_open/);
    assert.match(driver, /SET answered_at = t\.planned_answer/);
    assert.doesNotMatch(driver.slice(0, driver.indexOf('$function$;')), /EXIT WHEN v_now >= rd\.deadline_at/);
});

test('only a horse tournament seat takes its planned instant; every other seat keeps the clock', () => {
    const branches = sql.match(/IF s\.actor_type = ''horse'' AND s\.mode = ''tournaments'' THEN/g) || [];
    assert.equal(branches.length, 2, 'one branch in opening and one in answering');
    assert.match(sql, /least\(v_now, coalesce\(\(SELECT t\.planned_open/);
    assert.match(sql, /least\(v_now, coalesce\(\(SELECT t\.planned_answer/);
});

test('resolution never drives; it waits for the budgeted drive to write every planned answer (ledger 189)', () => {
    const fix = migrations.filter((name) => name.endsWith('_trivia_tournament_resolve_never_drives.sql'));
    assert.equal(fix.length, 1);
    const later = read(`supabase/migrations/${fix[0]}`).replace(/--.*$/gm, '');
    assert.match(later, /IS DISTINCT FROM '3298ffb6ae45cc21bf476904847ad300'/);
    assert.match(later, /PERFORM public\.trivia_tournament_drive_horse_seat\(p_matchup_id, x\.seat_no, 40\);/, 'the unbudgeted loop is what is removed');
    const replacement = later.slice(later.indexOf("E'    IF EXISTS (SELECT 1 FROM public.trivia_tournament_seats hs"));
    assert.doesNotMatch(replacement.slice(0, replacement.indexOf('EXECUTE n;')), /drive_horse_seat/);
    assert.match(later, /AND a\.outcome IS NULL AND t\.planned_open < rd\.deadline_at\) THEN\\n'\s*\|\| E'        RETURN false;/);
});

test('the PostgreSQL proof runs against the installed migration in CI', () => {
    const run = read('scripts/trivia/pvp-runback-replica/run.sh');
    assert.match(run, /_trivia_tournament_horse_answers_on_their_plan\.sql/);
    assert.match(run, /-f "\$suite\/tournament\.sql"/);
    const proof = read('scripts/trivia/pvp-runback-replica/tournament.sql');
    for (const name of ['nothing late', 'the whole plan counts', 'decided on the answers', 'a late human answer is refused']) {
        assert.ok(proof.includes(name), name);
    }
});

test('a tick is bounded in time, isolates each seat and never scans the actions table (ledger 192)', () => {
    const tick = migrations.filter((name) => name.endsWith('_trivia_tournament_tick_always_commits.sql'));
    assert.equal(tick.length, 1);
    const later = read(`supabase/migrations/${tick[0]}`).replace(/--.*$/gm, '');
    assert.match(later, /FROM public\.trivia_tournament_seats st\s+JOIN public\.trivia_tournament_horse_actions a\s+ON a\.matchup_id = st\.matchup_id AND a\.seat_no = st\.seat_no/);
    assert.equal((later.match(/clock_timestamp\(\) > v_tick_began \+ interval ''(8|12) seconds''/g) || []).length, 3);
    assert.match(later, /''step'', ''prepare_horse_seat''/);
    assert.match(later, /''step'', ''drive_horse_seat''/);
    const run = read('scripts/trivia/pvp-runback-replica/run.sh');
    assert.match(run, /_trivia_tournament_tick_always_commits\.sql/);
    assert.match(run, /-f "\$suite\/tournament-tick\.sql"/);
});
