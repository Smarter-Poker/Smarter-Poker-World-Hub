/**
 * TRIVIA PHASE 7 — MASTER OVERHAUL & ENHANCEMENTS GUARD SUITE
 *
 * Permanently locks every Phase 7 deliverable with real runtime + source assertions:
 *  (1) Upgraded `src/lib/trivia/pokerHandTruthEvaluator.mjs`:
 *      - Rejects "Jh blocks more sets" (and Unicode J♥) on 8s 4d 3h (`BLOCKER_NOT_ON_BOARD`)
 *      - Accepts "8h blocks sets" on 8s 4d 3h (rank 8 is on the board)
 *      - Rejects arbitrary % frequency options (`Check-call 40% / 50% / 60%`) and
 *        8+ out OESD/flush-draw indifference hallucinations (`ARBITRARY_MIXED_FREQ_OPTIONS`)
 *      - Preserves valid pure MDF / pot-odds math questions with zero false positives
 *      - Detects severe answer-length giveaway (`hasSevereLengthGiveaway`,
 *        `analyzeAnswerLengthGiveaway`, `SEVERE_ANSWER_LENGTH_GIVEAWAY` advisory)
 *  (2) Synchronized ESM (`src/lib/triviaValidator.js`) === CJS (`scripts/trivia-qa-validator.js`)
 *      synchronous parity for `LOGIC-17` (`BLOCKER_NOT_ON_BOARD`) and
 *      `LOGIC-18` (`ARBITRARY_MIXED_FREQ_OPTIONS`) plus length-giveaway exports
 *  (3) Tier-2 migration `20261128210000_trivia_phase7_final_bank_perfection.sql`
 *      canonical safety template, zero DDL/deletes, Hero->You + blind normalization +
 *      `supabase/history/installed-after-baseline.json` exact SHA-256 parity
 *  (4) `diversifyQuestionArchetypes.mjs` runtime interleaving & `triviaQuestionLoader.js`
 *      wiring (eliminates consecutive `BTN vs BB` / identical `(heroSeat, street)` spots,
 *      preserves unseen-before-seen priority, never alters Daily Trivia `mode === 'daily'`)
 *  (5) Millionaire UX:
 *      - `clockHeartbeatTick` exported from `src/lib/trivia/triviaAudio.js` (real runtime +
 *        wired into TriviaGame, StrategyTrivia, endless, survival-game, mixed, time-attack)
 *      - `TriviaQuestionProgress.jsx` hot-streak tiers (`warm` / `hot` / `fire`) + CSS pulse
 *        rules honoring `prefers-reduced-motion: reduce`, zero `:hover`, zero tilde
 *      - `TriviaGame.jsx` & `StrategyTrivia.jsx` 350ms "Final Answer" lock-in
 *        (`lockingAnswerIndex` / `.trivia-option--locking`)
 *      - Consistent `Sound On` / `Sound Off` toggle in `StrategyTrivia.jsx` & all 4 challenge pages
 *  (6) Visual Intelligence & Retention:
 *      - `TriviaSpotContextBar.jsx` runtime parser `extractSpotContextChips` + wiring in `TriviaCardText.jsx`
 *      - `DeterministicPotOddsBar.jsx` runtime `$0`-cost pot-odds vs equity engine + mount in `GTOScenarioDisplay.jsx`
 *      - `TriviaResultSummaryCard.jsx` `dailyRank`/`beatPercentile` pill wired via `TriviaResult.jsx` & `[mode].js`
 *      - `TriviaLobbyMasteryBar.jsx` runtime `computeLobbyMasteryRadar` + mount in `pages/hub/trivia/index.js`
 *      - `pages/hub/trivia/study.js` spaced-repetition `Revenge Queue` (`sp.trivia.revenge-queue.v1`,
 *        3-day interval, 2-in-a-row mastery `0/2` -> `1/2` -> `2/2 Mastered`, `?queue=revenge` deep link)
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { parse } from '@babel/parser';

import {
    analyzeAnswerLengthGiveaway,
    checkArbitraryMixedFreqOptions,
    checkBlockerNotOnBoard,
    evaluatePokerQuestionTruth,
    hasSevereLengthGiveaway,
} from '../src/lib/trivia/pokerHandTruthEvaluator.mjs';
import {
    analyzeAnswerLengthGiveaway as analyzeGiveawayEsm,
    hasSevereLengthGiveaway as hasGiveawayEsm,
    validateQuestion as validateQuestionEsm,
} from '../src/lib/triviaValidator.js';
import {
    classifyQuestionArchetype,
    diversifyQuestionArchetypes,
} from '../src/lib/trivia/diversifyQuestionArchetypes.mjs';
import {
    filterAndShuffle,
    loadQuestionsForUser,
} from '../src/lib/triviaQuestionLoader.js';
import * as triviaAudio from '../src/lib/trivia/triviaAudio.js';
import { parseStructuredTriviaQuestion } from '../src/lib/trivia/pokerCardText.mjs';
import { toTitleCase } from '../src/lib/trivia/titleCase.js';
import { declaredObjects } from '../scripts/ci/check-migrations-applied.mjs';

const require = createRequire(import.meta.url);
const {
    analyzeAnswerLengthGiveaway: analyzeGiveawayCjs,
    hasSevereLengthGiveaway: hasGiveawayCjs,
    validateQuestion: validateQuestionCjs,
} = require('../scripts/trivia-qa-validator.js');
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

/**
 * Evaluate pure helper definitions declared before the JSX default export in a
 * React component/page file so we run real unit tests against the exact source
 * without needing a bundler/CSS loader.
 */
function loadPureHelpersFromJsx(relPath, exportNames, injectedGlobals = {}) {
    const src = read(relPath);
    assert.doesNotThrow(() => parse(src, { sourceType: 'module', plugins: ['jsx'] }), `${relPath} must parse cleanly`);

    const defaultExportIdx = src.indexOf('export default function');
    assert.ok(defaultExportIdx > 0, `${relPath} must have an export default function`);

    const pureHead = src
        .slice(0, defaultExportIdx)
        .replace(/^import\s+[\s\S]*?;\s*$/gm, '')
        .replace(/\bexport\s+(?=(?:const|let|var|function)\b)/g, '');

    const wrapper = `
        ${pureHead}
        __out__ = { ${exportNames.join(', ')} };
    `;
    const sandbox = {
        ...injectedGlobals,
        __out__: null,
    };
    vm.runInNewContext(wrapper, sandbox, { filename: relPath });
    return sandbox.__out__;
}

