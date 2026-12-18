/**
 * Behaviour of ledger row 182: a solo Trivia run settles on the answers it
 * recorded before its deadline, whether the player submits on time, submits
 * late, or never comes back.
 *
 * The real formula module (src/lib/trivia/soloRunSettlement.js, with the real
 * triviaEngine.ts, arcadeStakes.js, diamondCap.js and getTodayCST.js) runs
 * against a small in-memory stand-in for the database settlement chain. The
 * stand-in models the guarantees the installed SQL gives (20261217233635,
 * rehearsed on production): one credit per 'trivia_session_<id>', a submitted
 * session replays its receipt, the play day's cap, the Daily streak and the
 * completion bonus key per player and day.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { loadSurface } from './social-poker-card-harness.mjs';

const tz = loadSurface('src/lib/trivia/getTodayCST.js').module;
const engine = loadSurface('src/lib/trivia/triviaEngine.ts').module;
const stakes = loadSurface('src/lib/trivia/arcadeStakes.js').module;
const cap = loadSurface('src/lib/trivia/diamondCap.js', {
    mocks: { 'src/lib/trivia/getTodayCST.js': tz },
}).module;
const solo = loadSurface('src/lib/trivia/soloRunSettlement.js', {
    mocks: {
        'src/lib/trivia/getTodayCST.js': tz,
        'src/lib/trivia/triviaEngine.ts': engine,
        'src/lib/trivia/arcadeStakes.js': stakes,
        'src/lib/trivia/diamondCap.js': cap,
    },
}).module;

const USER = '11111111-1111-4111-8111-111111111111';
const CREATED = '2026-12-10T18:00:00.000Z';
const EXPIRES = '2026-12-11T00:00:00.000Z';
const ON_TIME = Date.parse('2026-12-10T18:02:00.000Z');
const LATE = Date.parse('2026-12-11T03:00:00.000Z');
let seq = 0;
const nextId = () => `22222222-2222-4222-8222-${String(++seq).padStart(12, '0')}`;

/** A database grade with a recorded answer sequence consistent with it. */
function gradeOf({ correct, graded, total = graded, answered = graded }) {
    const sequence = [];
    for (let i = 0; i < answered; i++) {
        sequence.push({ questionIndex: i, result: i < correct ? 'correct' : 'wrong' });
    }
    return { success: true, correct, graded_total: graded, total, answered, voided: total - graded,
        score: correct * 100, sequence };
}

const MODE_CAPS = {
    daily: 10, history: 10, rules: 10, pro: 10, arcade: 40, survival: 80, mtt: 40,
    cash: 40, icm: 40, gto: 60, mixed: 40, endless: 40, 'time-attack': 40,
};

