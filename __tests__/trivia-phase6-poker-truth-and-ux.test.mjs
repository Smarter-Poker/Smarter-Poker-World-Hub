/**
 * TRIVIA PHASE 6 — POKER HAND-TRUTH EVALUATOR, VALIDATOR PARITY & UX POLISH GUARD SUITE
 *
 * Permanently locks every Phase 6 guarantee with real runtime + source assertions:
 *  (1) Deterministic poker hand-truth evaluator (`src/lib/trivia/pokerHandTruthEvaluator.mjs`):
 *      - Rejects 10♠ 10♥ on Q♥ 7♠ 5♠ claimed as "overpair"; accepts K♠ K♥ on Q♥ 7♠ 5♠
 *      - Rejects fake flush draw (3 spades); accepts real 4-card flush draw
 *      - Rejects fake OESD (gutshot / no draw); accepts real 8-out OESD (9♥ 8♥ on 7♣ 6♦ 2♠)
 *      - Rejects duplicate Unicode/ASCII dealt card (K♥ in hand + flop; duplicate board card)
 *      - Rejects SB GTO donk-bet on dry K♥ T♦ 4♣ vs BTN open
 *  (2) Synchronized ESM (`src/lib/triviaValidator.js`) === CJS (`scripts/trivia-qa-validator.js`)
 *      synchronous parity for `MATH-06`, `LOGIC-08`, and `LOGIC-16`
 *  (3) Tier-2 audit migration `20261128191500_trivia_deep_poker_evaluator_audit.sql`
 *      canonical safety template, zero DDL/deletes, + `installed-after-baseline.json` SHA-256 parity
 *  (4) Single unified Club Arena 3D Metallic Summary Card in `TriviaResult.jsx` + `[mode].js`
 *      (ZERO double-stacked results cards, ZERO visible raw UUID/hash receipt labels)
 *  (5) `TriviaConsoleDialog.jsx` `preventScroll: true` + `scrollTop = 0` top-of-modal focus fix
 *  (6) `GTOScenarioDisplay.jsx` compact default drawers (Explanation + EV Analysis open;
 *      GTO Approach, Range And Frequency Mix, Alternate Line(s) collapsed by default)
 *  (7) `titleCase.js` canonical poker brand & acronym casing (`PokerStars`, `UltimateBet`,
 *      `GGPoker`, `WSOP`, `GTO`, `ICM`, etc.)
 *  (8) `endless.js` & `survival-game.js` `isPaused` guard (`gameState === 'playing'`) +
 *      crisp vector cards & Millionaire audio/haptics wiring across all 4 challenge modes
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { parse } from '@babel/parser';

import { evaluatePokerQuestionTruth } from '../src/lib/trivia/pokerHandTruthEvaluator.mjs';
import { validateQuestion as validateQuestionEsm } from '../src/lib/triviaValidator.js';
import { POKER_BRAND_CASING, toTitleCase } from '../src/lib/trivia/titleCase.js';
import { declaredObjects } from '../scripts/ci/check-migrations-applied.mjs';

const require = createRequire(import.meta.url);
const { validateQuestion: validateQuestionCjs } = require('../scripts/trivia-qa-validator.js');
const {
    analyzeMigrationFile,
    checksumSql,
    parseCanonicalMigrationName,
    planMigrationTransactions,
} = require('../scripts/lib/sql-transaction-control.js');

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function assertSyncParityReject(q, expectedCodePattern, label) {
    const esm = validateQuestionEsm(q);
    const cjs = validateQuestionCjs(q);
    assert.equal(esm && typeof esm.then, 'undefined', `ESM validateQuestion must stay synchronous (${label})`);
    assert.equal(cjs && typeof cjs.then, 'undefined', `CJS validateQuestion must stay synchronous (${label})`);
    assert.equal(esm.valid, false, `ESM validator must reject: ${label}`);
    assert.equal(cjs.valid, false, `CJS validator must reject: ${label}`);
    assert.ok(
        esm.errors.some((e) => expectedCodePattern.test(e)),
        `ESM errors must match ${expectedCodePattern} for ${label}; got: ${esm.errors.join(' | ')}`,
    );
    assert.ok(
        cjs.errors.some((e) => expectedCodePattern.test(e)),
        `CJS errors must match ${expectedCodePattern} for ${label}; got: ${cjs.errors.join(' | ')}`,
    );
}

function assertSyncParityAccept(q, label) {
    const esm = validateQuestionEsm(q);
    const cjs = validateQuestionCjs(q);
    assert.equal(esm && typeof esm.then, 'undefined', `ESM validateQuestion must stay synchronous (${label})`);
    assert.equal(cjs && typeof cjs.then, 'undefined', `CJS validateQuestion must stay synchronous (${label})`);
    assert.equal(esm.valid, true, `ESM validator must accept ${label}; errors: ${esm.errors.join(' | ')}`);
    assert.equal(cjs.valid, true, `CJS validator must accept ${label}; errors: ${cjs.errors.join(' | ')}`);
}

// ── (1) Deterministic Poker Hand-Truth Evaluator Runtime Suite ───────────────

test('(1) pokerHandTruthEvaluator.mjs deterministically verifies overpair, flush draw, OESD, duplicate cards, and dry-board OOP donk bets', () => {
    // 1a. Rejects 10♠ 10♥ on Q♥ 7♠ 5♠ claimed as "overpair"
    const falseOverpair = {
        category: 'gto_scenarios',
        difficulty: 'medium',
        question: 'Cash game 100BB effective. You open on the Button with 10♠ 10♥ and Big Blind calls. Flop is Q♥ 7♠ 5♠ and villain checks. Should you check back your overpair?',
        options: [
            'Check back your overpair for pot control',
            'Bet 33% pot as a small range continuation bet',
            'Bet 75% pot for thin value',
            'Fold to any turn lead',
        ],
        correct_index: 1,
        explanation: 'Betting 33% pot extracts value from 7x, 5x, and draws while protecting your equity on Q♥ 7♠ 5♠.',
    };
    const falseOverpairRes = evaluatePokerQuestionTruth(falseOverpair);
    assert.equal(falseOverpairRes.valid, false, 'TT on Q 7 5 claimed as overpair must be rejected');
    assert.ok(
        falseOverpairRes.defects.some((d) => /MADE_HAND_OVERPAIR/i.test(d)),
        `Expected MADE_HAND_OVERPAIR defect; got: ${falseOverpairRes.defects.join(' | ')}`,
    );

    // 1b. Accepts K♠ K♥ on Q♥ 7♠ 5♠ claimed as "overpair"
    const trueOverpair = {
        category: 'gto_scenarios',
        difficulty: 'medium',
        question: 'Cash game 100BB effective. You open on the Button with K♠ K♥ and Big Blind calls. Flop is Q♥ 7♠ 5♠ and villain checks. What is the best play with your overpair?',
        options: [
            'Bet 66% pot for value and protection with your overpair',
            'Open-fold the flop to avoid a flush',
            'Check back 100% and fold any turn bet',
            'Min-bet 1BB to induce a bluff',
        ],
        correct_index: 0,
        explanation: 'K♠ K♥ is a strong overpair on Q♥ 7♠ 5♠ that gets value from Qx and flush draws while charging draws.',
    };
    const trueOverpairRes = evaluatePokerQuestionTruth(trueOverpair);
    assert.equal(
        trueOverpairRes.valid,
        true,
        `KK on Q 7 5 must be accepted as a real overpair; got defects: ${trueOverpairRes.defects.join(' | ')}`,
    );

    // 1c. Rejects fake flush draw (only 3 spades across hero + board)
    const fakeFlushDraw = {
        category: 'cash_game_situations',
        difficulty: 'medium',
        question: 'Cash game 100BB effective. You open on the Button with A♠ J♥ and Big Blind calls. Flop is K♠ 7♠ 2♦ and villain checks. Should you semi-bluff your flush draw?',
        options: [
            'Bet 50% pot as a semi-bluff with your flush draw',
            'Check back with ace high',
            'Shove all-in for 97BB',
            'Fold to a check',
        ],
        correct_index: 0,
        explanation: 'Betting builds the pot with your flush draw and backdoor broadway equity.',
    };
    const fakeFlushRes = evaluatePokerQuestionTruth(fakeFlushDraw);
    assert.equal(fakeFlushRes.valid, false, 'Only 3 spades (A♠ + K♠ 7♠) is NOT a flush draw');
    assert.ok(
        fakeFlushRes.defects.some((d) => /DRAW_FLUSH/i.test(d)),
        `Expected DRAW_FLUSH defect; got: ${fakeFlushRes.defects.join(' | ')}`,
    );

    // 1d. Accepts real 4-card flush draw (A♠ J♠ on K♠ 7♠ 2♦)
    const realFlushDraw = {
        category: 'cash_game_situations',
        difficulty: 'medium',
        question: 'Cash game 100BB effective. You open on the Button with A♠ J♠ and Big Blind calls. Flop is K♠ 7♠ 2♦ and villain checks. What is the best play with your nut flush draw?',
        options: [
            'Bet 50% pot to build the pot with your nut flush draw',
            'Fold immediately to avoid variance',
            'Open-limp the turn',
            'Raise your own check',
        ],
        correct_index: 0,
        explanation: 'With A♠ J♠ on K♠ 7♠ 2♦ you hold the nut flush draw with 9 flush outs and strong playability.',
    };
    const realFlushRes = evaluatePokerQuestionTruth(realFlushDraw);
    assert.equal(
        realFlushRes.valid,
        true,
        `A♠ J♠ on K♠ 7♠ 2♦ must be accepted as a valid nut flush draw; got defects: ${realFlushRes.defects.join(' | ')}`,
    );

    // 1e. Rejects fake OESD (gutshot only: J♥ T♥ on K♣ 8♦ 2♠ has 4 straight outs, not 8)
    const fakeOesd = {
        category: 'cash_game_situations',
        difficulty: 'medium',
        question: 'Cash game 100BB effective. Cutoff opens to 2.5BB and you call on the Button with J♥ T♥. Flop is K♣ 8♦ 2♠ and Cutoff bets 33% pot. How should you play your open-ended straight draw?',
        options: [
            'Call with your open-ended straight draw in position',
            'Fold immediately on the flop',
            'Shove all-in for 97BB',
            'Check back after facing a bet',
        ],
        correct_index: 0,
        explanation: 'Calling in position lets you realize your open-ended straight draw equity.',
    };
    const fakeOesdRes = evaluatePokerQuestionTruth(fakeOesd);
    assert.equal(fakeOesdRes.valid, false, 'J♥ T♥ on K♣ 8♦ 2♠ has no 8-out OESD');
    assert.ok(
        fakeOesdRes.defects.some((d) => /DRAW_OESD/i.test(d)),
        `Expected DRAW_OESD defect; got: ${fakeOesdRes.defects.join(' | ')}`,
    );

    // 1f. Accepts real 8-out OESD (9♥ 8♥ on 7♣ 6♦ 2♠)
    const realOesd = {
        category: 'cash_game_situations',
        difficulty: 'medium',
        question: 'Cash game 100BB effective. Cutoff opens to 2.5BB and you call on the Button with 9♥ 8♥. Flop is 7♣ 6♦ 2♠ and Cutoff bets 33% pot. How should you continue with your open-ended straight draw?',
        options: [
            'Call or raise in position with your 8-out open-ended straight draw',
            'Fold every draw on the flop',
            'Shove all-in for 100BB over a 2BB bet',
            'Check back after villain bets',
        ],
        correct_index: 0,
        explanation: 'With 9♥ 8♥ on 7♣ 6♦ 2♠ you have a true 8-out open-ended straight draw plus backdoor hearts.',
    };
    const realOesdRes = evaluatePokerQuestionTruth(realOesd);
    assert.equal(
        realOesdRes.valid,
        true,
        `9♥ 8♥ on 7♣ 6♦ 2♠ must be accepted as a real 8-out OESD; got defects: ${realOesdRes.defects.join(' | ')}`,
    );

    // 1g. Rejects duplicate Unicode/ASCII dealt card (K♥ in hand AND flop)
    const dupCardUnicode = {
        category: 'gto_scenarios',
        difficulty: 'medium',
        question: 'Cash game 100BB effective. You open on the Button with K♥ Q♦ and Big Blind calls. Flop is K♥ 8♠ 3♣ and villain checks. What is the optimal continuation bet sizing?',
        options: [
            'Bet 33% pot on this dry King-high flop',
            'Fold top pair to a check',
            'Shove 97BB into a 5BB pot',
            'Check-call from the Button',
        ],
        correct_index: 0,
        explanation: 'Top pair with a strong kicker plays well as a frequent small continuation bet.',
    };
    const dupRes = evaluatePokerQuestionTruth(dupCardUnicode);
    assert.equal(dupRes.valid, false, 'Duplicate K♥ in hero hand and flop must be rejected');
    assert.ok(
        dupRes.defects.some((d) => /DUP_CARD/i.test(d)),
        `Expected DUP_CARD defect; got: ${dupRes.defects.join(' | ')}`,
    );

    // 1h. Rejects SB GTO donk-bet on dry K♥ T♦ 4♣ vs BTN open
    const dryDonkBet = {
        category: 'gto_scenarios',
        difficulty: 'hard',
        question: 'Cash game 100BB effective. Button opens to 2.5BB and you call in the Small Blind with K♠ J♠. Flop is K♥ T♦ 4♣. What is the solver-approved GTO play first to act?',
        options: [
            'Donk bet 33% pot immediately into the Button',
            'Check your entire range to the Button preflop raiser',
            'Open-fold top pair before any bet',
            'Shove all-in for 97.5BB',
        ],
        correct_index: 0,
        explanation: 'Donk betting small leads out for value against the Button.',
    };
    const dryDonkRes = evaluatePokerQuestionTruth(dryDonkBet);
    assert.equal(dryDonkRes.valid, false, 'SB GTO donk-bet on dry K♥ T♦ 4♣ vs BTN open must be rejected');
    assert.ok(
        dryDonkRes.defects.some((d) => /GTO_DRY_DONK_BET/i.test(d)),
        `Expected GTO_DRY_DONK_BET defect; got: ${dryDonkRes.defects.join(' | ')}`,
    );
});

// ── (2) ESM === CJS Validator Parity for MATH-06, LOGIC-08, LOGIC-16 ───────

test('(2) ESM (triviaValidator.js) and CJS (trivia-qa-validator.js) maintain 100% synchronous parity on MATH-06, LOGIC-08, and LOGIC-16', () => {
    // Reject: false overpair (MATH-06)
    assertSyncParityReject(
        {
            category: 'gto_scenarios',
            difficulty: 'medium',
            question: 'Cash game 100BB effective. You open on the Button with 10♠ 10♥ and Big Blind calls. Flop is Q♥ 7♠ 5♠ and Big Blind checks. Should you bet your overpair?',
            options: [
                'Bet 33% pot with your overpair',
                'Check back for pot control',
                'Bet 75% pot for value',
                'Fold to a check',
            ],
            correct_index: 0,
            explanation: 'Betting small protects your overpair against overcards and draws on Q♥ 7♠ 5♠.',
        },
        /MATH-06/i,
        'MATH-06 false overpair TT on Q 7 5',
    );

    // Accept: real overpair K♠ K♥ on Q♥ 7♠ 5♠
    assertSyncParityAccept(
        {
            category: 'gto_scenarios',
            difficulty: 'medium',
            question: 'Cash game 100BB effective. You open on the Button with K♠ K♥ and Big Blind calls. Flop is Q♥ 7♠ 5♠ and Big Blind checks. What is the best play with your overpair?',
            options: [
                'Bet 66% pot for value and protection',
                'Check back and fold to any turn bet',
                'Open-fold on the flop',
                'Min-bet 1BB with your entire range',
            ],
            correct_index: 0,
            explanation: 'K♠ K♥ is a strong overpair on Q♥ 7♠ 5♠ that extracts value from Qx hands and charges flush draws.',
        },
        'real overpair KK on Q 7 5',
    );

    // Reject: fake flush draw (MATH-06)
    assertSyncParityReject(
        {
            category: 'cash_game_situations',
            difficulty: 'medium',
            question: 'Cash game 100BB effective. You open on the Button with A♠ J♥ and Big Blind calls. Flop is K♠ 7♠ 2♦ and Big Blind checks. How should you play your flush draw?',
            options: [
                'Bet 50% pot as a semi-bluff with your flush draw',
                'Check back ace high',
                'Overbet 200% pot',
                'Fold on the flop',
            ],
            correct_index: 0,
            explanation: 'Semi-bluffing your flush draw builds the pot and applies pressure on Big Blind.',
        },
        /MATH-06/i,
        'MATH-06 fake flush draw (3 spades)',
    );

    // Accept: real 4-card flush draw
    assertSyncParityAccept(
        {
            category: 'cash_game_situations',
            difficulty: 'medium',
            question: 'Cash game 100BB effective. You open on the Button with A♠ J♠ and Big Blind calls. Flop is K♠ 7♠ 2♦ and Big Blind checks. How should you play your nut flush draw?',
            options: [
                'Bet 50% pot to build the pot with your nut flush draw',
                'Fold immediately on the flop',
                'Check back and fold every turn',
                'Shove all-in for 97BB into 5BB',
            ],
            correct_index: 0,
            explanation: 'A♠ J♠ holds the nut flush draw on K♠ 7♠ 2♦ with 9 flush outs and strong playability across turns.',
        },
        'real 4-card nut flush draw',
    );

    // Reject: fake OESD (MATH-06)
    assertSyncParityReject(
        {
            category: 'cash_game_situations',
            difficulty: 'medium',
            question: 'Cash game 100BB effective. Cutoff opens to 2.5BB and you call on the Button with J♥ T♥. Flop is K♣ 8♦ 2♠ and Cutoff bets 33% pot. How should you play your open-ended straight draw?',
            options: [
                'Call in position with your open-ended straight draw',
                'Fold immediately on the flop',
                'Shove all-in for 97BB',
                'Min-raise to 3BB',
            ],
            correct_index: 0,
            explanation: 'Calling in position realizes your open-ended straight draw equity cleanly.',
        },
        /MATH-06/i,
        'MATH-06 fake OESD',
    );

    // Accept: real 8-out OESD (9♥ 8♥ on 7♣ 6♦ 2♠)
    assertSyncParityAccept(
        {
            category: 'cash_game_situations',
            difficulty: 'medium',
            question: 'Cash game 100BB effective. You open on the Button with 9♥ 8♥ and Big Blind calls. Flop is 7♣ 6♦ 2♠ and Big Blind checks. What is the best play with your open-ended straight draw?',
            options: [
                'Bet 50% pot as a semi-bluff with your 8-out open-ended straight draw',
                'Fold immediately to a check',
                'Shove all-in for 97BB into 5.5BB',
                'Check back and fold every turn card',
            ],
            correct_index: 0,
            explanation: 'With 9♥ 8♥ on 7♣ 6♦ 2♠ you have a genuine 8-out open-ended straight draw plus backdoor heart equity.',
        },
        'real 8-out OESD 9h8h on 7c6d2s',
    );

    // Reject: duplicate Unicode dealt card (LOGIC-08)
    assertSyncParityReject(
        {
            category: 'gto_scenarios',
            difficulty: 'medium',
            question: 'Cash game 100BB effective. You open on the Button with K♥ Q♦ and Big Blind calls. Flop is K♥ 8♠ 3♣ and Big Blind checks. What is the best continuation bet sizing?',
            options: [
                'Bet 33% pot on this dry King-high flop',
                'Open-fold top pair',
                'Shove 97BB into a 5BB pot',
                'Bet 200% pot immediately',
            ],
            correct_index: 0,
            explanation: 'A small 33% pot continuation bet extracts value from worse hands and denies equity cleanly.',
        },
        /LOGIC-08/i,
        'LOGIC-08 duplicate Unicode K♥ in hand and flop',
    );

    // Reject: SB GTO donk-bet on dry K♥ T♦ 4♣ vs BTN open (LOGIC-16)
    assertSyncParityReject(
        {
            category: 'gto_scenarios',
            difficulty: 'hard',
            question: 'Cash game 100BB effective. Button opens to 2.5BB and you call in the Small Blind with K♠ J♠. Flop is K♥ T♦ 4♣. What is the optimal GTO play first to act?',
            options: [
                'Donk bet 33% pot immediately into the Button',
                'Check to the Button preflop raiser',
                'Open-fold top pair before facing a bet',
                'Shove all-in for 97.5BB',
            ],
            correct_index: 0,
            explanation: 'Donk betting small leads out for thin value against the Button range.',
        },
        /LOGIC-16/i,
        'LOGIC-16 SB GTO donk-bet on dry K♥ T♦ 4♣ vs BTN open',
    );
});

// ── (3) Migration 20261128191500 Safety Template + SHA-256 Registry ────────

test('(3) Migration 20261128191500 satisfies Tier-2 safety template and matches installed-after-baseline.json SHA-256', () => {
    const migrationName = '20261128191500_trivia_deep_poker_evaluator_audit.sql';
    const migrationRel = path.join('supabase', 'migrations', migrationName);
    const migrationPath = path.join(ROOT, migrationRel);
    const sql = fs.readFileSync(migrationPath, 'utf8');
    const executableSql = sql.replace(/--[^\n]*/g, '');

    const identity = parseCanonicalMigrationName(migrationName);
    assert.equal(identity.version, '20261128191500');

    const candidate = Object.freeze({
        filePath: migrationPath,
        name: migrationName,
        version: identity.version,
        checksum: checksumSql(sql),
        sql,
    });
    const analysis = analyzeMigrationFile(candidate);
    assert.equal(analysis.checkpoints, 1);
    assert.deepEqual(analysis.transactionStatements, ['BEGIN', 'COMMIT']);
    assert.equal(analysis.prohibitedStatements.length, 0);
    assert.equal(
        planMigrationTransactions([candidate]).mode,
        'migration-authored committed checkpoints (ambiguity journal required)',
    );

    // Tier-2 header + safety checks + zero DDL/deletes
    assert.match(sql, /^--\s+TIER:\s+2\b/m);
    assert.match(sql, /^--\s+AUTHOR:/m);
    assert.match(sql, /^--\s+AFFECTS:\s+public\.trivia_questions/m);
    assert.match(sql, /^--\s+IRREVERSIBLE:/m);
    assert.match(sql, /^--\s+WHY:/m);
    assert.match(sql, /^--\s+HOW:/m);
    assert.match(sql, /^--\s+PROOF:/m);
    assert.match(sql, /pre-flight failed:/i);
    assert.match(sql, /post-apply assertion failed:/i);
    assert.match(sql, /^--\s+ROLLBACK\b/m);

    assert.deepEqual(declaredObjects(sql), { fns: [], tables: [], columns: [] });
    assert.doesNotMatch(executableSql, /\b(CREATE|ALTER|DROP|TRUNCATE|DELETE\s+FROM)\b/i);
    assert.match(executableSql, /quality_score\s*=\s*4/);
    assert.match(executableSql, /daily_date\s*=\s*NULL/i);
    assert.match(executableSql, /demoted_prior_quality_score/);
    assert.match(executableSql, /trivia_eligible_questions_serving_v1/);

    // Verify exact SHA-256 entry in supabase/history/installed-after-baseline.json
    const actualSha256 = crypto.createHash('sha256').update(fs.readFileSync(migrationPath)).digest('hex');
    const baseline = JSON.parse(read('supabase/history/installed-after-baseline.json'));
    const entry = (baseline.files || []).find((e) => e.path === migrationRel);
    assert.ok(entry, `${migrationRel} must be recorded in supabase/history/installed-after-baseline.json`);
    assert.equal(entry.installedVersion, '20261128191500');
    assert.equal(entry.installedName, 'trivia_deep_poker_evaluator_audit');
    assert.equal(entry.sha256, actualSha256, 'installed-after-baseline.json sha256 must match migration bytes exactly');
});