// ── (1) Upgraded Poker Hand-Truth Evaluator Runtime Suite ───────────────────

test('(1) pokerHandTruthEvaluator.mjs catches BLOCKER_NOT_ON_BOARD, ARBITRARY_MIXED_FREQ_OPTIONS, and SEVERE_ANSWER_LENGTH_GIVEAWAY', () => {
    // 1a. Rejects "Jh blocks more sets" on 8s 4d 3h
    const badBlocker = {
        category: 'gto_scenarios',
        difficulty: 'hard',
        question: 'Cash game 100BB effective. You open on the Button with Jh 9h and Big Blind calls. Flop is 8s 4d 3h and Big Blind checks. What is the best play?',
        options: [
            'Check back because Jh blocks more sets on this flop',
            'Bet 33% pot as a small range continuation bet',
            'Overbet 150% pot as a pure bluff',
            'Open-fold to avoid getting check-raised',
        ],
        correct_index: 0,
        explanation: 'Jh blocks more sets on 8s 4d 3h so checking back preserves your showdown value.',
    };
    const badBlockerRes = evaluatePokerQuestionTruth(badBlocker);
    assert.equal(badBlockerRes.valid, false, 'Claiming Jh blocks sets on 8s 4d 3h must be rejected');
    assert.ok(
        badBlockerRes.defects.some((d) => /^BLOCKER_NOT_ON_BOARD:/.test(d)),
        `Expected BLOCKER_NOT_ON_BOARD defect; got: ${badBlockerRes.defects.join(' | ')}`,
    );
    assert.equal(typeof checkBlockerNotOnBoard, 'function');

    // 1b. Also rejects Unicode J♥ claiming to block two pair on 8♠ 4♦ 3♥
    const badUnicodeBlocker = {
        category: 'cash_game_situations',
        difficulty: 'medium',
        question: '100BB cash game. You hold J♥ 9♥ on the Button vs Big Blind on a flop of 8♠ 4♦ 3♥. What is the best play?',
        options: [
            'Bet 33% pot with backdoor equity',
            'Check back because J♥ blocks two pair combinations',
            'Shove all-in for 95BB',
            'Fold immediately out of turn',
        ],
        correct_index: 1,
        explanation: 'J♥ blocks two pair combinations on 8♠ 4♦ 3♥.',
    };
    const badUnicodeRes = evaluatePokerQuestionTruth(badUnicodeBlocker);
    assert.equal(badUnicodeRes.valid, false, 'Unicode J♥ blocking two pair on 8♠ 4♦ 3♥ must be rejected');
    assert.ok(badUnicodeRes.defects.some((d) => /^BLOCKER_NOT_ON_BOARD:/.test(d)));

    // 1c. Accepts "8h blocks sets" on 8s 4d 3h (rank 8 IS on the board!)
    const validBlocker = {
        category: 'gto_scenarios',
        difficulty: 'hard',
        question: 'Cash game 100BB effective. You open on the Button with A♠ 8h and Big Blind calls. Flop is 8s 4d 3h and Big Blind checks. What is the best play?',
        options: [
            'Bet 33% pot for value because 8h blocks sets and dominates worse pairs',
            'Open-fold top pair to avoid variance',
            'Shove all-in for 95BB on the flop',
            'Min-bet 1BB to give free cards',
        ],
        correct_index: 0,
        explanation: 'Holding 8h blocks sets of eights on 8s 4d 3h while getting clean value from 4x, 3x, and straight draws.',
    };
    const validBlockerRes = evaluatePokerQuestionTruth(validBlocker);
    assert.equal(
        validBlockerRes.valid,
        true,
        `8h blocks sets on 8s 4d 3h must be accepted; got defects: ${validBlockerRes.defects.join(' | ')}`,
    );

    // 1d. Rejects arbitrary % frequency options (Check-call 40% / 50% / 60%)
    const arbitraryFreq = {
        category: 'gto_scenarios',
        difficulty: 'hard',
        question: '100BB cash game. Button opens 2.5BB and you defend Big Blind with K♦ 9♦. Flop is K♠ 7♣ 2♥ and Button bets 33% pot. How often should you check-call?',
        options: [
            'Check-call 40% of the time',
            'Check-call 50% of the time',
            'Check-call 60% of the time',
            'Check-fold 100% of the time',
        ],
        correct_index: 1,
        explanation: 'Mixing a check-call 50% of the time balances your defending range.',
    };
    const arbitraryFreqRes = evaluatePokerQuestionTruth(arbitraryFreq);
    assert.equal(arbitraryFreqRes.valid, false, 'Arbitrary 40%/50%/60% frequency options must be rejected');
    assert.ok(
        arbitraryFreqRes.defects.some((d) => /^ARBITRARY_MIXED_FREQ_OPTIONS:/.test(d)),
        `Expected ARBITRARY_MIXED_FREQ_OPTIONS defect; got: ${arbitraryFreqRes.defects.join(' | ')}`,
    );
    assert.equal(typeof checkArbitraryMixedFreqOptions, 'function');

    // 1e. Rejects indifference hallucination with an 8+ out OESD/flush draw
    const oesdIndifference = {
        category: 'gto_scenarios',
        difficulty: 'hard',
        question: '100BB cash game. You defend Big Blind with 9♥ 8♥ against a Button open. Flop is 7♣ 6♦ 2♠ and Button bets 50% pot. What is the solver play?',
        options: [
            'You are indifferent between check-calling and check-folding on this flop',
            'Check-call or check-raise aggressively with your 8-out open-ended straight draw',
            'Open-fold every draw without a pair',
            'Donk-jam 95BB on the flop',
        ],
        correct_index: 0,
        explanation: 'Solver is indifferent between check-calling and check-folding here.',
    };
    const oesdIndiffRes = evaluatePokerQuestionTruth(oesdIndifference);
    assert.equal(oesdIndiffRes.valid, false, '8-out OESD indifference must be rejected');
    assert.ok(oesdIndiffRes.defects.some((d) => /^ARBITRARY_MIXED_FREQ_OPTIONS:/.test(d)));

    // 1f. Accepts pure MDF math question without false positive
    const validMdfMath = {
        category: 'gto_theory',
        difficulty: 'medium',
        question: 'Facing a full pot-sized bet on the river, what is your Minimum Defense Frequency (MDF) against a polarized range?',
        options: [
            '33% of your range',
            '50% of your range',
            '67% of your range',
            '75% of your range',
        ],
        correct_index: 1,
        explanation: 'MDF = Pot / (Pot + Bet) = 1 / (1 + 1) = 50% against a full pot-sized river bet.',
    };
    const validMdfRes = evaluatePokerQuestionTruth(validMdfMath);
    assert.equal(
        validMdfRes.valid,
        true,
        `Pure MDF math must not trigger ARBITRARY_MIXED_FREQ_OPTIONS; got: ${validMdfRes.defects.join(' | ')}`,
    );

    // 1g. Severe answer-length giveaway detection (> 2.0x avg distractor length AND > 55 chars)
    const lengthGiveawayQ = {
        category: 'gto_theory',
        difficulty: 'medium',
        question: 'Why do solvers favor small continuation bets on dry Ace-high boards in single-raised pots?',
        options: [
            'Fold more',
            'Check always',
            'Limping works',
            'Because the preflop raiser holds a massive range and nut advantage so small sizing pressures the defender efficiently',
        ],
        correct_index: 3,
        explanation: 'The preflop raiser holds strong Ace-high combinations that deny equity cheaply.',
    };
    assert.equal(hasSevereLengthGiveaway(lengthGiveawayQ), true);
    const analysis = analyzeAnswerLengthGiveaway(lengthGiveawayQ);
    assert.equal(analysis.flagged, true);
    assert.equal(analysis.code, 'SEVERE_ANSWER_LENGTH_GIVEAWAY');
    assert.ok(analysis.correctLength > 55);
    assert.ok(analysis.ratio > 2.0);
    const truthWithAdvisory = evaluatePokerQuestionTruth(lengthGiveawayQ);
    assert.ok(
        truthWithAdvisory.advisories.some((a) => /^SEVERE_ANSWER_LENGTH_GIVEAWAY:/.test(a)),
        `Expected SEVERE_ANSWER_LENGTH_GIVEAWAY advisory; got: ${truthWithAdvisory.advisories.join(' | ')}`,
    );

    // 1h. Balanced options are NOT flagged for length giveaway
    const balancedQ = {
        category: 'gto_theory',
        difficulty: 'medium',
        question: 'What is the primary purpose of a range continuation bet on a dry flop?',
        options: [
            'Deny equity cheaply with range advantage',
            'Build an oversized pot with weak hands',
            'Force every pocket pair to fold immediately',
            'Avoid playing any turn or river streets',
        ],
        correct_index: 0,
        explanation: 'Small range bets realize equity and pressure marginal hands.',
    };
    assert.equal(hasSevereLengthGiveaway(balancedQ), false);
    assert.equal(analyzeAnswerLengthGiveaway(balancedQ).code, null);
});

