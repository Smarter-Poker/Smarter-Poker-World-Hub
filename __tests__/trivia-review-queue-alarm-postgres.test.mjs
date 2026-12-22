// Alert 459468 (2026-12-19): 26 questions entered an empty review queue and were
// reported as "no review recorded in 48 h" within the hour, because the alarm
// measured the time since the last review instead of how long the queue had waited.
// This runs the real migration on a real PostgreSQL, over a stand-in for
// trivia_question_health_v1 that carries the live condition word for word.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { makeScratchDir, postgresEnv } from './helpers/postgres-scratch.mjs';

const dir = new URL('../supabase/migrations/', import.meta.url);
const FIX = '20261222231548_trivia_review_queue_alarm_waits_for_the_queue.sql';
const migration = readFileSync(new URL(FIX, dir), 'utf8');
const PIN = 'c7410aac2cd4026f562dd5b0f10ce330';

const STAND_IN = `
CREATE TABLE public.queue(id int);
CREATE TABLE public.last_review(at timestamptz);
CREATE TABLE public.trivia_question_health_runs(ran_at timestamptz, metrics jsonb);
CREATE FUNCTION public.trivia_question_health_v1(p_record boolean) RETURNS jsonb LANGUAGE plpgsql AS $f$
DECLARE c jsonb := '[]'::jsonb; v_queue integer; v_last_review timestamptz; v_now timestamptz := now();
BEGIN
    SELECT count(*) INTO v_queue FROM public.queue;
    SELECT max(at) INTO v_last_review FROM public.last_review;
    IF v_queue > 0 AND (v_last_review IS NULL OR v_last_review < v_now - interval '48 hours') THEN
        c := c || jsonb_build_array('TriviaReviewQueueStalled');
    END IF;
    RETURN jsonb_build_object('success', true, 'conditions', c);
END $f$;`;

test('the review-queue alarm measures how long the queue has waited', (t) => {
    const bin = [process.env.PHASE6_POSTGRES_BIN, process.env.PG17_BINDIR, '/usr/lib/postgresql/17/bin',
        '/opt/homebrew/opt/postgresql@17/bin'].find((c) => c && existsSync(join(c, 'initdb')));
    if (!bin) {
        if (process.env.CI === 'true') assert.fail('PostgreSQL 17 binaries are required');
        t.skip('Requires local PostgreSQL binaries');
        return;
    }
    const scratch = makeScratchDir('trivia-queue-');
    const data = join(scratch, 'data');
    const run = (tool, args, input) => execFileSync(join(bin, tool), args,
        { encoding: 'utf8', env: postgresEnv(), input, stdio: ['pipe', 'pipe', 'pipe'] });
    const sql = (text) => run('psql', ['-h', scratch, '-U', 'postgres', '-d', 'postgres', '-X', '-q', '-A', '-t',
        '-v', 'ON_ERROR_STOP=1'], text).trim();
    let started = false;
    try {
        run('initdb', ['-D', data, '-U', 'postgres', '-A', 'trust', '--no-locale', '--encoding=UTF8']);
        execFileSync(join(bin, 'pg_ctl'), ['-D', data, '-l', join(scratch, 'log'), '-w', '-o',
            `-c listen_addresses='' -c unix_socket_directories='${scratch}'`, 'start'], { env: postgresEnv(), stdio: 'ignore' });
        started = true;
        sql(STAND_IN);

        // runs: hours ago -> review_queue. Returns whether the alarm is raised.
        const alarm = ({ queue, reviewedHoursAgo, runs }) => sql(`
            TRUNCATE public.queue, public.last_review, public.trivia_question_health_runs;
            INSERT INTO public.queue SELECT generate_series(1, ${queue});
            INSERT INTO public.last_review VALUES (now() - interval '${reviewedHoursAgo} hours');
            ${runs.map(([h, q]) => `INSERT INTO public.trivia_question_health_runs
                VALUES (now() - interval '${h} hours', '{"review_queue": ${q}}');`).join('\n')}
            SELECT public.trivia_question_health_v1(false) -> 'conditions' ? 'TriviaReviewQueueStalled';`) === 't';
        const arrived = { queue: 26, reviewedHoursAgo: 59, runs: [[50, 0], [2, 0], [1, 0]] };
        assert.equal(alarm(arrived), true, 'the old rule no longer reproduces alert 459468');

        // An unexpected live definition is refused; nothing is installed.
        assert.throws(() => sql(migration), /changed since it was read/);
        const live = sql("SELECT md5(pg_get_functiondef('public.trivia_question_health_v1(boolean)'::regprocedure));");
        assert.equal(migration.split(PIN).length, 2, 'the migration must pin the live definition once');
        sql(migration.replace(PIN, live));

        assert.equal(alarm(arrived), false, 'questions that just arrived are reported as stalled');
        assert.equal(alarm({ ...arrived, runs: [[60, 0], [47, 26], [1, 26]] }), true, 'a queue that waited 48 h is silent');
        assert.equal(alarm({ ...arrived, runs: [] }), true, 'missing health runs hide a stalled queue');
        assert.equal(alarm({ ...arrived, reviewedHoursAgo: 5, runs: [[1, 26]] }), false);
        assert.equal(alarm({ ...arrived, queue: 0 }), false);
    } finally {
        if (started) run('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop']);
        rmSync(scratch, { recursive: true, force: true });
    }
});

test('a later full redefinition keeps the waiting rule', () => {
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql') && n > FIX)) {
        const text = readFileSync(new URL(f, dir), 'utf8');
        if (!/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.trivia_question_health_v1\s*\(/i.test(text)) continue;
        assert.match(text, /trivia_question_health_runs q[\s\S]{0,200}'review_queue'\)::integer = 0/,
            `${f}: the review-queue alarm no longer waits for the queue`);
    }
});
