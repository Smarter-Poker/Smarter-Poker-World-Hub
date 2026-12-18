/**
 * Law: the Trivia question health check reads the eligible pool view once.
 *
 * trivia_question_health_v1 is called by pages/api/cron/trivia-pool-guard.js as the
 * service_role, whose statement_timeout is 8 s. On 2026-12-18 it ran at a mean of
 * 6,186 ms (max 7,842 ms) because it read public.trivia_eligible_question_pool_v1
 * (about 270 ms a read) eleven times: the pool pass, a second and third read through
 * trivia_tournament_capacity_v1(256) and (512), six correlated runway counts and the
 * empty-category check. Slower runs were cancelled and raised
 * TriviaQuestionHealthCheckFailed (operational_alert_events 455959, 456085, 458175).
 *
 * 20261218050859 moves every pool read into the one materialized pool pass and derives
 * the 512 capacity from the 256 one (2,518 ms measured, identical metrics). This test
 * fails if that migration is missing or weakened, and fails if any later migration
 * redefines the function with the view read more than once again.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../supabase/migrations/', import.meta.url);
const files = readdirSync(dir).filter((f) => /^\d{14}_.+\.sql$/.test(f)).sort();
const read = (f) => readFileSync(new URL(f, dir), 'utf8');
const FIX = '20261218050859_trivia_health_reads_the_eligible_pool_once.sql';
const VIEW = 'trivia_eligible_question_pool_v1';
const count = (s, needle) => s.split(needle).length - 1;

test('the fixing migration exists, pins the definition it rewrites and proves its result', () => {
    assert.ok(files.includes(FIX), `${FIX} is missing`);
    const sql = read(FIX);
    assert.match(sql, /md5\(pg_get_functiondef\('public\.trivia_question_health_v1\(boolean\)'::regprocedure\)\) <> 'd3636318728c94b69279f779a2164f49'/);
    // The definition it installs is checked for a single view read before EXECUTE.
    assert.match(sql, /still reads the eligible pool view more than once/);
    // Postflight: unchanged metrics and a 5 s budget under the 8 s service_role timeout.
    assert.match(sql, /\$postflight\$/);
    assert.match(sql, /IF v_ms >= 5000 THEN/);
    for (const metric of ['eligible_pool', 'tournament_512', 'nightly_runway_nights', 'daily_runway_days', 'empty_profile_categories']) {
        assert.match(sql, new RegExp(`'${metric}'`), `postflight does not compare ${metric}`);
    }
    assert.match(sql, /IS DISTINCT FROM public\.trivia_tournament_capacity_v1\(512\)/);
});

test('the runway and empty-category reads use the materialized pool, not the view', () => {
    const sql = read(FIX);
    const installed = sql.slice(sql.indexOf("'cap512 and seen set'"), sql.indexOf("'pool pass'"));
    assert.match(installed, /SELECT count\(\*\) FROM pool e\s+WHERE 'tournaments' = ANY/);
    assert.match(installed, /SELECT count\(\*\) FROM pool e\s+WHERE 'daily' = ANY/);
    assert.match(installed, /NOT EXISTS \(SELECT 1 FROM pool e WHERE e\.category = u\.cat\)/);
    assert.equal(count(installed, VIEW), 0, 'the new pool-pass text reads the view again');
    assert.match(installed, /INTO v_pool, v_thin, v_by_mode, v_nightly_runway, v_daily_runway, v_empty_cats;/);
});

test('a later full redefinition never reads the pool view more than once', () => {
    const later = files.filter((f) => f > FIX);
    for (const f of later) {
        const sql = read(f);
        const at = sql.search(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.trivia_question_health_v1\s*\(/i);
        if (at < 0) continue;
        const tag = /AS\s+(\$[A-Za-z_]*\$)/.exec(sql.slice(at));
        assert.ok(tag, `${f}: cannot find the function body`);
        const bodyStart = at + tag.index + tag[0].length;
        const body = sql.slice(bodyStart, sql.indexOf(tag[1], bodyStart));
        assert.ok(count(body, VIEW) <= 1, `${f}: trivia_question_health_v1 reads ${VIEW} ${count(body, VIEW)} times`);
        assert.doesNotMatch(body, /v_cap512\s*:=\s*public\.trivia_tournament_capacity_v1\(512\);/,
            `${f}: the 512 capacity scans the pool again`);
    }
});