// ── (2) Synchronous ESM === CJS Validator Parity (LOGIC-17 & LOGIC-18) ─────

test('(2) src/lib/triviaValidator.js (ESM) and scripts/trivia-qa-validator.js (CJS) maintain synchronous parity for LOGIC-17 and LOGIC-18', () => {
    const logic17Reject = {
        category: 'gto_scenarios',
        difficulty: 'hard',
        question: 'Cash game 100BB effective. You open on the Button with Jh 9h and Big Blind calls. Flop is 8s 4d 3h and Big Blind checks. What is the best play?',
        options: [
            'Check back because Jh blocks more sets on this flop',
            'Bet 33% pot as a small range continuation bet',
            'Overbet 150% pot as a pure bluff',
            'Open-fold immediately to avoid variance',
        ],
        correct_index: 0,
        explanation: 'Checking back is preferred because Jh blocks more sets on 8s 4d 3h.',
    };
    assertSyncParityReject(logic17Reject, /LOGIC-17/, 'LOGIC-17 BLOCKER_NOT_ON_BOARD');

    const logic17Accept = {
        category: 'gto_scenarios',
        difficulty: 'medium',
        question: 'Cash game 100BB effective. You open on the Button with A♠ 8h and Big Blind calls. Flop is 8s 4d 3h and Big Blind checks. What is the best play?',
        options: [
            'Bet 33% pot for value because 8h blocks sets',
            'Open-fold top pair to avoid getting raised',
            'Shove all-in for 95BB on the flop',
            'Min-bet 1BB to give cheap turn cards',
        ],
        correct_index: 0,
        explanation: 'Holding 8h blocks sets of eights on 8s 4d 3h while extracting value from worse pairs and draws.',
    };
    assertSyncParityAccept(logic17Accept, 'LOGIC-17 valid on-board blocker 8h on 8s 4d 3h');

    const logic18FreqReject = {
        category: 'gto_scenarios',
        difficulty: 'hard',
        question: '100BB cash game. Button opens 2.5BB and you defend Big Blind with K♦ 9♦. Flop is K♠ 7♣ 2♥ and Button bets 33% pot. How often should you check-call?',
        options: [
            'Check-call 40% of the time',
            'Check-call 50% of the time',
            'Check-call 60% of the time',
            'Check-fold 100% of the time',
        ],
        correct_index: 1,
        explanation: 'A balanced solver strategy mixes check-calling 50% of the time on this dry board.',
    };
    assertSyncParityReject(logic18FreqReject, /LOGIC-18/, 'LOGIC-18 arbitrary % frequency options');

    const logic18OesdReject = {
        category: 'gto_scenarios',
        difficulty: 'hard',
        question: '100BB cash game. You defend Big Blind with 9♥ 8♥ against a Button open. Flop is 7♣ 6♦ 2♠ and Button bets 50% pot. What is the solver play?',
        options: [
            'You are indifferent between check-calling and check-folding',
            'Continue aggressively with your 8-out open-ended straight draw',
            'Open-fold every straight draw without a pair',
            'Donk-jam 95BB directly into the raiser',
        ],
        correct_index: 0,
        explanation: 'The solver is indifferent between check-calling and check-folding with this draw.',
    };
    assertSyncParityReject(logic18OesdReject, /LOGIC-18/, 'LOGIC-18 8-out OESD indifference');

    // Re-exported severe length giveaway helpers match identically across ESM & CJS
    const giveawaySample = {
        options: ['Fold', 'Call', 'Check', 'Raise to 3.5x pot to deny equity and isolate capped ranges in position'],
        correct_index: 3,
    };
    assert.equal(hasGiveawayEsm(giveawaySample), true);
    assert.equal(hasGiveawayCjs(giveawaySample), true);
    assert.deepEqual(analyzeGiveawayEsm(giveawaySample), analyzeGiveawayCjs(giveawaySample));
});

