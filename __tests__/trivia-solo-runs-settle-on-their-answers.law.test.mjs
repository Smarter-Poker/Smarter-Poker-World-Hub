/**
 * LAW (ledger row 182, 2026-12-17): a solo Trivia run is settled on the answers
 * it recorded before its deadline, exactly as if the player had submitted at the
 * deadline. Submitting on time, submitting late and never coming back pay the
 * same, through ONE formula module, and the hourly sweep never expires a run
 * that still has answers to be paid on.
 *
 * Why it broke: the payout lived only in the submit route, award_trivia_run
 * refused any settlement after expires_at (HTTP 410), and
 * trivia_expire_stale_sessions_v1 expired every overdue run. A closed tab or a
 * lost connection meant no diamonds and, for Daily, no streak and no bonus
 * (15 runs found and backfilled by 20261217233635).
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { loadSurface } from './social-poker-card-harness.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const MODULE = 'src/lib/trivia/soloRunSettlement.js';
const SUBMIT = 'pages/api/trivia/session-submit.js';
const GUARD = 'pages/api/cron/trivia-pool-guard.js';
const MIGRATION = 'supabase/migrations/20261217233635_trivia_solo_runs_settle_on_their_answers.sql';

test('the reward formula is applied in one module that both callers use', () => {
    const mod = read(MODULE);
    assert.match(mod, /calculateDiamonds\(/);
    assert.match(mod, /computeStakePot\(/);
    assert.match(mod, /export async function settleSoloRun\(/);
    assert.match(mod, /export async function settleOverdueSoloRuns\(/);
    const submit = read(SUBMIT);
    assert.match(submit, /from '\.\.\/\.\.\/\.\.\/src\/lib\/trivia\/soloRunSettlement'/);
    assert.match(submit, /await settleSoloRun\(sb, session, \{/);
    assert.match(submit, /soloRunRawDiamonds\(\{/, 'the legacy path prices runs through the same module');
    for (const name of ['calculateDiamonds', 'computeStakePot', 'v3RewardDiamonds']) {
        assert.doesNotMatch(submit, new RegExp(`\\b${name}\\(`), `${SUBMIT} must not apply ${name} itself`);
    }
    const guard = read(GUARD);
    assert.match(guard, /import \{ settleOverdueSoloRuns \} from '\.\.\/\.\.\/\.\.\/src\/lib\/trivia\/soloRunSettlement'/);
    assert.doesNotMatch(guard, /calculateDiamonds|computeStakePot/);
});

test('a deadline settlement passes no clock and no cash-out', () => {
    const mod = read(MODULE);
    assert.match(mod, /const timeRemainingSec = atDeadline\s*\? 0/);
    assert.match(mod, /cashedOut: atDeadline \? false : cashedOut === true/);
    assert.match(mod, /requestId: session\.id, atDeadline: true/);
});

test('the hourly pass settles overdue runs BEFORE the sweep can expire them', async () => {
    const { module: guard } = loadSurface(GUARD);
    const order = [];
    const supabase = {
        rpc: async (name) => {
            order.push(name);
            if (name === 'trivia_question_health_v1') {
                return { data: { success: true, healthy: true, conditions: [], metrics: {}, events: [] }, error: null };
            }
            return { data: { success: true }, error: null };
        },
    };
    const settle = async () => { order.push('settleOverdueSoloRuns'); return { due: 0, settled: 0, failed: 0, error: null }; };
    const out = await guard.runPhase3Health(supabase, async () => {}, settle);
    assert.deepEqual(order.slice(0, 2), ['settleOverdueSoloRuns', 'trivia_expire_stale_sessions_v1']);
    assert.equal(out.healthy, true);
    const failing = async () => ({ due: 1, settled: 0, failed: 1, errors: ['x:award_failed'], error: null });
    const bad = await guard.runPhase3Health(supabase, async () => {}, failing);
    assert.equal(bad.healthy, false, 'a run that could not be settled makes the pass unhealthy');
    assert.ok(bad.conditions.includes('trivia_solo_deadline_settlement_failed'));
});

test('the installed SQL settles late, holds the sweep and backfilled every unpaid run', () => {
    const sql = read(MIGRATION);
    // award_trivia_run: a solo engine-3 run may settle after its deadline, stamped at it.
    assert.match(sql, /submitted_at = LEAST\(v_now, expires_at\)/);
    assert.match(sql, /AND \(expires_at >= v_now\s+OR \(engine_version IS NOT NULL AND mode NOT IN \('pvp', 'tournaments'\)\)\)/);
    // The deadline settlement goes through the player's own settlement chain.
    assert.match(sql, /CREATE FUNCTION public\.trivia_session_settle_solo_at_deadline_v1\(/);
    assert.match(sql, /v_res := public\.trivia_session_settle_solo_v5\(s\.id, s\.user_id, p_diamonds, p_grade_basis, p_request_id\)/);
    assert.match(sql, /IF s\.expires_at >= clock_timestamp\(\) THEN\s+RETURN jsonb_build_object\('success', false, 'error', 'deadline_not_reached'\)/);
    // The sweep never expires a solo run with recorded answers inside seven days.
    assert.match(sql, /AND NOT \(engine_version IS NOT NULL AND mode NOT IN \('pvp', 'tournaments'\)\s+AND expires_at >= now\(\) - interval '7 days'/);
    // Clients can call neither new function.
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.trivia_session_settle_solo_at_deadline_v1\(uuid, integer, jsonb, uuid\) FROM PUBLIC, anon, authenticated;/);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.trivia_solo_runs_due_at_deadline_v1\(integer\) FROM PUBLIC, anon, authenticated;/);
    // Horses are players: nothing here filters them.
    assert.doesNotMatch(sql, /is_horse|actor_type\s*=\s*'human'/);
    // The backfill asserts its proved totals and that nothing is left unpaid.
    assert.match(sql, /IF v_rows <> 15 OR v_paid <> 7 OR v_bonus_paid <> 10 OR v_streaks <> 2 THEN/);
    assert.match(sql, /an expired solo run with recorded answers is still unpaid/);
    // Pins: the installed bodies before, and the rehearsed bodies after.
    assert.match(sql, /IS DISTINCT FROM 'f7094f491be0f36d335c303f994c0e40'/);
    assert.match(sql, /IS DISTINCT FROM 'fd1149f7376dc8c9991ba0cc9526a61a'/);
    assert.match(sql, /IS DISTINCT FROM '3d6e613c7893f519dfe8831a71e7eb01'/);
    assert.match(sql, /IS DISTINCT FROM 'e37b33945f9e5047fcbd054569e3422c'/);
});

test('the migration is recorded as installed with its exact bytes', () => {
    const history = JSON.parse(read('supabase/history/installed-after-baseline.json'));
    const entry = history.files.find(f => f.path === MIGRATION);
    assert.ok(entry, 'history records the migration');
    assert.equal(entry.installedVersion, '20261217233635');
    assert.equal(entry.installedName, 'trivia_solo_runs_settle_on_their_answers');
    assert.equal(entry.sha256, createHash('sha256').update(readFileSync(new URL(`../${MIGRATION}`, import.meta.url))).digest('hex'));
});

test('the ledger records row 182', () => {
    const ledger = read('docs/trivia/ROOT-CAUSE-AND-HARDENING-LEDGER.md');
    assert.match(ledger, /\| 182 \| A solo run/);
    assert.match(ledger, /trivia-solo-runs-settle-on-their-answers\.law\.test\.mjs/);
});