// ── (4) Single Unified Club Arena 3D Metallic Summary Card ─────────────────

test('(4) Unified Club Arena 3D Metallic Summary Card in TriviaResult.jsx + [mode].js with zero double-stacked cards and zero raw receipt labels', () => {
    const resultSrc = read('src/components/trivia/TriviaResult.jsx');
    const summaryCardSrc = read('src/components/trivia/TriviaResultSummaryCard.jsx');
    const modeSrc = read('pages/hub/trivia/[mode].js');

    assert.doesNotThrow(() => parse(resultSrc, { sourceType: 'module', plugins: ['jsx'] }));
    assert.doesNotThrow(() => parse(summaryCardSrc, { sourceType: 'module', plugins: ['jsx'] }));
    assert.doesNotThrow(() => parse(modeSrc, { sourceType: 'module', plugins: ['jsx'] }));

    // TriviaResult renders TriviaResultSummaryCard as its primary single card
    assert.match(resultSrc, /import TriviaResultSummaryCard from '\.\/TriviaResultSummaryCard'/);
    assert.match(resultSrc, /<TriviaResultSummaryCard[\s\S]*?sessionId=\{settledSessionId\}[\s\S]*?resultHash=\{settled !== false \? resultHash : null\}/);
    assert.match(summaryCardSrc, /data-trivia-summary-card="metallic-3d"/);
    assert.match(summaryCardSrc, /data-session-id=\{sessionId \|\| undefined\}/);
    assert.match(summaryCardSrc, /data-result-hash=\{resultHash \|\| undefined\}/);

    // ZERO visible raw UUID/hash receipt labels in TriviaResult and TriviaResultSummaryCard
    const rawReceiptPattern = /Run Receipt|Settlement Reference|Score Record|Settlement Request|Result Hash/;
    assert.doesNotMatch(resultSrc, rawReceiptPattern, 'TriviaResult.jsx must never expose raw receipt/hash labels');
    assert.doesNotMatch(summaryCardSrc, rawReceiptPattern, 'TriviaResultSummaryCard.jsx must never expose raw receipt/hash labels');

    // [mode].js passes authoritative metadata into ONE <TriviaResult> and never renders a second stacked receipt card
    assert.match(
        modeSrc,
        /<TriviaResult[\s\S]*?sessionId=\{result\.sessionId\}[\s\S]*?resultHash=\{result\.receipt\?\.resultHash\}[\s\S]*?voidedCount=\{result\.voidedCount\}[\s\S]*?verifiedLabel=\{result\.settlementReplayed \? 'Synced' : 'Verified'\}/,
    );
    assert.doesNotMatch(modeSrc, /<DailySettlementReceipt\b/, '[mode].js must not stack <DailySettlementReceipt> under <TriviaResult>');
    assert.doesNotMatch(modeSrc, /<Phase9SettlementReceipt\b/, '[mode].js must not stack <Phase9SettlementReceipt> under <TriviaResult>');
});