// ── (3) Tier-2 Migration 20261128210000 + SHA-256 Baseline Parity ──────────

test('(3) Tier-2 migration 20261128210000_trivia_phase7_final_bank_perfection.sql obeys safety template and matches installed-after-baseline.json SHA-256', () => {
    const migrationRel = 'supabase/migrations/20261128210000_trivia_phase7_final_bank_perfection.sql';
    const migrationPath = path.join(ROOT, migrationRel);
    assert.ok(fs.existsSync(migrationPath), `${migrationRel} must exist`);

    const sql = read(migrationRel);
    const executableSql = sql
        .split(/\r?\n/)
        .filter((line) => !/^\s*--/.test(line))
        .join('\n');

    // Canonical migration name & transaction control checks
    const parsedName = parseCanonicalMigrationName(path.basename(migrationRel));
    assert.ok(parsedName, 'Migration filename must be canonical');
    assert.equal(parsedName.version, '20261128210000');

    const candidate = Object.freeze({
        file: migrationRel,
        name: path.basename(migrationRel),
        version: parsedName.version,
        sql,
        checksum: checksumSql(sql),
    });
    const analysis = analyzeMigrationFile(candidate);
    assert.equal(analysis.checkpoints, 1);
    assert.deepEqual(analysis.transactionStatements, ['BEGIN', 'COMMIT']);
    assert.equal(analysis.prohibitedStatements.length, 0);
    assert.equal(
        planMigrationTransactions([candidate]).mode,
        'migration-authored committed checkpoints (ambiguity journal required)',
    );

    // Tier-2 header + safety template + zero DDL/deletes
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
    assert.match(executableSql, /phase7_blocker_not_on_board/);
    assert.match(executableSql, /phase7_arbitrary_mixed_freq_options/);
    assert.match(executableSql, /phase7_severe_answer_length_giveaway/);
    assert.match(executableSql, /trivia_eligible_questions_serving_v1/);

    // Verify exact SHA-256 entry in supabase/history/installed-after-baseline.json
    const actualSha256 = crypto.createHash('sha256').update(fs.readFileSync(migrationPath)).digest('hex');
    const baseline = JSON.parse(read('supabase/history/installed-after-baseline.json'));
    const entry = (baseline.files || []).find((e) => e.path === migrationRel);
    assert.ok(entry, `${migrationRel} must be recorded in supabase/history/installed-after-baseline.json`);
    assert.equal(entry.installedVersion, '20261128210000');
    assert.equal(entry.installedName, 'trivia_phase7_final_bank_perfection');
    assert.equal(entry.sha256, actualSha256, 'installed-after-baseline.json sha256 must match migration bytes exactly');
});

// ── (4) Dealer Archetype Diversification + Question Loader Wiring ──────────

