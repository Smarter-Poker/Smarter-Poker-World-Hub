/**
 * The daily verified-math refill (pages/api/cron/generate-trivia.js, Phase V) and the
 * independent solver it relies on (src/lib/trivia/verifiedMathSolver.mjs).
 *
 * Owner direction 2026-11-29: every question and answer must be true, accurate and sensible
 * and never hint at its answer; a player never sees the same question twice within 60 days.
 * These tests pin the three defects found on 2026-11-30 so they cannot come back:
 *   1. the review was starved (Phase D ran last, one answer at a time),
 *   2. the self-check was not independent (Phase D asked the model that wrote the question),
 *   3. ICM easy and medium ran dry (the only ICM kind is hard and nothing refilled the pool).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    buildVerifiedMathBank,
    planVerifiedMathRefill,
    refillTargets,
    refillableCells,
    selectForCells,
    verifiedMathDailySeed,
    difficultyMixFor,
    VERIFIED_MATH_KIND_CELLS,
} from '../src/lib/trivia/verifiedMathQuestions.mjs';
import {
    checkVerifiedQuestion,
    solveIndependently,
    solveAnswerText,
    icmExact,
    icmByOrders,
    nearestDollarExact,
    answerInQuestion,
    INDEPENDENT_SOLVER_KINDS,
} from '../src/lib/trivia/verifiedMathSolver.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const solverSource = read('src/lib/trivia/verifiedMathSolver.mjs');
const writerSource = read('src/lib/trivia/verifiedMathQuestions.mjs');
const cron = read('pages/api/cron/generate-trivia.js');

const NEW_KINDS = { icm_equal_stacks: 'easy', icm_winner_take_all: 'easy', icm_heads_up: 'medium', icm_flat_tail: 'medium' };
const ALL_KINDS = Object.keys(VERIFIED_MATH_KIND_CELLS);
const zero = Object.fromEntries(ALL_KINDS.map((k) => [k, 0]));

// ---------------------------------------------------------------- independence

test('the solver shares no code with the writer, and the writer never consults the solver', () => {
    const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(solverSource, /^\s*import\b/m, 'the solver imports nothing at all');
    assert.doesNotMatch(solverSource, /\brequire\s*\(|\bimport\s*\(/);
    assert.doesNotMatch(code(solverSource), /verifiedMathQuestions/);
    assert.doesNotMatch(code(writerSource), /verifiedMathSolver/);
    // The solver computes ICM by enumerating finishing orders, not with the writer's recursion.
    assert.match(solverSource, /export function icmExact/);
    assert.doesNotMatch(solverSource, /icmEquity/);
    for (const kind of ALL_KINDS) assert.ok(INDEPENDENT_SOLVER_KINDS.includes(kind), `solver knows ${kind}`);
    assert.equal(solveIndependently({ verify: { kind: 'made_up' }, options: ['a', 'b', 'c', 'd'] }), null, 'an unknown kind is never verified');
});

test('exact ICM agrees with the float enumeration, and refuses an exact half dollar', () => {
    const cases = [[[5000, 3000, 2000], [500, 300, 200]], [[9000, 1000], [700, 300]], [[4, 3, 2, 1], [40, 25, 15, 10]], [[7, 7, 7, 7, 7], [50, 30, 20]]];
    for (const [stacks, payouts] of cases) {
        const ex = icmExact(stacks, payouts); const fl = icmByOrders(stacks, payouts);
        ex.forEach((f, i) => assert.ok(Math.abs(Number(f.n) / Number(f.d) - fl[i]) < 1e-9));
        const total = ex.reduce((s, f) => s + Number(f.n) / Number(f.d), 0);
        assert.ok(Math.abs(total - payouts.reduce((s, p) => s + p, 0)) < 1e-9, 'equities sum to the prize pool');
    }
    assert.equal(nearestDollarExact({ n: 55n, d: 2n }), null, '$27.50 has no single nearest dollar');
    assert.equal(nearestDollarExact({ n: 83n, d: 3n }), 28);
    assert.equal(nearestDollarExact({ n: 82n, d: 3n }), 27);
});

// ---------------------------------------------------------------- the MTT hard kinds (short-stack shove)

test('the shove kinds are hard MTT questions whose keys a hand calculation and the solver both reach', () => {
    // Worked by hand: 500/1,000, 10,000 each, called 40%, win 35% when called.
    //   0.60 x 11,000 + 0.40 x 0.35 x 20,000 = 6,600 + 2,800 = 9,400 (folding keeps 9,500).
    const ev = { verify: { kind: 'shove_expected_stack', sb: 500, bb: 1000, stack: 10000, callPct: 40, winPct: 35 } };
    assert.equal(solveAnswerText(ev), '9,400');
    // Break-even call rate at 30%: 1,500 / (11,000 - 6,000) = 30% exactly.
    assert.equal(solveAnswerText({ verify: { kind: 'shove_break_even_call_rate', sb: 500, bb: 1000, stack: 10000, winPct: 30 } }), '30%');
    // At 35% it is 1,500 / 4,000 = 37.5%: no single nearest percent, so never verifiable.
    assert.equal(solveAnswerText({ verify: { kind: 'shove_break_even_call_rate', sb: 500, bb: 1000, stack: 10000, winPct: 35 } }), null);
    // A shove that beats folding at any call rate has no break-even, so no question.
    assert.equal(solveAnswerText({ verify: { kind: 'shove_break_even_call_rate', sb: 500, bb: 1000, stack: 2000, winPct: 45 } }), null);
    for (const seed of SEEDS) {
        const bank = refillBuild(seed, { shove_expected_stack: 60, shove_break_even_call_rate: 60 });
        assert.ok(bank.length >= 100, `seed ${seed} built ${bank.length}`);
        for (const q of bank) {
            const v = q.verify;
            assert.equal(q.category, 'mtt_situations');
            assert.equal(q.difficulty, 'hard');
            const r = checkVerifiedQuestion(q);
            assert.ok(r.ok, `${v.kind}: ${r.reasons.join(', ')} :: ${q.question}`);
            const ans = q.options[q.correct_index];
            if (v.kind === 'shove_expected_stack') {
                const c = v.callPct / 100; const w = v.winPct / 100;
                const closed = (1 - c) * (v.stack + v.bb) + c * w * 2 * v.stack;
                assert.equal(ans, Math.round(closed).toLocaleString('en-US'));
                assert.notEqual(ans, (v.stack - v.sb).toLocaleString('en-US'), 'the key is never the fold');
            } else {
                const w = v.winPct / 100;
                const closed = (100 * (v.sb + v.bb)) / (v.stack + v.bb - 2 * w * v.stack);
                assert.equal(ans, `${Math.round(closed)}%`);
                assert.ok(Math.abs(closed - Math.floor(closed) - 0.5) > 1e-9, 'never an exact half percent');
                for (const o of q.options) if (o !== ans) assert.ok(Math.abs(parseInt(o, 10) - Math.round(closed)) >= 3, `${o} too close to ${ans}`);
            }
        }
    }
});

// ---------------------------------------------------------------- the new ICM kinds

const SEEDS = [1, 7, 42, 20261130, 3141592, 99991];
const refillBuild = (seed, targets) => buildVerifiedMathBank({
    seed, targets: { ...zero, ...targets }, allowShort: true, refuseHalfDollar: true, includeBetTheory: false,
});

test('for six seeds, every question of every kind passes the independent solver and the publication screen', () => {
    for (const seed of SEEDS) {
        const bank = refillBuild(seed, {
            icm_equal_stacks: 60, icm_winner_take_all: 60, icm_heads_up: 80, icm_flat_tail: 80,
            best_hand: 40, showdown: 25, river_outs: 25, turn_equity: 15, combos: 25, pot_after_action: 20, spr: 10,
            icm: 40, m_ratio: 25, big_blinds: 15, average_stack: 15,
            shove_expected_stack: 40, shove_break_even_call_rate: 40,
        });
        assert.ok(bank.length >= 500, `seed ${seed} built ${bank.length}`);
        for (const q of bank) {
            const r = checkVerifiedQuestion(q);
            assert.ok(r.ok, `seed ${seed} ${q.verify.kind}: ${r.reasons.join(', ')} :: ${q.question}`);
            assert.equal(solveIndependently(q), q.correct_index);
            assert.equal(new Set(q.options).size, 4, q.question);
            // Same give-away rules as the shipped-bank test.
            const ans = q.options[q.correct_index];
            if (q.verify.kind !== 'showdown' && ans.replace(/[^A-Za-z0-9]/g, '').length >= 4) {
                assert.ok(!q.question.toLowerCase().includes(ans.toLowerCase()), `answer in question: ${q.question}`);
            }
            assert.ok(!answerInQuestion(q));
        }
    }
});

test('the new ICM kinds never contain their answer, carry honest difficulty, and match their closed form', () => {
    for (const seed of SEEDS) {
        const bank = refillBuild(seed, { icm_equal_stacks: 50, icm_winner_take_all: 50, icm_heads_up: 50, icm_flat_tail: 50 });
        const slots = [0, 0, 0, 0];
        for (const q of bank) {
            const v = q.verify;
            assert.equal(q.difficulty, NEW_KINDS[v.kind], `${v.kind} is labelled ${q.difficulty}`);
            assert.equal(q.category, 'icm_chip_ev');
            const ans = q.options[q.correct_index];
            assert.ok(!q.question.includes(ans), `the answer ${ans} is in: ${q.question}`);
            // Every option is a dollar amount: no option's format singles out the answer.
            for (const o of q.options) assert.match(o, /^\$\d{1,3}(,\d{3})*$/);
            const total = v.stacks.reduce((s, x) => s + x, 0);
            const share = v.stacks[v.who] / total;
            const pool = v.payouts.reduce((s, x) => s + x, 0);
            const closed = {
                icm_equal_stacks: pool / v.stacks.length,
                icm_winner_take_all: v.payouts[0] * share,
                icm_heads_up: v.payouts[1] + (v.payouts[0] - v.payouts[1]) * share,
                icm_flat_tail: v.payouts[1] + (v.payouts[0] - v.payouts[1]) * share,
            }[v.kind];
            assert.equal(ans, `$${Math.round(closed).toLocaleString('en-US')}`, q.question);
            if (v.kind === 'icm_equal_stacks') assert.ok(v.stacks.every((s) => s === v.stacks[0]));
            if (v.kind === 'icm_heads_up') assert.equal(v.stacks.length, 2);
            if (v.kind === 'icm_flat_tail') assert.ok(v.payouts.slice(1).every((p) => p === v.payouts[1]) && v.payouts.length === v.stacks.length);
            if (v.kind === 'icm_winner_take_all') assert.equal(v.payouts.length, 1);
            // The tempting wrong answer (a straight chip-share split) is never the key outside the
            // single-prize case, where it IS the model's answer.
            if (v.kind === 'icm_heads_up' || v.kind === 'icm_flat_tail') assert.notEqual(Math.round(pool * share), Math.round(closed));
            slots[q.correct_index] += 1;
        }
        for (const n of slots) assert.ok(n / bank.length > 0.15 && n / bank.length < 0.35, `answer positions ${slots}`);
    }
});

test('new kinds default to zero, so the default build is the shipped bank', () => {
    const kinds = new Set(buildVerifiedMathBank().map((q) => q.verify.kind));
    for (const k of Object.keys(NEW_KINDS)) assert.ok(!kinds.has(k), `${k} must not be in the default build`);
});

test('the kind table lists exactly the cells each kind fills, with shares that hold on a fresh seed', () => {
    for (const kind of ALL_KINDS) {
        const built = refillBuild(20261201, { [kind]: 150 });
        assert.ok(built.length >= 100, `${kind} built ${built.length}`);
        const { category, shares } = VERIFIED_MATH_KIND_CELLS[kind];
        const seen = {};
        for (const q of built) {
            assert.equal(q.verify.kind, kind);
            assert.equal(q.category, category, `${kind} landed in ${q.category}`);
            assert.ok(shares[q.difficulty], `${kind} produced an unlisted ${q.difficulty}`);
            seen[q.difficulty] = (seen[q.difficulty] || 0) + 1;
        }
        for (const [d, share] of Object.entries(shares)) {
            const measured = (seen[d] || 0) / built.length;
            assert.ok(Math.abs(measured - share) < 0.12, `${kind} ${d}: measured ${measured.toFixed(2)} vs table ${share}`);
        }
    }
});

// ---------------------------------------------------------------- the refill plan

// trivia_roster_profiles and trivia_eligible_question_pool_v1, read 2026-11-30 03:58 UTC.
const PROFILES = [
    { profile_id: 'solo.icm/roster@1', question_count: 20, categories: ['icm_chip_ev'] },
    { profile_id: 'solo.cash/roster@1', question_count: 20, categories: ['cash_game_situations'] },
    { profile_id: 'solo.mtt/roster@1', question_count: 20, categories: ['mtt_situations'] },
    { profile_id: 'solo.rules/roster@1', question_count: 20, categories: ['rule_knowledge'] },
    { profile_id: 'solo.gto/roster@1', question_count: 20, categories: ['gto_theory', 'gto_scenarios', 'mtt_situations', 'cash_game_situations', 'icm_chip_ev'] },
    { profile_id: 'solo.endless/roster@1', question_count: 100, categories: ['rule_knowledge', 'gto_theory', 'mtt_situations', 'cash_game_situations', 'icm_chip_ev'] },
].map((p) => ({ ...p, difficulty_mix: { easy: 0.2, medium: 0.5, hard: 0.3 } }));
const DEMAND = { rule_knowledge: 25, mtt_situations: 25, cash_game_situations: 25, icm_chip_ev: 25, gto_theory: 15 };
const ELIGIBLE = {
    'cash_game_situations/easy': 264, 'cash_game_situations/medium': 258, 'cash_game_situations/hard': 213,
    'gto_theory/medium': 121, 'gto_theory/hard': 149,
    'icm_chip_ev/easy': 3, 'icm_chip_ev/medium': 3, 'icm_chip_ev/hard': 450,
    'mtt_situations/easy': 170, 'mtt_situations/medium': 419, 'mtt_situations/hard': 51,
    'rule_knowledge/easy': 358, 'rule_knowledge/medium': 874, 'rule_knowledge/hard': 437,
};
const snapshotCells = () => refillTargets({ demandPerDay: DEMAND, profiles: PROFILES, windowDays: 60, headroom: 1.25 })
    .map((c) => ({ ...c, usable: ELIGIBLE[`${c.category}/${c.difficulty}`] ?? 0 }));

test('targets follow the demand model, the roster mix and a one-game floor', () => {
    const cells = snapshotCells();
    const get = (cat, d) => cells.find((c) => c.category === cat && c.difficulty === d).target;
    assert.equal(get('icm_chip_ev', 'easy'), 375);
    assert.equal(get('icm_chip_ev', 'medium'), 938);
    assert.equal(get('icm_chip_ev', 'hard'), 563);
    assert.equal(get('gto_theory', 'medium'), 563);
    assert.deepEqual(difficultyMixFor('icm_chip_ev', []), { easy: 0.2, medium: 0.5, hard: 0.3 });
    const floor = refillTargets({ demandPerDay: {}, profiles: PROFILES, windowDays: 60, headroom: 1.25 });
    assert.equal(floor.find((c) => c.category === 'icm_chip_ev' && c.difficulty === 'medium').target, 50, 'one endless game (100 x 0.5)');
    assert.equal(cells.length, refillableCells().length);
    assert.equal(cells.length, 14, 'every cell a kind can fill (no gto easy or gto_scenarios kind yet)');
});

test('the plan fills the driest cells first and stays inside its caps', () => {
    const plan = planVerifiedMathRefill({ cells: snapshotCells(), maxTotal: 300, maxPerCell: 150 });
    assert.equal(plan.total, 300);
    const add = (k) => plan.cells.find((c) => `${c.category}/${c.difficulty}` === k).add;
    assert.equal(add('icm_chip_ev/medium'), 150, 'ICM medium is the driest cell and takes the per-cell cap');
    assert.ok(add('icm_chip_ev/easy') >= 70, `ICM easy got ${add('icm_chip_ev/easy')}`);
    // MTT hard (51 of its target, the driest after ICM) is stocked by the shove kinds.
    assert.ok(add('mtt_situations/hard') >= 50, `MTT hard got ${add('mtt_situations/hard')}`);
    assert.ok(plan.kinds.shove_expected_stack > 0 && plan.kinds.shove_break_even_call_rate > 0);
    for (const c of plan.cells) assert.ok(c.add <= 150 && c.add <= c.deficit, `${c.category}/${c.difficulty}`);
    // Water-filling: every cell that received questions and is not capped ends at the same fill
    // ratio (to within one question), and no unfilled cell sits below that level.
    const open = plan.cells.filter((c) => c.add > 0 && c.add < 150 && c.add < c.deficit);
    const level = Math.max(...open.map((c) => (c.usable + c.add) / c.target));
    for (const c of open) assert.ok(level - (c.usable + c.add) / c.target <= 1 / c.target + 1e-9, `${c.category}/${c.difficulty}`);
    for (const c of plan.cells.filter((x) => x.add === 0 && x.deficit > 0)) assert.ok(c.usable / c.target >= level - 1e-9, `${c.category}/${c.difficulty} left dry`);
    assert.ok(plan.kinds.icm_heads_up > 0 && plan.kinds.icm_flat_tail > 0 && plan.kinds.icm_equal_stacks > 0);
    const full = planVerifiedMathRefill({ cells: snapshotCells().map((c) => ({ ...c, usable: c.target })), maxTotal: 300 });
    assert.equal(full.total, 0, 'a full pool plans nothing');
    assert.deepEqual(full.kinds, {});
});

test('a first refill from the snapshot fills every planned cell with verified, new questions', () => {
    const plan = planVerifiedMathRefill({ cells: snapshotCells(), maxTotal: 300, maxPerCell: 150 });
    const shipped = new Set(JSON.parse(read('supabase/data/trivia-question-bank-2026-11-29/math.json')).map((q) => q.question));
    const verified = [];
    for (const [kind, n] of Object.entries(plan.kinds)) {
        for (const q of refillBuild(verifiedMathDailySeed('2026-11-30', kind), { [kind]: n })) {
            if (checkVerifiedQuestion(q).ok && !shipped.has(q.question)) verified.push(q);
        }
    }
    const chosen = selectForCells(verified, plan.cells);
    assert.equal(chosen.length, plan.total);
    for (const c of plan.cells) {
        const got = chosen.filter((q) => q.category === c.category && q.difficulty === c.difficulty);
        assert.equal(got.length, c.add, `${c.category}/${c.difficulty}`);
        if (c.category === 'icm_chip_ev' && c.add > 10) {
            assert.ok(new Set(got.map((q) => q.verify.kind)).size >= 2, `${c.category}/${c.difficulty} mixes its kinds`);
        }
    }
    assert.equal(new Set(chosen.map((q) => q.question)).size, chosen.length);
});

test('the daily seed differs by day and by kind and never repeats the shipped seed', () => {
    const a = verifiedMathDailySeed('2026-11-30', 'icm_heads_up');
    assert.equal(a, verifiedMathDailySeed('2026-11-30', 'icm_heads_up'));
    assert.notEqual(a, verifiedMathDailySeed('2026-12-01', 'icm_heads_up'));
    assert.notEqual(a, verifiedMathDailySeed('2026-11-30', 'icm_flat_tail'));
    assert.notEqual(verifiedMathDailySeed('2026-11-29', 'best_hand'), 20261129);
});

// ---------------------------------------------------------------- the cron wiring

const handler = cron.slice(cron.indexOf('async function handler'));
const phaseV = cron.slice(cron.indexOf('async function refillVerifiedMath'), cron.indexOf('// FEAT(self-audit)'));
const phaseD = cron.slice(cron.indexOf('async function selfAuditQuestions'), cron.indexOf('// HANDLER'));
const coldAnswer = cron.slice(cron.indexOf('async function coldAnswerQuestion'), cron.indexOf('async function selfAuditQuestions'));

test('Phase V runs first, then the screen, then model writing, then the v3 Daily check', () => {
    const v = handler.indexOf('await refillVerifiedMath(');
    const d = handler.indexOf('await selfAuditQuestions(');
    const a = handler.indexOf('await generateForCategory(');
    const b = handler.indexOf('await checkV3DailyRoster(');
    assert.ok(v > 0 && v < d && d < a && a < b, `order V ${v} D ${d} A ${a} B ${b}`);
    assert.equal((handler.match(/await selfAuditQuestions\(/g) || []).length, 1, 'the screen runs once, before generation');
});

test('Phase V verifies with the independent solver before it inserts, and records a system full review', () => {
    const build = cron.slice(cron.indexOf('function buildRefillCandidates'), cron.indexOf('async function dropKnownFingerprints'));
    assert.match(build, /checkVerifiedQuestion\(q\)/);
    assert.match(build, /refuseHalfDollar: true/);
    assert.match(build, /solverRejected \+= 1/);
    assert.ok(phaseV.indexOf('buildRefillCandidates(') < phaseV.indexOf('insertRefillRows('));
    assert.ok(phaseV.indexOf('insertRefillRows(') < phaseV.indexOf('recordRefillReviews('));
    assert.match(cron, /const REFILL_SOURCE = 'verified-math\/1';/);
    assert.match(cron, /const REFILL_QUALITY = 8;/);
    assert.match(cron, /const REFILL_MAX_PER_RUN = 300;/);
    assert.match(phaseV, /bank: 'verified-math-daily'/);
    assert.match(phaseV, /verifiedMathDailySeed|seeds\[q\.verify\.kind\]/);
    const reviewer = cron.match(/const REFILL_REVIEWER = '([^']+)';/)[1];
    assert.match(reviewer, /^[a-z0-9][a-z0-9._/:-]{2,63}$/);
    const rec = cron.slice(cron.indexOf('async function recordRefillReviews'), cron.indexOf('async function catchUpRefillReviews'));
    assert.match(rec, /trivia_question_curation/);
    assert.match(rec, /current_revision_id/);
    assert.match(rec, /p_prompt_version: 'human\/1'/);
    assert.match(rec, /p_reviewer_kind: 'system'/);
    assert.match(rec, /p_model: null/);
    assert.match(rec, /verdict: 'verified', solver: REFILL_SOLVER_PATH, agreement: true/);
    assert.match(cron, /const REFILL_SOLVER_PATH = 'src\/lib\/trivia\/verifiedMathSolver\.mjs';/);
    // A duplicate is skipped, never a failed run.
    assert.match(cron, /error\.code === '23505'/);
    // The pre-insert duplicate check uses the database's own fingerprint expression:
    // md5(regexp_replace(lower(TRIM(BOTH FROM question)), '[^a-z0-9]+', ' ', 'g')).
    assert.match(cron, /\.trim\(\)\.toLowerCase\(\)\.replace\(\/\[\^a-z0-9\]\+\/g, ' '\)/);
    assert.match(cron, /createHash\('md5'\)/);
    // Phase V counts the eligible pool itself.
    assert.match(cron, /from\('trivia_eligible_question_pool_v1'\)/);
});

test('the screen uses a different model from the writer, five answers in flight', () => {
    assert.match(cron, /const VERIFY_MODEL = process\.env\.TRIVIA_VERIFY_MODEL \|\| 'grok-3';/);
    assert.match(cron, /const MODEL = process\.env\.TRIVIA_GEN_MODEL \|\| 'grok-3-mini';/);
    assert.match(coldAnswer, /model: VERIFY_MODEL/);
    assert.doesNotMatch(coldAnswer, /model: MODEL\b/);
    assert.match(phaseD, /p_model: VERIFY_MODEL/);
    assert.match(phaseD, /VERIFY_MODEL === MODEL/, 'refuses to run when the two are configured the same');
    assert.match(cron, /const AUDIT_CONCURRENCY = 5;/);
    assert.match(phaseD, /runPool\(items, AUDIT_CONCURRENCY/);
    assert.doesNotMatch(cron, /this is the only fact check the pool gets/);
    assert.match(cron, /cold answer \('cold-answer\/1'\) is a SCREEN only/);
});

test('model writing is skipped while the review queue holds more than 300 rows, and says so', () => {
    assert.match(cron, /const REVIEW_BACKLOG_LIMIT = 300;/);
    assert.match(cron, /from\('trivia_review_queue_v1'\)\s*\.select\('question_id', \{ count: 'exact', head: true \}\)/);
    assert.match(handler, /backlogAfter\.count > REVIEW_BACKLOG_LIMIT/);
    assert.match(handler, /if \(generationBlocked\) \{\s*summary\.generation\.skipped = true;\s*summary\.generation\.reason = generationBlocked;/);
    // The run result reports every phase.
    for (const key of ['refill: null', 'audit: null', 'reviewQueue:']) assert.ok(handler.includes(key), key);
    for (const key of ['inserted', 'duplicates', 'solverRejected', 'reviewed']) assert.match(phaseV, new RegExp(`\\b${key}\\b`));
    for (const key of ['attempted', 'verified', 'failed', 'inconclusive']) assert.match(phaseD, new RegExp(`\\b${key}: 0`));
});

test('the new code keeps the platform rules', () => {
    for (const [name, src] of [['cron', cron], ['solver', solverSource], ['writer', writerSource]]) {
        assert.doesNotMatch(src, /\.single\(\)/, `${name} uses .single()`);
        assert.doesNotMatch(src, /\bbots?\b/i, `${name} calls players bots`);
    }
    assert.match(solverSource + writerSource, /^[\x09\x0A\x0D\x20-\x7E]*$/, 'the modules are plain ASCII (no emoji)');
    assert.match(cron, /from '\.\.\/\.\.\/\.\.\/src\/lib\/supabaseServerClient'/);
    assert.doesNotMatch(cron, /@supabase\/supabase-js/);
});

test('a scheduled run writes no model questions; only an explicit operator batch does', () => {
    // The scheduled cron calls the bare path. Model questions need a person's full review
    // to be served, so writing them on a schedule only grew an unreviewed backlog (3,302 by
    // 2026-12-01). Generation must stay opt-in through ?generate=N.
    assert.match(cron, /const modelGenerationRequested = typeof req\.query\.generate === 'string'/);
    assert.match(cron, /const skipGeneration = !modelGenerationRequested\s*\n?\s*\|\|/);
    const vercel = JSON.parse(read('vercel.json'));
    const job = (vercel.crons || []).find(c => c.path.startsWith('/api/cron/generate-trivia'));
    assert.ok(job, 'the generate-trivia cron is scheduled');
    assert.ok(!/[?&]generate=/.test(job.path), 'the scheduled path must not request model generation');
});