/** In-memory stand-in for the settlement chain the SQL installs. */
function fakeDb() {
    const sessions = new Map();
    const credits = new Map();
    const streaks = new Map();
    const rpcCalls = [];
    let lock = Promise.resolve();
    const withLock = (fn) => {
        const run = lock.then(fn);
        lock = run.catch(() => {});
        return run;
    };
    function settle(s, diamonds, basis, requestId) {
        if (s.status === 'submitted') {
            return { success: true, replayed: true, ...s.settlement };
        }
        if (s.status !== 'open') return { success: false, error: 'session_closed' };
        if (JSON.stringify(basis) !== JSON.stringify(s.grade)) return { success: false, error: 'grade_changed' };
        const day = tz.getTodayCST(new Date(s.created_at));
        const earned = [...sessions.values()]
            .filter(x => x.user_id === s.user_id && x.mode === s.mode && x.status === 'submitted'
                && tz.getTodayCST(new Date(x.created_at)) === day)
            .reduce((sum, x) => sum + x.settlement.diamonds_awarded, 0);
        const clamped = Math.min(Math.max(0, diamonds), Math.max(0, MODE_CAPS[s.mode] - earned));
        const key = `trivia_session_${s.id}`;
        if (clamped > 0 && !credits.has(key)) credits.set(key, clamped);
        let bonus = 0;
        if (s.mode === 'daily') {
            streaks.set(`${s.user_id}:${day}`, true);
            const bonusKey = `trivia_daily_bonus_${s.user_id}_${day}`;
            if (s.grade.total >= 10 && s.grade.answered + s.grade.voided >= s.grade.total && !credits.has(bonusKey)) {
                credits.set(bonusKey, 10);
                bonus = 10;
            }
        }
        s.status = 'submitted';
        s.submitted_at = new Date(Math.min(s.now(), Date.parse(s.expires_at))).toISOString();
        s.settlement = { diamonds_awarded: clamped, daily_bonus_awarded: bonus, correct: s.grade.correct,
            graded_total: s.grade.graded_total, request_id: requestId };
        return { success: true, replayed: false, ...s.settlement };
    }
    const sb = {
        rpc(name, args) {
            rpcCalls.push(name);
            return withLock(async () => {
                if (name === 'trivia_session_grade_v3') {
                    const s = sessions.get(args.p_session_id);
                    return { data: { ...s.grade }, error: null };
                }
                if (name === 'trivia_session_settle_solo_v5') {
                    const s = sessions.get(args.p_session_id);
                    if (s.user_id !== args.p_user_id) return { data: { success: false, error: 'not_your_session' }, error: null };
                    return { data: settle(s, args.p_diamonds, args.p_grade_basis, args.p_request_id), error: null };
                }
                if (name === 'trivia_session_settle_solo_at_deadline_v1') {
                    const s = sessions.get(args.p_session_id);
                    if (s.status === 'submitted') return { data: settle(s, 0, args.p_grade_basis, args.p_request_id), error: null };
                    if (s.now() <= Date.parse(s.expires_at)) return { data: { success: false, error: 'deadline_not_reached' }, error: null };
                    const out = settle(s, args.p_diamonds, args.p_grade_basis, args.p_request_id);
                    return { data: out.success ? { ...out, settledAtDeadline: true } : out, error: null };
                }
                if (name === 'trivia_solo_runs_due_at_deadline_v1') {
                    const due = [...sessions.values()].filter(s => s.status === 'open'
                        && s.now() > Date.parse(s.expires_at) && s.grade.answered > 0)
                        .map(s => ({ id: s.id, user_id: s.user_id, mode: s.mode, status: s.status,
                            created_at: s.created_at, expires_at: s.expires_at, engine_version: s.engine_version }));
                    return { data: due, error: null };
                }
                throw new Error(`unexpected rpc ${name}`);
            });
        },
        from(table) {
            const filters = [];
            const q = {
                select() { return q; },
                eq(col, val) { filters.push([col, val]); return q; },
                gte() { return q; },
                lt() { return q; },
                async limit() {
                    if (table === 'trivia_scores') return { data: [], error: null };
                    const get = (col) => filters.find(f => f[0] === col)?.[1];
                    const rows = [...sessions.values()].filter(s => s.user_id === get('user_id')
                        && s.mode === get('mode') && s.status === 'submitted')
                        .map(s => ({ diamonds_awarded: s.settlement.diamonds_awarded }));
                    return { data: rows, error: null };
                },
            };
            return q;
        },
    };
    let clock = ON_TIME;
    function add(mode, grade, id = nextId()) {
        const s = { id, user_id: USER, mode, status: 'open', engine_version: 'trivia-engine/3',
            created_at: CREATED, expires_at: EXPIRES, grade, now: () => clock };
        sessions.set(s.id, s);
        return s;
    }
    return { sb, sessions, credits, streaks, rpcCalls, add, setClock: (ms) => { clock = ms; } };
}

/** Settle one run three ways and return what each paid. */
async function threeWays(mode, grade) {
    const results = {};
    const runId = nextId();
    for (const way of ['onTime', 'late', 'never']) {
        const db = fakeDb();
        const s = db.add(mode, grade, runId);
        if (way === 'onTime') {
            db.setClock(ON_TIME);
            const r = await solo.settleSoloRun(db.sb, { ...s }, { nowMs: ON_TIME });
            assert.ok(r.settled, `${mode} on time settles: ${r.error}`);
        } else if (way === 'late') {
            db.setClock(LATE);
            const r = await solo.settleSoloRun(db.sb, { ...s }, { nowMs: LATE });
            assert.ok(r.settled, `${mode} late settles: ${r.error}`);
            assert.notEqual(r.error, 'session_expired');
        } else {
            db.setClock(LATE);
            const out = await solo.settleOverdueSoloRuns(db.sb, { nowMs: LATE });
            assert.equal(out.settled, 1, `${mode} settles at its deadline: ${JSON.stringify(out)}`);
        }
        results[way] = { credits: Object.fromEntries(db.credits), streak: db.streaks.size,
            status: db.sessions.get(s.id).status };
    }
    return results;
}

const SAMPLE_GRADES = [
    gradeOf({ correct: 0, graded: 10 }),
    gradeOf({ correct: 5, graded: 10 }),
    gradeOf({ correct: 7, graded: 10 }),
    gradeOf({ correct: 10, graded: 10 }),
    gradeOf({ correct: 6, graded: 20, answered: 6, total: 20 }),
    gradeOf({ correct: 18, graded: 20 }),
    gradeOf({ correct: 20, graded: 20 }),
];

test('every solo mode pays the same on time, late and never (one formula, both callers)', async () => {
    for (const mode of Object.keys(MODE_CAPS)) {
        for (const grade of SAMPLE_GRADES) {
            const r = await threeWays(mode, grade);
            assert.deepEqual(r.late, r.onTime, `${mode} ${grade.correct}/${grade.graded_total}: late differs from on time`);
            assert.deepEqual(r.never, r.onTime, `${mode} ${grade.correct}/${grade.graded_total}: never differs from on time`);
            assert.equal(r.never.status, 'submitted');
        }
    }
});