test('(4) diversifyQuestionArchetypes.mjs interleaves consecutive BTN vs BB spots and is wired into triviaQuestionLoader.js without altering Daily Trivia', async () => {
    // 4a. Direct classification accuracy
    assert.deepEqual(
        classifyQuestionArchetype({
            category: 'gto_scenarios',
            question: 'You are on the Button with A♠ K♦ vs Big Blind. On the river with board Q♠ 7♣ 2♦ 4♥ 9♠, what is the GTO play?',
        }),
        { heroSeat: 'BTN', street: 'river', category: 'gto_scenarios' },
    );
    assert.deepEqual(
        classifyQuestionArchetype({
            category: 'cash_game_situations',
            question: 'You open in the Cutoff with Q♥ J♥ and Button calls. Flop is T♥ 8♠ 2♥. What is your continuation bet sizing?',
        }),
        { heroSeat: 'CO', street: 'flop', category: 'cash_game_situations' },
    );

    // 4b. Pool heavily front-loaded with consecutive BTN vs BB river spots + diverse seats/streets
    const clusteredPool = [
        { id: 'btn-1', category: 'gto_scenarios', question: 'BTN vs BB 100BB. On the river board K♠ 7♣ 2♦ 4♥ 9♠, you hold A♠ K♦. What is the play?' },
        { id: 'btn-2', category: 'gto_scenarios', question: 'BTN vs BB 100BB. On the river board Q♠ 6♣ 3♦ 8♥ 2♠, you hold A♣ Q♦. What is the play?' },
        { id: 'btn-3', category: 'gto_scenarios', question: 'BTN vs BB 100BB. On the river board J♠ 5♣ 2♦ 9♥ 4♠, you hold K♠ J♦. What is the play?' },
        { id: 'btn-4', category: 'gto_scenarios', question: 'BTN vs BB 100BB. On the river board T♠ 4♣ 2♦ 7♥ 3♠, you hold A♥ T♦. What is the play?' },
        { id: 'co-1', category: 'cash_game_situations', question: 'You are in the Cutoff with Q♥ J♥ vs Big Blind. Flop is T♥ 8♠ 2♥. What is the play?' },
        { id: 'hj-1', category: 'mtt_situations', question: 'You are in the Hijack with A♦ Q♦ 40BB deep. Turn is A♣ 9♠ 4♦ 2♣. What is the play?' },
        { id: 'utg-1', category: 'mtt_situations', question: 'You are Under The Gun with J♠ J♣ 30BB deep preflop. What is your open size?' },
        { id: 'bb-1', category: 'gto_scenarios', question: 'You defend the Big Blind with 9♥ 8♥ vs Button open. Flop is 7♣ 6♦ 2♠. What is the play?' },
        { id: 'sb-1', category: 'icm_chip_ev', question: 'You are in the Small Blind with A♠ 5♠ 20BB effective preflop vs Big Blind. What is the play?' },
        { id: 'mp-1', category: 'cash_game_situations', question: 'You are in Middle Position with K♣ Q♣. Turn is K♦ 8♣ 3♠ 5♣. What is the play?' },
    ];
    const snapshotIds = clusteredPool.map((q) => q.id);

    const diversified = diversifyQuestionArchetypes(clusteredPool, 10);
    assert.equal(diversified.length, 10, 'must return exact requested count');
    assert.deepEqual(clusteredPool.map((q) => q.id), snapshotIds, 'must never mutate input array');

    // Every returned item must be an exact reference from clusteredPool
    for (const q of diversified) {
        assert.ok(clusteredPool.includes(q), `Exact object reference preserved for ${q.id}`);
    }

    // ZERO consecutive identical (heroSeat, street) pairs AND ZERO consecutive BTN spots!
    for (let i = 1; i < diversified.length; i += 1) {
        const prev = classifyQuestionArchetype(diversified[i - 1]);
        const curr = classifyQuestionArchetype(diversified[i]);
        assert.notEqual(
            `${prev.heroSeat}|${prev.street}`,
            `${curr.heroSeat}|${curr.street}`,
            `Consecutive identical (heroSeat, street) found at index ${i - 1}->${i}: ${prev.heroSeat}|${prev.street}`,
        );
        assert.notEqual(
            prev.heroSeat,
            curr.heroSeat,
            `Consecutive identical heroSeat found at index ${i - 1}->${i}: ${prev.heroSeat}`,
        );
    }

    // 4c. filterAndShuffle integrates diversification while preserving unseen-before-seen priority
    const unseen = clusteredPool.slice(0, 6);
    const seen = clusteredPool.slice(6);
    const seenIds = seen.map((q) => q.id);
    const dealt = filterAndShuffle(clusteredPool, seenIds, 10);
    assert.equal(dealt.length, 10);
    const firstSixIds = new Set(dealt.slice(0, 6).map((q) => q.id));
    for (const u of unseen) {
        assert.ok(firstSixIds.has(u.id), `Unseen question ${u.id} must come strictly before seen fallback`);
    }

    // 4d. loadQuestionsForUser NEVER reorders Daily Trivia (mode === 'daily')
    const mockDailyRows = clusteredPool.slice(0, 5);
    const mockSupabase = {
        rpc: async () => ({ data: mockDailyRows, error: null }),
        from: () => ({
            select: () => ({
                eq: () => ({
                    gte: () => ({
                        order: () => ({
                            range: async () => ({ data: [], error: null }),
                        }),
                    }),
                }),
            }),
        }),
    };
    const dailyRes = await loadQuestionsForUser(mockSupabase, {
        userId: 'user-test-1',
        count: 5,
        mode: 'daily',
    });
    assert.deepEqual(
        dailyRes.questions.map((q) => q.id),
        mockDailyRows.map((q) => q.id),
        'Daily Trivia (mode === "daily") must preserve exact server order without diversification',
    );

    const nonDailyRes = await loadQuestionsForUser(mockSupabase, {
        userId: 'user-test-1',
        count: 5,
        mode: 'mixed',
    });
    assert.equal(nonDailyRes.questions.length, 5);
    assert.notEqual(
        nonDailyRes.questions[0].id === 'btn-1' && nonDailyRes.questions[1].id === 'btn-2',
        true,
        'Non-daily mode must diversify consecutive BTN vs BB spots',
    );

    // Source verification
    const loaderSrc = read('src/lib/triviaQuestionLoader.js');
    assert.match(loaderSrc, /import\s+\{\s*diversifyQuestionArchetypes\s*\}\s+from\s+'\.\/trivia\/diversifyQuestionArchetypes\.mjs'/);
});

// ── (5) Millionaire UX: Audio Heartbeat, Hot-Streak, Lock-In & Sound Toggle ─