// ── (5) TriviaConsoleDialog preventScroll Focus Fix ────────────────────────

test('(5) TriviaConsoleDialog.jsx resets scrollTop = 0 on open and focuses its last control with preventScroll: true', () => {
    const dialogSrc = read('src/components/trivia/console/TriviaConsoleDialog.jsx');
    assert.doesNotThrow(() => parse(dialogSrc, { sourceType: 'module', plugins: ['jsx'] }));

    assert.match(dialogSrc, /backdropRef\s*=\s*useRef\(null\)/);
    assert.match(dialogSrc, /if\s*\(backdrop\)\s*backdrop\.scrollTop\s*=\s*0/);
    assert.match(dialogSrc, /if\s*\(dialog\)\s*dialog\.scrollTop\s*=\s*0/);
    // 2026-11-30: #3388 focused the container, which broke the keyboard
    // contract (the primary action, e.g. Close Help, takes focus on open) and
    // the Chromium and WebKit footer contract e2e. The last control is focused
    // again, without scrolling, so the top of a tall modal stays in view.
    assert.match(dialogSrc, /\(nodes\[nodes\.length - 1\] \|\| dialog\)\?\.focus\(\{\s*preventScroll:\s*true\s*\}\)/);
    assert.doesNotMatch(
        dialogSrc,
        /nodes\[nodes\.length\s*-\s*1\][^;]*\.focus\(\)/,
        'TriviaConsoleDialog must not scroll mobile modals down to the last button on open',
    );
});