test('the amount is the shared formula, clamped to the play day cap', async () => {
    const survival = await threeWays('survival', gradeOf({ correct: 6, graded: 20, answered: 6, total: 20 }));
    // The audited Survival run f9c43e54: 6 correct = 1+1+1+1+1+2.
    assert.equal(Object.values(survival.never.credits)[0], 7);
    const history = await threeWays('history', gradeOf({ correct: 20, graded: 20 }));
    // 3 base + 5 perfect, inside the 10 cap (rehearsed on production for 8).
    assert.equal(Object.values(history.never.credits)[0], 8);
    const endless = await threeWays('endless', gradeOf({ correct: 50, graded: 60 }));
    assert.equal(Object.values(endless.never.credits)[0], 40, 'clamped to the endless cap');
});

test('Daily gets its streak and completion bonus the same way whoever settles it', async () => {
    const r = await threeWays('daily', gradeOf({ correct: 1, graded: 5, answered: 5, total: 10 }));
    for (const way of ['onTime', 'late', 'never']) {
        assert.equal(r[way].streak, 1, `${way}: the Daily streak is applied`);
        const bonus = Object.entries(r[way].credits).find(([k]) => k.startsWith('trivia_daily_bonus_'));
        assert.equal(bonus?.[1], 10, `${way}: the completion bonus is paid`);
    }
});

test('an unfinished arcade run without a cash-out pays nothing on submit and nothing at the deadline', async () => {
    const unfinished = gradeOf({ correct: 7, graded: 20, answered: 7, total: 20 });
    const r = await threeWays('arcade', unfinished);
    assert.deepEqual(r.never.credits, {});
    assert.deepEqual(r.onTime.credits, {});
    const finished = gradeOf({ correct: 20, graded: 20 });
    const f = await threeWays('arcade', finished);
    assert.equal(Object.values(f.never.credits)[0], 40, 'a finished run pays its pot (capped) either way');
    assert.deepEqual(f.never, f.onTime);
    // A cash-out is the player's own action: only a submit can make one.
    const raw = solo.soloRunRawDiamonds({ mode: 'arcade', grade: unfinished, cashedOut: true });
    assert.ok(raw > 0);
});

test('a late submit racing the hourly settlement credits once and both see the same result', async () => {
    const db = fakeDb();
    const s = db.add('survival', gradeOf({ correct: 6, graded: 20, answered: 6, total: 20 }));
    db.setClock(LATE);
    const [submit, sweep] = await Promise.all([
        solo.settleSoloRun(db.sb, { ...s }, { nowMs: LATE, requestId: '33333333-3333-4333-8333-333333333333' }),
        solo.settleOverdueSoloRuns(db.sb, { nowMs: LATE }),
    ]);
    assert.ok(submit.settled);
    assert.equal(db.credits.size, 1, 'one credit for the run');
    assert.equal([...db.credits.values()][0], 7);
    assert.equal(submit.settled.diamonds_awarded, 7);
    assert.equal(sweep.failed, 0);
    // The next hourly pass finds nothing left to settle and pays nothing more.
    const again = await solo.settleOverdueSoloRuns(db.sb, { nowMs: LATE });
    assert.equal(again.due, 0);
    const replay = await solo.settleSoloRun(db.sb, { ...db.sessions.get(s.id) }, { nowMs: LATE });
    assert.equal(replay.settled.replayed, true);
    assert.equal(replay.settled.diamonds_awarded, 7);
    assert.equal(db.credits.size, 1);
});

test('the hourly settlement never settles a run whose deadline has not passed', async () => {
    const db = fakeDb();
    db.add('history', gradeOf({ correct: 10, graded: 10 }));
    db.setClock(ON_TIME);
    const out = await solo.settleOverdueSoloRuns(db.sb, { nowMs: ON_TIME });
    assert.equal(out.due, 0);
    assert.equal(db.credits.size, 0);
});

test('one failing run does not stop the next, and the pass never throws', async () => {
    const db = fakeDb();
    const a = db.add('history', gradeOf({ correct: 10, graded: 10 }));
    db.add('history', gradeOf({ correct: 10, graded: 10 }));
    db.setClock(LATE);
    const realRpc = db.sb.rpc;
    db.sb.rpc = (name, args) => (name === 'trivia_session_grade_v3' && args.p_session_id === a.id
        ? Promise.resolve({ data: null, error: { message: 'boom' } })
        : realRpc(name, args));
    const out = await solo.settleOverdueSoloRuns(db.sb, { nowMs: LATE });
    assert.equal(out.settled, 1);
    assert.equal(out.failed, 1);
    assert.equal(db.sessions.get(a.id).status, 'open', 'left open for the next hour, never expired unpaid');
    const broken = await solo.settleOverdueSoloRuns({ rpc: async () => { throw new Error('down'); } });
    assert.match(broken.error, /down/);
});
