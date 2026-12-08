/**
 * LAW: NIGHTLY TRIVIA START BATCHES FULL-BRACKET HORSE FILL (incident a2a0351b, 2026-12-08)
 *
 * WHY THIS EXISTS:
 *   Since 2026-11-28 (after 20261127230000 enabled full 256-seat bracket fill at start_time),
 *   trivia_tournament_scheduler_tick jumped directly into trivia_tournament_start() at 02:00Z / 19:00Z,
 *   which synchronously admitted ~137 remaining Smarter Horses AND ran preflight + settlement lock +
 *   255-matchup bracket creation in one single transaction. That took 8.4-9.5s, exceeding PostgREST's
 *   8s statement_timeout every night and firing CRITICAL OpenClawOperationalAlert on 2026-12-08.
 *
 * WHAT THIS PINS:
 *   1. Migration 20261208044000_trivia_nightly_start_batches_final_horse_fill.sql stays wrapped
 *      in BEGIN..COMMIT with lock_timeout, preflight + postflight assertions, and least-privilege grants.
 *   2. trivia_tournament_population_finalize honors app.trivia_tournament_finalize_batch_limit,
 *      bounds both trivia_tournament_population_join_due and its replacement loop, and returns
 *      outcome = 'running' (never prematurely 'held' or 'short') when the per-tick cap is hit.
 *   3. trivia_tournament_scheduler_tick runs bounded batches (<= 40) of final horse fill BEFORE
 *      calling trivia_tournament_start, yielding on outcome = 'running' or inserted > 0 so each
 *      2-second tick commits cleanly well under the 8s timeout.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATION = path.join(
    REPO,
    'supabase',
    'migrations',
    '20261208044000_trivia_nightly_start_batches_final_horse_fill.sql',
);
const LEDGER = path.join(REPO, 'docs', 'trivia', 'ROOT-CAUSE-AND-HARDENING-LEDGER.md');

test('incident a2a0351b migration batches final horse fill before trivia_tournament_start', () => {
    assert.equal(fs.existsSync(MIGRATION), true, 'batch-fill migration file must exist');
    const sql = fs.readFileSync(MIGRATION, 'utf8');

    assert.match(sql, /^BEGIN;/m, 'migration must be wrapped in BEGIN');
    assert.match(sql, /^COMMIT;/m, 'migration must be wrapped in COMMIT');
    assert.match(sql, /SET LOCAL lock_timeout = '5s';/, 'migration must bound lock_timeout');
    assert.match(sql, /DO \$preflight\$/, 'migration must include preflight checks');
    assert.match(sql, /DO \$assert\$/, 'migration must include postflight assertions');

    // trivia_tournament_population_finalize must bound both join_due and replacements
    const finalizeStart = sql.indexOf('CREATE OR REPLACE FUNCTION public.trivia_tournament_population_finalize(');
    const tickStart = sql.indexOf('CREATE OR REPLACE FUNCTION public.trivia_tournament_scheduler_tick(');
    assert.ok(finalizeStart > 0 && tickStart > finalizeStart, 'both functions must be defined in order');

    const finalizeBody = sql.slice(finalizeStart, tickStart);
    assert.match(
        finalizeBody,
        /current_setting\('app\.trivia_tournament_finalize_batch_limit',\s*true\)/,
        'finalize must read transaction-local batch limit GUC',
    );
    assert.match(
        finalizeBody,
        /COALESCE\(v_batch_limit,\s*1000\)/,
        'finalize must pass bounded limit to trivia_tournament_population_join_due (never hardcoded 1000)',
    );
    assert.doesNotMatch(
        finalizeBody,
        /trivia_tournament_population_join_due\([^)]*,\s*1000\s*,/,
        'finalize must not hardcode 1000 in join_due',
    );
    assert.match(
        finalizeBody,
        /WHEN v_hit_batch_cap THEN 'running'/,
        'finalize must return running (not held/short) when per-tick batch cap is hit',
    );
    assert.match(
        finalizeBody,
        /REVOKE ALL ON FUNCTION public\.trivia_tournament_population_finalize\(uuid, bigint\) FROM PUBLIC, anon, authenticated, service_role;/,
        'finalize must remain internal (revoked from PUBLIC, anon, authenticated, service_role)',
    );

    // trivia_tournament_scheduler_tick must set a bounded batch cap (<= 40) before finalize and before start
    const tickBody = sql.slice(tickStart);
    const caps = [...tickBody.matchAll(/set_config\('app\.trivia_tournament_finalize_batch_limit',\s*'(\d+)',\s*true\)/g)]
        .map((m) => Number(m[1]));
    assert.ok(caps.length >= 2, 'scheduler_tick must bound finalize in both pre-start and start_time paths');
    for (const cap of caps) {
        assert.ok(cap >= 1 && cap <= 40, `finalize batch cap ${cap} must stay in 1..40 to stay under 8s timeout`);
    }

    const startBranchIdx = tickBody.indexOf('IF v_now >= t.start_time THEN');
    const preStartFillIdx = tickBody.indexOf('BOUNDED FINAL-LOCK FILL BEFORE START', startBranchIdx);
    const startCallIdx = tickBody.indexOf('public.trivia_tournament_start(t.id', startBranchIdx);
    assert.ok(startBranchIdx > 0, 'start_time branch must exist');
    assert.ok(preStartFillIdx > startBranchIdx, 'bounded final-lock fill must sit inside v_now >= t.start_time');
    assert.ok(startCallIdx > preStartFillIdx, 'bounded final-lock fill must execute strictly before trivia_tournament_start');

    const betweenFillAndStart = tickBody.slice(preStartFillIdx, startCallIdx);
    assert.match(
        betweenFillAndStart,
        /v_res->>'outcome' = 'running' OR COALESCE\(\(v_res->>'inserted'\)::integer, 0\) > 0/,
        'scheduler_tick must commit and yield on running or inserted > 0 before running trivia_tournament_start',
    );
    assert.match(
        betweenFillAndStart,
        /EXIT WHEN v_started;/,
        'scheduler_tick must exit the loop after a final-fill batch so the batch commits immediately',
    );
    assert.match(
        tickBody,
        /GRANT EXECUTE ON FUNCTION public\.trivia_tournament_scheduler_tick\(uuid, bigint, boolean, integer\) TO service_role;/,
        'scheduler_tick must keep service_role EXECUTE grant',
    );
});

test('incident a2a0351b fix is recorded in docs/trivia/ROOT-CAUSE-AND-HARDENING-LEDGER.md', () => {
    const ledger = fs.readFileSync(LEDGER, 'utf8');
    assert.match(ledger, /a2a0351b/, 'ledger must record incident a2a0351b');
    assert.match(
        ledger,
        /trivia-nightly-start-batch-fill\.law\.test\.mjs/,
        'ledger must cite the regression gate',
    );
});