// ── (6) GTOScenarioDisplay Compact Default Drawers ─────────────────────────

test('(6) GTOScenarioDisplay.jsx keeps Explanation & EV Analysis open and collapses secondary deep-dive drawers by default', () => {
    const gtoSrc = read('src/components/trivia/GTOScenarioDisplay.jsx');
    assert.doesNotThrow(() => parse(gtoSrc, { sourceType: 'module', plugins: ['jsx'] }));

    assert.match(gtoSrc, /<CollapsibleSection\s+title="Explanation"\s+defaultOpen=\{true\}/);
    assert.match(gtoSrc, /<CollapsibleSection\s+title="EV Analysis"\s+defaultOpen=\{true\}/);
    assert.match(gtoSrc, /<CollapsibleSection\s+title="GTO Approach"\s+defaultOpen=\{false\}/);
    assert.match(gtoSrc, /<CollapsibleSection\s+title="Range And Frequency Mix"\s+defaultOpen=\{false\}/);
    assert.match(gtoSrc, /<CollapsibleSection[\s\S]*?Alternate[\s\S]*?defaultOpen=\{false\}/);
    assert.match(gtoSrc, /aria-expanded=\{isOpen\}/);
});

// ── (7) titleCase.js Canonical Poker Brand & Acronym Casing ────────────────