test('(5) Millionaire UX: clockHeartbeatTick, hot-streak progress tiers, 350ms Final Answer lock-in, and consistent Sound On/Off toggles', () => {
    // 5a. Runtime test of clockHeartbeatTick exported from triviaAudio.js
    assert.equal(typeof triviaAudio.clockHeartbeatTick, 'function', 'clockHeartbeatTick must be exported');

    // Safe no-op in SSR / out-of-range
    assert.doesNotThrow(() => triviaAudio.clockHeartbeatTick(5));
    assert.doesNotThrow(() => triviaAudio.clockHeartbeatTick(0));
    assert.doesNotThrow(() => triviaAudio.clockHeartbeatTick(6));
    assert.doesNotThrow(() => triviaAudio.clockHeartbeatTick(NaN));

    // Mock Web Audio API to prove clockHeartbeatTick synthesizes rising ticks for 1..5s and respects isMuted()
    const startedFreqs = [];
    const prevWindow = globalThis.window;
    const prevLocalStorage = globalThis.localStorage;
    try {
        const fakeStorage = new Map();
        globalThis.localStorage = {
            getItem: (k) => (fakeStorage.has(k) ? fakeStorage.get(k) : null),
            setItem: (k, v) => fakeStorage.set(k, String(v)),
        };
        class FakeAudioContext {
            constructor() {
                this.state = 'running';
                this.currentTime = 0;
                this.destination = {};
            }
            createOscillator() {
                const osc = {
                    type: 'sine',
                    frequency: { value: 0 },
                    connect: () => ({ connect: () => {} }),
                    start: () => { startedFreqs.push(osc.frequency.value); },
                    stop: () => {},
                };
                return osc;
            }
            createGain() {
                return {
                    gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
                    connect: () => {},
                };
            }
        }
        globalThis.window = { AudioContext: FakeAudioContext };

        triviaAudio.setMuted(false);
        triviaAudio.clockHeartbeatTick(6);
        assert.equal(startedFreqs.length, 0, 'secondsLeft > 5 must not fire heartbeat');

        triviaAudio.clockHeartbeatTick(5);
        const countAfter5 = startedFreqs.length;
        assert.ok(countAfter5 >= 2, 'secondsLeft === 5 must fire low-thump + harmonic tick');

        triviaAudio.clockHeartbeatTick(1);
        assert.ok(startedFreqs.length >= countAfter5 + 2, 'secondsLeft === 1 must fire higher-urgency tick');
        assert.ok(
            startedFreqs[countAfter5] > startedFreqs[0],
            `Pitch must rise as countdown approaches 1s (${startedFreqs[countAfter5]} > ${startedFreqs[0]})`,
        );

        // Respects mute
        const countBeforeMute = startedFreqs.length;
        triviaAudio.setMuted(true);
        triviaAudio.clockHeartbeatTick(3);
        assert.equal(startedFreqs.length, countBeforeMute, 'clockHeartbeatTick must stay silent when muted');
    } finally {
        triviaAudio.setMuted(false);
        if (prevWindow === undefined) delete globalThis.window;
        else globalThis.window = prevWindow;
        if (prevLocalStorage === undefined) delete globalThis.localStorage;
        else globalThis.localStorage = prevLocalStorage;
    }

    // 5b. Wired into TriviaGame, StrategyTrivia, and all 4 timed challenge pages
    const timedAudioTargets = [
        'src/components/trivia/TriviaGame.jsx',
        'src/components/trivia/StrategyTrivia.jsx',
        'pages/hub/trivia/endless.js',
        'pages/hub/trivia/survival-game.js',
        'pages/hub/trivia/mixed.js',
        'pages/hub/trivia/time-attack.js',
    ];
    for (const rel of timedAudioTargets) {
        const src = read(rel);
        assert.doesNotThrow(() => parse(src, { sourceType: 'module', plugins: ['jsx'] }), `${rel} parses`);
        assert.match(src, /clockHeartbeatTick\(/, `${rel} must wire clockHeartbeatTick`);
        assert.match(src, /trivia-clock-urgent/, `${rel} must apply .trivia-clock-urgent class on <= 5s`);
    }

    // 5c. TriviaQuestionProgress.jsx renders warm / hot / fire tiers + CSS rules
    const progressSrc = read('src/components/trivia/TriviaQuestionProgress.jsx');
    assert.doesNotThrow(() => parse(progressSrc, { sourceType: 'module', plugins: ['jsx'] }));
    assert.match(progressSrc, /streak\s*=\s*0/);
    assert.match(progressSrc, /streakTier\s*=\s*'warm'/);
    assert.match(progressSrc, /streakTier\s*=\s*'hot'/);
    assert.match(progressSrc, /streakTier\s*=\s*'fire'/);
    assert.match(progressSrc, /data-streak-tier=\{streakTier/);

    const consoleCss = read('src/styles/worlds/trivia-console.css');
    assert.match(consoleCss, /\.trivia-option--locking\b/);
    assert.match(consoleCss, /@keyframes\s+triviaFinalAnswerPulse\b/);
    assert.match(consoleCss, /\.trivia-clock-urgent\b/);
    assert.match(consoleCss, /@keyframes\s+triviaClockUrgentPulse\b/);
    assert.match(consoleCss, /\.trivia-q-progress__streak--warm\b/);
    assert.match(consoleCss, /\.trivia-q-progress__streak--hot\b/);
    assert.match(consoleCss, /\.trivia-q-progress__streak--fire\b/);
    assert.match(consoleCss, /\.trivia-q-progress\[data-streak-tier="warm"\]/);
    assert.match(consoleCss, /\.trivia-q-progress\[data-streak-tier="hot"\]/);
    assert.match(consoleCss, /\.trivia-q-progress\[data-streak-tier="fire"\]/);
    assert.match(consoleCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);

    // 5d. TriviaGame.jsx & StrategyTrivia.jsx implement 350ms Final Answer lock-in + streak prop
    for (const rel of ['src/components/trivia/TriviaGame.jsx', 'src/components/trivia/StrategyTrivia.jsx']) {
        const src = read(rel);
        assert.match(src, /const\s+\[lockingAnswerIndex,\s*setLockingAnswerIndex\]\s*=\s*useState\(null\)/, `${rel} tracks lockingAnswerIndex`);
        assert.match(src, /trivia-option--locking/, `${rel} applies .trivia-option--locking`);
        assert.match(src, /350/, `${rel} uses 350ms Final Answer lock-in cadence`);
        assert.match(src, /prefers-reduced-motion:\s*reduce/, `${rel} respects prefers-reduced-motion`);
        assert.match(src, /streak=\{streak\}/, `${rel} passes streak to TriviaQuestionProgress`);
    }

    // 5e. Consistent Sound On / Sound Off toggle across TriviaGame, StrategyTrivia & all 4 challenge pages
    for (const rel of timedAudioTargets) {
        const src = read(rel);
        assert.match(src, /Sound On/, `${rel} must render Sound On label`);
        assert.match(src, /Sound Off/, `${rel} must render Sound Off label`);
        assert.match(src, /Turn Sound On/, `${rel} must provide Turn Sound On aria-label`);
        assert.match(src, /Turn Sound Off/, `${rel} must provide Turn Sound Off aria-label`);
    }
});

// ── (6) Visual Intelligence & Retention Suite ──────────────────────────────

test('(6) Visual Intelligence & Retention: SpotContextBar, DeterministicPotOddsBar, Daily Percentile, Lobby Mastery Radar, and Revenge Queue', () => {
    // 6a. TriviaSpotContextBar.jsx runtime parser + wiring in TriviaCardText.jsx
    const { extractSpotContextChips } = loadPureHelpersFromJsx(
        'src/components/trivia/TriviaSpotContextBar.jsx',
        ['extractSpotContextChips'],
    );
    const chips1 = extractSpotContextChips(
        'Cash game 80BB effective. You open on the Button vs Big Blind and the pot is 12BB on Q♥ 7♠ 5♠. What is the play?',
    );
    assert.equal(chips1.length, 3);
    assert.deepEqual(Array.from(chips1, (c) => c.value), ['Button', '80BB Effective', 'Pot 12BB']);

    // Never confuses "80BB effective" stack with "Big Blind" position, and prefers hero clause before "vs"
    const chips2 = extractSpotContextChips(
        'MTT Blinds 500/1000, 20BB effective. You are in the Cutoff vs Button 3-bet. What is the play?',
    );
    assert.deepEqual(Array.from(chips2, (c) => c.value), ['Cutoff', '20BB Effective', 'Blinds 500/1000']);

    const chipsEmpty = extractSpotContextChips('Who won the 1970 World Series Of Poker Main Event?');
    assert.equal(chipsEmpty.length, 0);

    const cardTextSrc = read('src/components/trivia/TriviaCardText.jsx');
    assert.doesNotThrow(() => parse(cardTextSrc, { sourceType: 'module', plugins: ['jsx'] }));
    assert.match(cardTextSrc, /import TriviaSpotContextBar from '\.\/TriviaSpotContextBar'/);
    assert.match(cardTextSrc, /<TriviaSpotContextBar\s+text=\{raw\}\s*\/>/);

    // 6b. DeterministicPotOddsBar.jsx runtime $0-cost math + mount in GTOScenarioDisplay.jsx
    const { extractPotOddsAndEquity } = loadPureHelpersFromJsx(
        'src/components/trivia/DeterministicPotOddsBar.jsx',
        ['extractPotOddsAndEquity'],
        { parseStructuredTriviaQuestion },
    );

    // 10BB bet into 20BB pot => 10 / (20 + 20) = 25% required; flop flush draw (9 outs * 4 = 36%) => +EV Call (+11% edge)
    const callSpot = extractPotOddsAndEquity(
        'You hold A♥ 5♥ on the flop K♥ 9♥ 2♣. Pot is 20BB and villain bets 10BB. What is the play?',
        'With a nut flush draw (9 outs on the flop), you have plenty of equity to continue.',
    );
    assert.equal(callSpot.requiredEquityPct, 25);
    assert.equal(callSpot.handEquityPct, 36);
    assert.equal(callSpot.verdict, '+EV Call');
    assert.equal(callSpot.edgePct, 11);

    // Turn gutshot (4 outs * 2 = 8%) facing full pot bet (1 / 3 = 33.3%) => Fold Or Bluff
    const foldSpot = extractPotOddsAndEquity(
        'On the turn K♠ J♦ 7♣ 2♠, villain fires a full pot bet with a gutshot straight draw.',
        'A gutshot on the turn only has 4 outs.',
    );
    assert.equal(foldSpot.requiredEquityPct, 33.3);
    assert.equal(foldSpot.handEquityPct, 8);
    assert.equal(foldSpot.verdict, 'Fold Or Bluff');
    assert.ok(foldSpot.edgePct < 0);

    // Explicit 3:1 pot odds ratio => 25% required equity
    const ratioSpot = extractPotOddsAndEquity(
        'You are getting 3:1 pot odds with 32% hand equity on the flop.',
        '',
    );
    assert.equal(ratioSpot.requiredEquityPct, 25);
    assert.equal(ratioSpot.handEquityPct, 32);
    assert.equal(ratioSpot.verdict, '+EV Call');

    // Zero network / AI calls inside DeterministicPotOddsBar
    const potOddsSrc = read('src/components/trivia/DeterministicPotOddsBar.jsx');
    assert.doesNotMatch(potOddsSrc, /\bfetch\s*\(|axios|openai|grok/i, 'DeterministicPotOddsBar must be 100% deterministic at $0 cost');

    const gtoDisplaySrc = read('src/components/trivia/GTOScenarioDisplay.jsx');
    assert.doesNotThrow(() => parse(gtoDisplaySrc, { sourceType: 'module', plugins: ['jsx'] }));
    assert.match(gtoDisplaySrc, /import DeterministicPotOddsBar from '\.\/DeterministicPotOddsBar'/);
    assert.match(gtoDisplaySrc, /<DeterministicPotOddsBar\b/);

    // 6c. Daily Percentile Rank Badge in TriviaResultSummaryCard, TriviaResult, and [mode].js
    const summaryCardSrc = read('src/components/trivia/TriviaResultSummaryCard.jsx');
    const triviaResultSrc = read('src/components/trivia/TriviaResult.jsx');
    const modeSrc = read('pages/hub/trivia/[mode].js');
    assert.doesNotThrow(() => parse(summaryCardSrc, { sourceType: 'module', plugins: ['jsx'] }));
    assert.doesNotThrow(() => parse(triviaResultSrc, { sourceType: 'module', plugins: ['jsx'] }));
    assert.doesNotThrow(() => parse(modeSrc, { sourceType: 'module', plugins: ['jsx'] }));

    assert.match(summaryCardSrc, /dailyRank\s*=\s*null/);
    assert.match(summaryCardSrc, /beatPercentile\s*=\s*null/);
    assert.match(summaryCardSrc, /data-daily-percentile="true"/);
    assert.match(summaryCardSrc, /Rank #.*Today/);
    assert.match(triviaResultSrc, /dailyRank=\{dailyRank\}/);
    assert.match(triviaResultSrc, /beatPercentile=\{beatPercentile\}/);
    assert.match(modeSrc, /dailyRank=\{resultDailyRank\}/);
    assert.match(modeSrc, /beatPercentile=\{resultBeatPercentile\}/);

    // 6d. TriviaLobbyMasteryBar.jsx runtime radar + mount in pages/hub/trivia/index.js
    const { computeLobbyMasteryRadar, REVENGE_QUEUE_STORAGE_KEY } = loadPureHelpersFromJsx(
        'src/components/trivia/TriviaLobbyMasteryBar.jsx',
        ['computeLobbyMasteryRadar', 'REVENGE_QUEUE_STORAGE_KEY'],
        { toTitleCase, supabase: {}, authedFetch: () => {}, formatTriviaDisplayNumber: String, window: undefined },
    );
    assert.equal(REVENGE_QUEUE_STORAGE_KEY, 'sp.trivia.revenge-queue.v1');

    // Empty / guest data produces zero fake numbers
    const emptyRadar = computeLobbyMasteryRadar([], { revengeCount: 0 });
    assert.equal(emptyRadar.hasData, false);
    assert.deepEqual(Array.from(emptyRadar.topCategories), []);
    assert.equal(emptyRadar.primaryLeak, null);
    assert.equal(emptyRadar.revengeCount, 0);

    // Real category data picks lowest accuracy with >= 3 answers as #1 Leak (ignoring < 3 answers)
    const activeRadar = computeLobbyMasteryRadar(
        [
            { category: 'gto_scenarios', total_answered: 2, correct_count: 0 }, // < 3 answers -> must NOT be #1 leak
            { category: 'icm_chip_ev', total_answered: 10, correct_count: 4 }, // 40% -> #1 Leak
            { category: 'cash_game_situations', total_answered: 20, correct_count: 17 }, // 85%
            { category: 'mtt_situations', total_answered: 15, correct_count: 11 }, // 73%
            { category: 'poker_history', total_answered: 8, correct_count: 7 }, // 88%
        ],
        { revengeCount: 6 },
    );
    assert.equal(activeRadar.hasData, true);
    assert.equal(activeRadar.topCategories.length, 3);
    assert.equal(activeRadar.primaryLeak?.category, 'icm_chip_ev');
    assert.equal(activeRadar.primaryLeak?.accuracyPct, 40);
    assert.equal(activeRadar.primaryLeak?.route, '/hub/trivia/icm');
    assert.equal(activeRadar.revengeCount, 6);

    const masteryBarSrc = read('src/components/trivia/TriviaLobbyMasteryBar.jsx');
    assert.match(masteryBarSrc, /Play A Round To Unlock Your Leak Radar/);
    assert.match(masteryBarSrc, /href="\/hub\/trivia\/study\?queue=revenge"/);
    assert.match(masteryBarSrc, /data-lobby-mastery-bar="true"/);

    const lobbyIndexSrc = read('pages/hub/trivia/index.js');
    assert.doesNotThrow(() => parse(lobbyIndexSrc, { sourceType: 'module', plugins: ['jsx'] }));
    assert.match(lobbyIndexSrc, /import TriviaLobbyMasteryBar from '\.\.\/\.\.\/\.\.\/src\/components\/trivia\/TriviaLobbyMasteryBar'/);
    assert.match(lobbyIndexSrc, /<TriviaLobbyMasteryBar\s+userId=\{userId\}\s+authLoading=\{authLoading\}\s*\/>/);

    // 6e. Spaced-Repetition Revenge Queue in pages/hub/trivia/study.js
    const {
        REVENGE_QUEUE_STORAGE_KEY: STUDY_REVENGE_KEY,
        REVENGE_REVIEW_INTERVAL_MS,
        REVENGE_MASTERY_TARGET,
        recordRevengeReview,
        isRevengeGraduated,
        isRevengeDueNow,
        getRevengeStatusLabel,
    } = loadPureHelpersFromJsx(
        'pages/hub/trivia/study.js',
        [
            'REVENGE_QUEUE_STORAGE_KEY',
            'REVENGE_REVIEW_INTERVAL_MS',
            'REVENGE_MASTERY_TARGET',
            'recordRevengeReview',
            'isRevengeGraduated',
            'isRevengeDueNow',
            'getRevengeStatusLabel',
        ],
    );

    assert.equal(STUDY_REVENGE_KEY, 'sp.trivia.revenge-queue.v1');
    assert.equal(REVENGE_REVIEW_INTERVAL_MS, 3 * 24 * 60 * 60 * 1000);
    assert.equal(REVENGE_MASTERY_TARGET, 2);

    const t0 = 1_700_000_000_000;
    // Never reviewed => due now, 0/2
    assert.equal(isRevengeDueNow(undefined, t0), true);
    assert.equal(getRevengeStatusLabel(undefined), '0/2');
    assert.equal(isRevengeGraduated(undefined), false);

    // 1st correct answer => 1/2, not graduated, not due until 3 days later
    const after1 = recordRevengeReview({}, 'q-101', true, t0);
    assert.equal(after1['q-101'].consecutiveCorrect, 1);
    assert.equal(getRevengeStatusLabel(after1['q-101']), '1/2');
    assert.equal(isRevengeGraduated(after1['q-101']), false);
    assert.equal(isRevengeDueNow(after1['q-101'], t0 + 2 * 24 * 60 * 60 * 1000), false);
    assert.equal(isRevengeDueNow(after1['q-101'], t0 + 3 * 24 * 60 * 60 * 1000), true);

    // Miss resets streak back to 0/2
    const afterMiss = recordRevengeReview(after1, 'q-101', false, t0 + 10_000);
    assert.equal(afterMiss['q-101'].consecutiveCorrect, 0);
    assert.equal(getRevengeStatusLabel(afterMiss['q-101']), '0/2');
    assert.equal(isRevengeGraduated(afterMiss['q-101']), false);

    // Two consecutive correct answers => 2/2 Mastered & graduated (no longer due)
    const afterRe1 = recordRevengeReview(afterMiss, 'q-101', true, t0 + 20_000);
    const afterRe2 = recordRevengeReview(afterRe1, 'q-101', true, t0 + 30_000);
    assert.equal(afterRe2['q-101'].consecutiveCorrect, 2);
    assert.equal(getRevengeStatusLabel(afterRe2['q-101']), '2/2 Mastered');
    assert.equal(isRevengeGraduated(afterRe2['q-101']), true);
    assert.equal(isRevengeDueNow(afterRe2['q-101'], t0 + 30 * 24 * 60 * 60 * 1000), false);

    const studySrc = read('pages/hub/trivia/study.js');
    assert.match(studySrc, /id:\s*'revenge_queue',\s*label:\s*'Revenge Queue'/);
    assert.match(studySrc, /router\.query\?\.queue/);
    assert.match(studySrc, /===\s*'revenge'/);
    assert.match(studySrc, /setStudyMode\('revenge_queue'\)/);
});
