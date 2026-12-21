/**
 * LAW: TRIVIA MONEY HELD PAST DUE IS AN ALERT, NEVER A QUIET NUMBER
 * ═══════════════════════════════════════════════════════════════════════════
 * Ledger rows 183 and 184 (2026-12-17). Before 20261217224048 an abandoned PvP
 * match never settled and both stakes stayed in escrow with nothing reporting
 * it; the sweep that now settles them returned pvp_failed as a bare count.
 * The hourly trivia-pool-guard runs src/lib/trivia/moneyWatch.mjs right after
 * that sweep: stuck escrow, a failed sweep, an unrated decided match or an
 * unreadable watch raises a self-clearing Production Alert and answers 503.
 *
 * IF THIS FILE GOES RED, YOUR CHANGE IS THE BUG.
 * ═══════════════════════════════════════════════════════════════════════════
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
    MONEY_WATCH_ALERTS, MONEY_WATCH_GRACE_MINUTES, MONEY_WATCH_SOURCE, RATING_CUTOFF_ISO,
    assessMoneyWatch, escrowDueAt, moneyWatchFiringEvent, readMoneyWatch, runMoneyWatch,
} from '../src/lib/trivia/moneyWatch.mjs';

const NOW = Date.parse('2026-12-18T00:30:00Z');
const minutesAgo = (m) => new Date(NOW - m * 60_000).toISOString();
const OK_SWEEP = { success: true, expired: 0, held: 0, pvp_settled: 0, pvp_failed: 0 };
const M1 = '11111111-1111-4111-8111-111111111111';
const M2 = '22222222-2222-4222-8222-222222222222';
const T1 = '33333333-3333-4333-8333-333333333333';

function healthyData() {
    return {
        escrows: [], matches: [], tournaments: [], overdueMatches: [],
        decidedMatches: [{ id: M1, completed_at: minutesAgo(120) }],
        decided: [{ match_id: M1, decision_kind: 'win' }], ratedMatchIds: [M1], ratingFailures: [],
    };
}

function harness({ data = healthyData(), open = {}, readError = null } = {}) {
    const recorded = [];
    const lookups = [];
    return {
        recorded, lookups,
        deps: {
            nowMs: NOW,
            read: async () => { if (readError) throw new Error(readError); return data; },
            record: async (events) => { recorded.push(...events); return events.map((_, i) => i + 1); },
            findOpen: async (q) => { lookups.push(q); return open[q.alertname] || []; },
        },
    };
}

test('the threshold is 15 minutes past due, measured after the sweep in the same run', () => {
    assert.equal(MONEY_WATCH_GRACE_MINUTES, 15);
    const guard = fs.readFileSync('pages/api/cron/trivia-pool-guard.js', 'utf8');
    const sweep = guard.indexOf('const phase3 = await runPhase3Health(supabase);');
    const watch = guard.indexOf('const moneyWatch = await runMoneyWatch(supabase, phase3?.sweep);');
    assert.ok(sweep > 0 && watch > sweep, 'the watch runs after the sweep, on its result');
    assert.match(guard, /return res\.status\(moneyWatch\.failing \? 503 : 200\)\.json\(\{\s*moneyWatch,/);
    assert.match(guard, /const phase3Healthy = !phase3\?\.error && phase3\?\.healthy !== false && moneyWatch\.healthy;/,
        'money folds into the top-level healthy');
    const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
    assert.equal(vercel.crons.find((c) => c.path === '/api/cron/trivia-pool-guard')?.schedule, '30 * * * *',
        'no new schedule: the existing hourly guard carries the watch');
});

test('healthy money answers 200: no condition, no firing event', async () => {
    const h = harness();
    const out = await runMoneyWatch({}, OK_SWEEP, h.deps);
    assert.equal(out.healthy, true);
    assert.equal(out.failing, false);
    assert.deepEqual(out.conditions, []);
    assert.equal(h.recorded.length, 0);
    assert.equal(h.lookups.length, Object.keys(MONEY_WATCH_ALERTS).length, 'every alert is checked for an open row to resolve');
});

test('stuck escrow fails the run and fires one critical alert keyed by what is stuck', async () => {
    const data = healthyData();
    data.escrows = [{ account_code: `escrow:pvp:${M2}`, balance: 20, subject_id: M2, created_at: minutesAgo(80) }];
    data.matches = [{ id: M2, status: 'active', deadline_at: minutesAgo(40), completed_at: null }];
    data.overdueMatches = [{ id: M2, status: 'active', deadline_at: minutesAgo(40) }];
    const h = harness({ data });
    const out = await runMoneyWatch({}, OK_SWEEP, h.deps);
    assert.equal(out.failing, true);
    assert.deepEqual(out.conditions, [MONEY_WATCH_ALERTS.escrow]);
    assert.equal(out.metrics.stuck_escrow_total, 20);
    assert.equal(h.recorded.length, 1);
    const [event] = h.recorded;
    assert.equal(event.source, MONEY_WATCH_SOURCE);
    assert.equal(event.status, 'firing');
    assert.equal(event.severity, 'critical');
    assert.match(event.payload.summary, /hold 20 diamonds/);
    // The same stuck set next hour bumps the same inbox row; a new stuck subject opens a new one.
    const again = assessMoneyWatch({ ...data, sweep: OK_SWEEP, nowMs: NOW + 3600_000 });
    assert.equal(moneyWatchFiringEvent(again.conditions[0]).event_key, event.event_key);
    const more = assessMoneyWatch({ ...data, overdueMatches: [...data.overdueMatches, { id: M1, status: 'settling', deadline_at: minutesAgo(30) }], sweep: OK_SWEEP, nowMs: NOW });
    assert.notEqual(moneyWatchFiringEvent(more.conditions[0]).event_key, event.event_key);
});

test('money inside the grace, or still in play, is not stuck', () => {
    const data = healthyData();
    data.escrows = [
        { account_code: `escrow:pvp:${M2}`, balance: 20, subject_id: M2, created_at: minutesAgo(20) },
        { account_code: `escrow:tournament:${T1}`, balance: 300, subject_id: T1, created_at: minutesAgo(600) },
    ];
    data.matches = [{ id: M2, status: 'active', deadline_at: minutesAgo(MONEY_WATCH_GRACE_MINUTES - 1) }];
    data.tournaments = [{ id: T1, lifecycle_state: 'live', start_time: minutesAgo(60) }];
    const out = assessMoneyWatch({ ...data, sweep: OK_SWEEP, nowMs: NOW });
    assert.equal(out.healthy, true, JSON.stringify(out.conditions));
});

test('a tournament is due when settled or cancelled, at its final, or four hours after it started', () => {
    const acct = { account_code: `escrow:tournament:${T1}`, created_at: minutesAgo(1000) };
    assert.equal(escrowDueAt(acct, { tournament: { lifecycle_state: 'settled', settled_at: minutesAgo(30) } }), NOW - 30 * 60_000);
    assert.equal(escrowDueAt(acct, { tournament: { lifecycle_state: 'cancelled', lifecycle_changed_at: minutesAgo(20) } }), NOW - 20 * 60_000);
    assert.equal(escrowDueAt(acct, { tournament: { lifecycle_state: 'live', final_resolved_at: minutesAgo(5) } }), NOW - 5 * 60_000);
    assert.equal(escrowDueAt(acct, { tournament: { lifecycle_state: 'live', start_time: minutesAgo(300) } }), NOW - 60 * 60_000);
    assert.equal(escrowDueAt({ account_code: 'escrow:mystery:x', created_at: minutesAgo(16) }), NOW - 16 * 60_000,
        'an unknown escrow family holding money is due at once');
    const stuck = assessMoneyWatch({ escrows: [{ ...acct, balance: 300, subject_id: T1 }],
        tournaments: [{ id: T1, lifecycle_state: 'settled', settled_at: minutesAgo(30) }], sweep: OK_SWEEP, nowMs: NOW });
    assert.equal(stuck.failing, true);
});

test('pvp_failed > 0, or a sweep that never ran, fails the run', async () => {
    for (const sweep of [{ ...OK_SWEEP, pvp_failed: 1, pvp_settled: 2 }, { error: 'statement timeout' }, null]) {
        const h = harness();
        const out = await runMoneyWatch({}, sweep, h.deps);
        assert.equal(out.failing, true, JSON.stringify(sweep));
        assert.deepEqual(out.conditions, [MONEY_WATCH_ALERTS.sweep]);
        assert.equal(h.recorded[0].severity, 'critical');
    }
});

test('a decided match with no rating fails after the grace; pre-launch history and in-grace matches do not', () => {
    const base = healthyData();
    const pre = '44444444-4444-4444-8444-444444444444';
    const recent = '55555555-5555-4555-8555-555555555555';
    const data = {
        ...base,
        decidedMatches: [...base.decidedMatches, { id: M2, completed_at: minutesAgo(16) },
            { id: pre, completed_at: '2026-10-08T15:28:52Z' }, { id: recent, completed_at: minutesAgo(5) }],
        decided: [...base.decided, { match_id: M2, decision_kind: 'tie' }, { match_id: pre, decision_kind: 'win' },
            { match_id: recent, decision_kind: 'win' }],
    };
    const out = assessMoneyWatch({ ...data, sweep: OK_SWEEP, nowMs: NOW });
    assert.equal(out.failing, true);
    assert.equal(out.metrics.unrated, 1);
    assert.deepEqual(out.conditions[0].identity, [M2]);
    assert.ok(Date.parse('2026-10-08T15:28:52Z') < Date.parse(RATING_CUTOFF_ISO));
    const voided = assessMoneyWatch({ ...base, decidedMatches: [{ id: M2, completed_at: minutesAgo(60) }],
        decided: [{ match_id: M2, decision_kind: 'void' }], sweep: OK_SWEEP, nowMs: NOW });
    assert.equal(voided.healthy, true, 'only win and tie decisions are rated');
});

test('rating failures are surfaced as a warning without failing the run', async () => {
    const data = healthyData();
    data.ratingFailures = [{ id: 7, match_id: M1, occurred_at: minutesAgo(30) }];
    const h = harness({ data });
    const out = await runMoneyWatch({}, OK_SWEEP, h.deps);
    assert.equal(out.healthy, false);
    assert.equal(out.failing, false);
    assert.deepEqual(out.conditions, [MONEY_WATCH_ALERTS.ratingFailed]);
    assert.equal(h.recorded[0].severity, 'warning');
});

test('a watch that cannot read is a failing alert, never a pass', async () => {
    const h = harness({ readError: 'permission denied for table trivia_ledger_accounts' });
    const out = await runMoneyWatch({}, OK_SWEEP, h.deps);
    assert.equal(out.failing, true);
    assert.deepEqual(out.conditions, [MONEY_WATCH_ALERTS.watch]);
    assert.match(h.recorded[0].payload.summary, /could not read/);
});

test('the alert clears itself: open firing rows are answered once the condition is gone', async () => {
    const h = harness({ open: { [MONEY_WATCH_ALERTS.escrow]: [42, 17] } });
    const out = await runMoneyWatch({}, OK_SWEEP, h.deps);
    assert.equal(out.failing, false);
    assert.equal(out.resolved, 1);
    assert.equal(h.recorded.length, 1);
    const [event] = h.recorded;
    assert.equal(event.status, 'resolved');
    assert.equal(event.alertname, MONEY_WATCH_ALERTS.escrow);
    assert.deepEqual(event.payload.resolves_event_ids, [17, 42]);
    assert.equal(event.event_key, `${MONEY_WATCH_ALERTS.escrow}:resolved:17,42`);
    for (const q of h.lookups) assert.deepEqual([q.source, q.field, q.value], [MONEY_WATCH_SOURCE, 'watch', 'trivia-money']);
});

test('alert delivery failure keeps the failing status', async () => {
    const data = healthyData();
    data.overdueMatches = [{ id: M2, status: 'active', deadline_at: minutesAgo(90) }];
    const h = harness({ data });
    h.deps.record = async () => { throw new Error('Operational inbox refused delivery (503)'); };
    const out = await runMoneyWatch({}, OK_SWEEP, h.deps);
    assert.equal(out.failing, true);
    assert.match(out.alert_error, /refused delivery/);
});

test('the reads are flat service-role queries over every player, horses included', async () => {
    const calls = [];
    const client = {
        from(table) {
            const q = { table, ops: [] };
            calls.push(q);
            const chain = new Proxy({}, {
                get(_t, op) {
                    if (op === 'then') {
                        return (resolve) => resolve({ data: q.table === 'trivia_ledger_accounts' ? [] : [], error: null });
                    }
                    return (...args) => { q.ops.push([op, ...args]); return chain; };
                },
            });
            return chain;
        },
    };
    const data = await readMoneyWatch(client, { nowMs: NOW });
    assert.deepEqual(Object.keys(data).sort(), ['decided', 'decidedMatches', 'escrows', 'matches', 'overdueMatches',
        'ratedMatchIds', 'ratingFailures', 'stalledRounds', 'tournaments']);
    const tables = calls.map((c) => c.table);
    for (const t of ['trivia_tournament_bracket_rounds', 'trivia_ledger_accounts', 'trivia_pvp_matches', 'trivia_pvp_settlement_decisions', 'trivia_pvp_rating_events', 'trivia_pvp_match_events']) {
        assert.ok(tables.includes(t), t);
    }
    const escrow = calls.find((c) => c.table === 'trivia_ledger_accounts');
    assert.ok(escrow.ops.some(([op, col, v]) => op === 'like' && col === 'account_code' && v === 'escrow:%'));
    assert.ok(escrow.ops.some(([op, col, v]) => op === 'neq' && col === 'balance' && v === 0));
    const src = fs.readFileSync('src/lib/trivia/moneyWatch.mjs', 'utf8');
    assert.doesNotMatch(src.replace(/\/\*[\s\S]*?\*\//g, ''), /is_horse/, 'Horses Are Players: the watch filters nobody out');
});

test('the producer declares its resolve path', () => {
    const manifest = JSON.parse(fs.readFileSync('docs/reliability-controller/worldhub-alert-producers.json', 'utf8'));
    assert.equal(manifest.sources[MONEY_WATCH_SOURCE]?.kind, 'twin-event');
});

test('a tournament round still open past its deadline fails the run (ledger 189)', () => {
    const T = '33333333-3333-4333-8333-333333333333';
    const stalledRounds = [
        { tournament_id: T, round_number: 1, status: 'open', deadline_at: minutesAgo(25) },
        { tournament_id: T, round_number: 2, status: 'open', deadline_at: minutesAgo(5) },
    ];
    const out = assessMoneyWatch({ ...healthyData(), stalledRounds, sweep: OK_SWEEP, nowMs: NOW });
    const c = out.conditions.find((x) => x.alertname === 'TriviaTournamentRoundStalled');
    assert.ok(c && c.failing && c.severity === 'critical');
    assert.deepEqual(c.identity, [`tournament:${T}:round:1`], 'a round inside the grace is not stalled');
    assert.equal(out.metrics.stalled_rounds, 1);
    const fine = assessMoneyWatch({ ...healthyData(), stalledRounds: [stalledRounds[1]], sweep: OK_SWEEP, nowMs: NOW });
    assert.ok(!fine.conditions.some((x) => x.alertname === 'TriviaTournamentRoundStalled'));
});