test('(7) titleCase.js preserves canonical poker brand names and acronyms across arbitrary input casing', () => {
    assert.equal(POKER_BRAND_CASING.pokerstars, 'PokerStars');
    assert.equal(POKER_BRAND_CASING.ultimatebet, 'UltimateBet');
    assert.equal(POKER_BRAND_CASING.ggpoker, 'GGPoker');

    assert.equal(
        toTitleCase('pokerstars and ultimatebet competed with ggpoker and partypoker'),
        'PokerStars And UltimateBet Competed With GGPoker And PartyPoker',
    );
    assert.equal(
        toTitleCase('watch pokergo, clubwpt, 888poker, and smarter.poker coverage'),
        'Watch PokerGO, ClubWPT, 888poker, And Smarter.Poker Coverage',
    );
    assert.equal(
        toTitleCase('wsop, wpt, ept, pca, lapt, and napt gto icm ev spr mdf oesd'),
        'WSOP, WPT, EPT, PCA, LAPT, And NAPT GTO ICM EV SPR MDF OESD',
    );
    assert.equal(
        toTitleCase('nlh plo mtt sng hud vpip pfr vip bb sb btn co hj mp utg'),
        'NLH PLO MTT SNG HUD VPIP PFR VIP BB SB BTN CO HJ MP UTG',
    );
    assert.equal(
        toTitleCase("pokerstars's wsop main event"),
        "PokerStars's WSOP Main Event",
    );
});

// ── (8) Challenge Mode isPaused Guard + Crisp Cards + Millionaire Audio ────

test('(8) Challenge modes guard isPaused to playing state and wire crisp vector cards + Millionaire audio & haptics', () => {
    // 8a. endless.js & survival-game.js guard isPaused strictly to gameState === 'playing'
    for (const rel of ['pages/hub/trivia/endless.js', 'pages/hub/trivia/survival-game.js']) {
        const src = read(rel);
        assert.doesNotThrow(() => parse(src, { sourceType: 'module', plugins: ['jsx'] }), `${rel} parses`);
        assert.match(
            src,
            /if\s*\(document\.hidden\s*&&\s*gameState === 'playing'\s*&&\s*timer\.isTimerRunning\)\s*setIsPaused\(true\)/,
            `${rel} visibilitychange must only pause when gameState === 'playing'`,
        );
        const playingGuardMatches = src.match(/gameState === 'playing'\s*&&\s*isPaused/g) || [];
        assert.ok(
            playingGuardMatches.length >= 2,
            `${rel} must guard both stateLabel and primaryAction with gameState === 'playing' && isPaused (found ${playingGuardMatches.length})`,
        );
    }

    // 8b. Crisp vector card rendering across all 4 challenge modes
    for (const rel of [
        'pages/hub/trivia/endless.js',
        'pages/hub/trivia/survival-game.js',
        'pages/hub/trivia/mixed.js',
    ]) {
        const src = read(rel);
        assert.match(src, /<TriviaCardText\b[\s\S]*?structured/, `${rel} must render questions with <TriviaCardText structured />`);
        assert.match(src, /<TriviaAnswerOption\b/, `${rel} must render options with <TriviaAnswerOption>`);
        assert.match(src, /<TriviaCardText[\s\S]*?cardStyle="mini"/, `${rel} must render explanations with mini vector cards`);
    }
    assert.match(
        read('pages/hub/trivia/survival-game.js'),
        /cardStyle=\{isCardOnlyHandOption\(/,
        'survival-game.js missed review must size card-only answers with isCardOnlyHandOption',
    );
    const timeAttackGameSrc = read('src/components/trivia/TimeAttackGame.jsx');
    assert.match(timeAttackGameSrc, /<TriviaCardText\b[\s\S]*?structured/, 'TimeAttackGame.jsx must render questions with <TriviaCardText structured />');
    assert.match(timeAttackGameSrc, /<TriviaAnswerOption\b/, 'TimeAttackGame.jsx must render options with <TriviaAnswerOption>');

    // 8c. Millionaire audio & haptics across all 4 challenge pages
    for (const rel of [
        'pages/hub/trivia/endless.js',
        'pages/hub/trivia/survival-game.js',
        'pages/hub/trivia/mixed.js',
        'pages/hub/trivia/time-attack.js',
    ]) {
        const src = read(rel);
        assert.match(src, /triviaAudio\.finalAnswerLock\(\)/, `${rel} must wire triviaAudio.finalAnswerLock()`);
        assert.match(src, /triviaAudio\.dramaticRevealCorrect\(/, `${rel} must wire triviaAudio.dramaticRevealCorrect()`);
        assert.match(src, /triviaAudio\.dramaticRevealWrong\(\)/, `${rel} must wire triviaAudio.dramaticRevealWrong()`);
        assert.match(src, /triggerTriviaHaptic\(/, `${rel} must wire triggerTriviaHaptic()`);
    }
});
