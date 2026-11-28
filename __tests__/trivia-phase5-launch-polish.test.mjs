/**
 * TRIVIA PHASE 5 LAUNCH POLISH — 13-POINT REGRESSION GUARD SUITE
 *
 * Permanently locks every owner-requested Trivia Launch Overhaul upgrade:
 *  (1)  Crisp 4-color inline SVG cards (`PokerCardSvg.jsx`, viewBox="0 0 100 140")
 *  (2)  Daily Trivia Q1 TDZ crash fix (`revealedCorrectIndex` declared before `isCorrectReveal`)
 *  (3)  Interactive `Resume` pill (`onPillClick`), `accessTokenProvider: getAccessToken`
 *       across Daily & all 4 challenge pages, and `padding-bottom: 108px` mobile clearance
 *  (4)  Crisp inline vector cards inside explanations (`GTOScenarioDisplay.jsx` `cardStyle="mini"`)
 *  (5)  100% deterministic zero-cost visual card (`DeterministicGtoVisualCard.jsx`, zero AI fetch)
 *  (6)  Equal-size full-width centered coaching buttons (`.trivia-coaching-actions`)
 *  (7)  Green `Next Question` (right) + red `Leave And Save` (left) + top-right `×` close button
 *  (8)  Zero card touching (`line-height: 2.35`) + board-size Club Arena hole-card answers
 *  (9)  Street-by-street action lines + spelled-out positions & proper grammar ("On The Button", "You")
 *  (10) Answer reveal popup modal (`TriviaConsoleDialog`) + Millionaire audio + haptics + animations
 *  (11) Question bank accuracy cleanup migration + hardened ESM/CJS validators (`LOGIC-09`..`LOGIC-15`, `QUAL-07`)
 *       + hardened deterministic seeder (`MIN_DOMINANT_FREQ = 0.65`, `formatHeroPositionPhrase`, `MAX_POT_TO_STACK_RATIO`)
 *  (12) Club Arena 3D Metallic `TriviaResultSummaryCard` across Strategy, Daily, and Phase 9 results
 *       with ZERO visible raw UUID/hash receipt labels while preserving non-visible data attributes
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { parse } from '@babel/parser';

import {
    expandPokerPositionsForDisplay,
    isCardOnlyHandOption,
    parseStructuredTriviaQuestion,
    splitStreetActionLines,
} from '../src/lib/trivia/pokerCardText.mjs';
import { validateQuestion as validateQuestionEsm } from '../src/lib/triviaValidator.js';

const require = createRequire(import.meta.url);
const { validateQuestion: validateQuestionCjs } = require('../scripts/trivia-qa-validator.js');

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function assertBothValidatorsReject(q, expectedCodePattern, label) {
    const esm = validateQuestionEsm(q);
    const cjs = validateQuestionCjs(q);
    assert.equal(esm.valid, false, `ESM validator must reject: ${label}`);
    assert.equal(cjs.valid, false, `CJS validator must reject: ${label}`);
    assert.ok(
        esm.errors.some((e) => expectedCodePattern.test(e)),
        `ESM errors should match ${expectedCodePattern} for ${label}; got: ${esm.errors.join(' | ')}`,
    );
    assert.ok(
        cjs.errors.some((e) => expectedCodePattern.test(e)),
        `CJS errors should match ${expectedCodePattern} for ${label}; got: ${cjs.errors.join(' | ')}`,
    );
}

function assertBothValidatorsAccept(q, label) {
    const esm = validateQuestionEsm(q);
    const cjs = validateQuestionCjs(q);
    assert.equal(esm.valid, true, `ESM validator must accept ${label}; errors: ${esm.errors.join(' | ')}`);
    assert.equal(cjs.valid, true, `CJS validator must accept ${label}; errors: ${cjs.errors.join(' | ')}`);
}

test('(1) Crisp 4-color inline SVG cards: PokerCardSvg viewBox="0 0 100 140" wired into TriviaCardText with zero bitmap img tags', () => {
    const svgSrc = read('src/components/trivia/PokerCardSvg.jsx');
    const cardTextSrc = read('src/components/trivia/TriviaCardText.jsx');

    assert.doesNotThrow(() => parse(svgSrc, { sourceType: 'module', plugins: ['jsx'] }));
    assert.doesNotThrow(() => parse(cardTextSrc, { sourceType: 'module', plugins: ['jsx'] }));

    assert.match(svgSrc, /viewBox="0 0 100 140"/);
    assert.match(svgSrc, /trivia-card-img trivia-card-img--\$\{size\}/);
    assert.match(svgSrc, /spades:\s*\{\s*fill:\s*'#111827'/);
    assert.match(svgSrc, /hearts:\s*\{\s*fill:\s*'#dc2626'/);
    assert.match(svgSrc, /diamonds:\s*\{\s*fill:\s*'#1d4ed8'/);
    assert.match(svgSrc, /clubs:\s*\{\s*fill:\s*'#15803d'/);

    assert.match(cardTextSrc, /import PokerCardSvg from '\.\/PokerCardSvg'/);
    assert.match(cardTextSrc, /<PokerCardSvg\b/);
    assert.doesNotMatch(cardTextSrc, /<img\b/, 'TriviaCardText must render crisp SVG cards, never blurry PNG <img> tags');
});

test('(2) Daily Trivia Q1 TDZ crash permanently fixed: revealedCorrectIndex declared before isCorrectReveal in TriviaGame.jsx', () => {
    const gameSrc = read('src/components/trivia/TriviaGame.jsx');
    assert.doesNotThrow(() => parse(gameSrc, { sourceType: 'module', plugins: ['jsx'] }));

    const declIdx = gameSrc.indexOf('const revealedCorrectIndex =');
    const useIdx = gameSrc.indexOf('isCorrectReveal');
    assert.ok(declIdx > 0, 'TriviaGame.jsx must declare revealedCorrectIndex');
    assert.ok(useIdx > 0, 'TriviaGame.jsx must reference isCorrectReveal');
    assert.ok(
        declIdx < useIdx,
        `revealedCorrectIndex (offset ${declIdx}) must be declared BEFORE isCorrectReveal (offset ${useIdx}) to prevent TDZ ReferenceError`,
    );
});

test('(3) Interactive Resume pill (onPillClick), accessTokenProvider: getAccessToken across Daily & 4 challenge pages, and 108px mobile bottom clearance', () => {
    const consoleSrc = read('src/components/trivia/console/TriviaConsole.jsx');
    assert.match(consoleSrc, /onPillClick,/);
    assert.match(consoleSrc, /typeof onPillClick === 'function' \? \([\s\S]*?<button[\s\S]*?onClick=\{onPillClick\}/);

    for (const rel of [
        'src/components/trivia/StrategyTrivia.jsx',
        'pages/hub/trivia/[mode].js',
        'pages/hub/trivia/endless.js',
        'pages/hub/trivia/mixed.js',
        'pages/hub/trivia/survival-game.js',
    ]) {
        const src = read(rel);
        assert.match(src, /onPillClick=/, `${rel} must wire interactive Resume pill onPillClick`);
        assert.match(src, /accessTokenProvider:\s*getAccessToken/, `${rel} must pass accessTokenProvider: getAccessToken`);
    }
    assert.match(
        read('pages/hub/trivia/time-attack.js'),
        /accessTokenProvider:\s*getAccessToken/,
        'time-attack.js must pass accessTokenProvider: getAccessToken',
    );

    const css = read('src/styles/worlds/trivia-console.css');
    assert.match(css, /\.trivia-mode-page \.content,\s*\.strategy-trivia \.content\s*\{[\s\S]*?padding-bottom:\s*108px;/);
});

test('(4) & (5) Crisp inline cards in explanations + 100% deterministic zero-cost visual card with zero /api/trivia/render-gto-panel calls', () => {
    const boothSrc = read('src/components/trivia/GTOScenarioDisplay.jsx');
    const visualSrc = read('src/components/trivia/DeterministicGtoVisualCard.jsx');

    assert.doesNotThrow(() => parse(boothSrc, { sourceType: 'module', plugins: ['jsx'] }));
    assert.doesNotThrow(() => parse(visualSrc, { sourceType: 'module', plugins: ['jsx'] }));

    // Every explanation / solver narrative block renders crisp vector mini cards
    const miniCardMatches = boothSrc.match(/<TriviaCardText[\s\S]*?cardStyle="mini"/g) || [];
    assert.ok(miniCardMatches.length >= 5, `GTOScenarioDisplay.jsx must render crisp mini cards across explanation blocks (found ${miniCardMatches.length})`);
    assert.doesNotMatch(boothSrc, /dangerouslySetInnerHTML/, 'GTOScenarioDisplay.jsx must not use dangerouslySetInnerHTML');

    // Deterministic visual card auto-rendered, zero paid AI fetch
    assert.match(boothSrc, /import DeterministicGtoVisualCard from '\.\/DeterministicGtoVisualCard'/);
    assert.match(boothSrc, /showDeterministicCard[\s\S]*?<DeterministicGtoVisualCard\b/);
    assert.doesNotMatch(boothSrc, /\/api\/trivia\/render-gto-panel/, 'GTOScenarioDisplay must make zero paid AI image calls');
    assert.match(visualSrc, /data-deterministic-visual-card="true"/);
    assert.match(visualSrc, /<PokerCardSvg\b/);
    assert.match(visualSrc, /canvas\.toDataURL\('image\/png'\)/);
});

test('(6) Equal-size centered coaching buttons in trivia-console.css', () => {
    const css = read('src/styles/worlds/trivia-console.css');
    assert.match(
        css,
        /\.trivia-coaching-actions\s*\{[\s\S]*?display:\s*grid;[\s\S]*?grid-template-columns:\s*1fr;[\s\S]*?justify-items:\s*stretch;[\s\S]*?width:\s*100%;/,
    );
    assert.match(
        css,
        /\.trivia-coaching-actions\s*>\s*a,[\s\S]*?\.trivia-coaching-actions\s*>\s*button[\s\S]*?justify-content:\s*center;[\s\S]*?width:\s*100%;[\s\S]*?min-height:\s*46px;/,
    );
});

test('(7) Green Next Question (right) + red Leave And Save (left) + top-right X close button (onClose, borderTone, inlineFoot)', () => {
    const consoleSrc = read('src/components/trivia/console/TriviaConsole.jsx');
    const dialogSrc = read('src/components/trivia/console/TriviaConsoleDialog.jsx');
    const strategySrc = read('src/components/trivia/StrategyTrivia.jsx');
    const gameSrc = read('src/components/trivia/TriviaGame.jsx');

    assert.match(consoleSrc, /borderTone === 'green'[\s\S]*?styles\.plateBorderGreen[\s\S]*?borderTone === 'red'[\s\S]*?styles\.plateBorderRed/);
    assert.match(consoleSrc, /typeof onClose === 'function'[\s\S]*?className=\{styles\.closeButton\}[\s\S]*?onClick=\{onClose\}/);
    assert.match(consoleSrc, /inlineFoot \? styles\.footInline : ''/);
    assert.match(dialogSrc, /inlineFoot = false/);
    assert.match(dialogSrc, /inlineFoot=\{inlineFoot\}/);

    // Secondary (left) is red Leave And Save; Primary (right) is green Next Question
    assert.match(strategySrc, /secondaryAction=\{[\s\S]*?borderTone:\s*'red'/);
    assert.match(strategySrc, /primaryAction=\{[\s\S]*?borderTone:\s*'green'/);
    assert.match(strategySrc, /onClose=\{gameState === 'playing' \? \(\) => router\.push\('\/hub\/trivia'\) : undefined\}/);
    assert.match(strategySrc, /inlineFoot=\{true\}/);

    assert.match(gameSrc, /secondaryAction=\{[\s\S]*?borderTone:\s*'red'/);
    assert.match(gameSrc, /primaryAction=\{[\s\S]*?borderTone:\s*'green'/);
    assert.match(gameSrc, /inlineFoot=\{typeof onLeaveAndSave === 'function'\}/);

    for (const rel of [
        'pages/hub/trivia/[mode].js',
        'pages/hub/trivia/endless.js',
        'pages/hub/trivia/mixed.js',
        'pages/hub/trivia/survival-game.js',
        'pages/hub/trivia/time-attack.js',
    ]) {
        assert.match(read(rel), /onClose=/, `${rel} must wire top-right close button onClose`);
    }
});

test('(8) Zero card touching (line-height: 2.35) + board-size Club Arena hole-card answers (isCardOnlyHandOption, cardStyle="hole")', () => {
    // Runtime checks on isCardOnlyHandOption
    assert.equal(isCardOnlyHandOption('As 8d'), true);
    assert.equal(isCardOnlyHandOption('Kh 3h'), true);
    assert.equal(isCardOnlyHandOption('Q5s'), true);
    assert.equal(isCardOnlyHandOption('A♠ 8♦'), true);
    assert.equal(isCardOnlyHandOption('Check-Raise All-In To 45BB'), false);
    assert.equal(isCardOnlyHandOption('Bet 33% Pot With As 8d'), false);
    assert.equal(isCardOnlyHandOption(''), false);

    const optSrc = read('src/components/trivia/TriviaAnswerOption.jsx');
    const cardTextSrc = read('src/components/trivia/TriviaCardText.jsx');
    const css = read('src/styles/worlds/trivia-console.css');

    assert.match(optSrc, /isCardOnlyHandOption\(rawText\)/);
    assert.match(optSrc, /cardStyle=\{isCardHand \? 'hole' : 'mini'\}/);
    assert.match(optSrc, /trivia-answer-option--hole-cards/);
    assert.match(cardTextSrc, /trivia-card-group trivia-card-group--hole/);

    assert.match(css, /line-height:\s*2\.35;/);
    assert.match(css, /\.trivia-card-group--hole\s*\{/);
    assert.match(css, /\.trivia-card-img--board,\s*\.trivia-card-img--hole\s*\{[\s\S]*?width:\s*50px;[\s\S]*?height:\s*70px;/);
});

test('(9) Street-by-street action lines + spelled-out positions & proper grammar ("On The Button", never "In BTN", second-person "You")', () => {
    // Runtime verification of expandPokerPositionsForDisplay
    const transformed = expandPokerPositionsForDisplay(
        'Hero holds As Ks in BTN vs BB at 80BB effective. CO opens to 2.2BB and Hero calls.',
    );
    assert.match(transformed, /You Hold As Ks On The Button vs Big Blind at 80BB effective/i);
    assert.match(transformed, /Cutoff opens to 2\.2BB and You Call/i);
    assert.doesNotMatch(transformed, /\bin\s+(?:the\s+)?BTN\b/i, 'must never emit "in BTN"');
    assert.doesNotMatch(transformed, /\bHero\b/i, 'must speak directly in second-person "You"');
    assert.match(transformed, /80BB/, 'must preserve BB stack unit');
    assert.match(transformed, /2\.2BB/, 'must preserve BB sizing unit');

    // Runtime verification of splitStreetActionLines & parseStructuredTriviaQuestion
    const lines = splitStreetActionLines(
        'You open from the Cutoff to 2.5BB and Big Blind calls. Flop 9d 6h 2c villain checks and you bet 3BB. Turn 3c villain checks. River Ts villain leads 12BB.',
    );
    assert.equal(lines.length, 4, `Expected 4 street lines (Preflop/Flop/Turn/River), got ${lines.length}`);
    assert.match(lines[0], /Cutoff/);
    assert.match(lines[1], /^Flop 9d 6h 2c/);
    assert.match(lines[2], /^Turn 3c/);
    assert.match(lines[3], /^River Ts/);

    const parsed = parseStructuredTriviaQuestion(
        'Hero holds Q5s in BTN vs BB. Flop 7c 2d 9d checks through. Turn 5d villain bets 4BB and Hero calls. River 3h villain checks. What is the best play?',
    );
    assert.equal(parsed.structured, true);
    assert.ok(Array.isArray(parsed.setupLines) && parsed.setupLines.length >= 3);
    assert.equal(parsed.boardCards.length, 5);

    const cardTextSrc = read('src/components/trivia/TriviaCardText.jsx');
    assert.match(cardTextSrc, /expandPokerPositionsForDisplay/);
    assert.match(cardTextSrc, /className="trivia-q-street-line"/);
});

test('(10) Answer reveal popup modal (TriviaConsoleDialog) + Millionaire audio suite + haptics + animations', () => {
    const strategySrc = read('src/components/trivia/StrategyTrivia.jsx');
    const gameSrc = read('src/components/trivia/TriviaGame.jsx');
    const audioSrc = read('src/lib/trivia/triviaAudio.js');
    const hapticsSrc = read('src/lib/trivia/triviaHaptics.js');
    const css = read('src/styles/worlds/trivia-console.css');

    // Reveal modal in both StrategyTrivia and TriviaGame
    assert.match(strategySrc, /\{showResult && verdict && \(\(\) => \{[\s\S]*?<TriviaConsoleDialog\b/);
    assert.match(gameSrc, /\{!isArcadeMode && canAdvanceQuestion && \(\(\) => \{[\s\S]*?<TriviaConsoleDialog\b/);

    // Millionaire audio suite exported and wired
    for (const fn of [
        'finalAnswerLock',
        'dramaticRevealCorrect',
        'dramaticRevealWrong',
        'questionSpotlightDeal',
        'milestoneFanfare',
    ]) {
        assert.match(audioSrc, new RegExp(`export function ${fn}\\b`), `triviaAudio.js must export ${fn}`);
        assert.match(gameSrc, new RegExp(`audio\\.${fn}\\(`), `TriviaGame.jsx must wire audio.${fn}()`);
    }
    assert.match(strategySrc, /finalAnswerLock\(/);
    assert.match(strategySrc, /dramaticRevealCorrect\(/);
    assert.match(strategySrc, /dramaticRevealWrong\(/);

    // Haptics patterns + reduced-motion CSS animations
    assert.match(hapticsSrc, /lock:\s*\[/);
    assert.match(hapticsSrc, /deal:\s*\d+/);
    assert.match(hapticsSrc, /streak:\s*\[/);
    assert.match(css, /@keyframes triviaCardDealIn/);
    assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});

test('(11) Question bank accuracy cleanup migration + hardened ESM/CJS validators (LOGIC-09..LOGIC-15, QUAL-07) + hardened deterministic seeder', () => {
    // Cleanup migration exists and covers demotion + grammar normalization
    const migration = read('supabase/migrations/20261128173000_trivia_question_bank_accuracy_cleanup.sql');
    assert.match(migration, /quality_score\s*=\s*4/);
    assert.match(migration, /source\s*=\s*'deterministic'/);
    assert.match(migration, /550\/1100/);
    assert.match(migration, /on the Button/);

    // Hardened deterministic seeder checks
    const seeder = read('scripts/trivia-deterministic-seed.js');
    assert.match(seeder, /MIN_DOMINANT_FREQ\s*=\s*0\.65/);
    assert.match(seeder, /function formatHeroPositionPhrase\b/);
    assert.match(seeder, /MAX_POT_TO_STACK_RATIO\s*=\s*1\.5/);
    assert.match(seeder, /extractExplicitActionHistory/);

    const baseValid = {
        category: 'mtt_situations',
        difficulty: 'medium',
        question: 'MTT blinds 500/1000 with 40BB effective. Cutoff opens to 2.2BB and you hold Ah Kh on the Button. What is the optimal preflop play?',
        options: ['3-bet to 6.5BB for value', 'Flat call in position', 'Open-shove 40BB', 'Fold to the open'],
        correct_index: 0,
        explanation: 'With Ah Kh on the Button at 40BB effective against a Cutoff open, 3-betting to 6.5BB builds the pot with a premium holding and retains fold equity.',
    };
    assertBothValidatorsAccept(baseValid, 'valid modern MTT strategy spot');

    // LOGIC-10: fake blinds 550/1100
    assertBothValidatorsReject(
        {
            ...baseValid,
            question: 'MTT blinds 550/1100 with 30BB effective. Cutoff opens to 2.2BB and you hold Ah Kh on the Button. What is the best play?',
        },
        /LOGIC-10/,
        'fake blinds 550/1100',
    );

    // LOGIC-11: Stacks list missing hero stack
    assertBothValidatorsReject(
        {
            ...baseValid,
            category: 'icm_chip_ev',
            question: 'Final table bubble. Stacks: 15BB, 22BB, 38BB, 45BB. Cutoff opens to 2.2BB and you hold As Qd on the Button. What is the best play?',
        },
        /LOGIC-11/,
        'Stacks: list without Hero stack',
    );

    // LOGIC-09: impossible seat order
    assertBothValidatorsReject(
        {
            ...baseValid,
            question: 'MTT 30BB effective. BTN opens to 2.2BB and CO calls preflop. You hold Ah Jh in the Big Blind. What is the best play?',
        },
        /LOGIC-09/,
        'impossible preflop seat order BTN opens -> CO calls',
    );

    // LOGIC-12: IP check-call
    assertBothValidatorsReject(
        {
            ...baseValid,
            category: 'cash_game_situations',
            question: '100BB cash game. CO opens to 2.5BB and BTN calls with Js Ts. Flop Kh 9h 2d. Should BTN check-call a half-pot continuation bet?',
        },
        /LOGIC-12/,
        'impossible IP check-call by BTN',
    );

    // LOGIC-12: preflop caller asked about own c-bet
    assertBothValidatorsReject(
        {
            ...baseValid,
            category: 'cash_game_situations',
            question: '100BB cash game. CO opens to 2.5BB and you call on the Button with Qh Jh. Flop Kh 8c 3d. What sizing should you use for your c-bet?',
        },
        /LOGIC-12/,
        'preflop caller asked about own c-bet',
    );

    // LOGIC-13: river outs hallucination
    assertBothValidatorsReject(
        {
            ...baseValid,
            category: 'cash_game_situations',
            question: '100BB cash game. You open on the Button with As Ks and BB calls. Flop Ts 7s 2d you bet 3BB and BB calls. Turn 4c checks through. River 9d BB bets 6BB. What is the best play?',
            explanation: 'Calling is profitable because you still have 9 clean outs to make the nut flush on the next card.',
        },
        /LOGIC-13/,
        'river outs hallucination',
    );

    // LOGIC-14: impossible pot math / contextless river stub
    assertBothValidatorsReject(
        {
            ...baseValid,
            category: 'gto_scenarios',
            question: 'You hold Qd 5d in the Big Blind vs Button on the river (10BB effective, pot 30BB). Board: 7c 2d 9d 5h 3s. What is the GTO play?',
        },
        /LOGIC-14/,
        'impossible pot math / contextless river stub',
    );

    // LOGIC-15: arbitrary exact solver frequency guesswork
    assertBothValidatorsReject(
        {
            ...baseValid,
            category: 'gto_theory',
            question: '100BB cash game. You open on the Button with Ah 5h and BB calls. Flop Kd 7h 2c checks to you. What is the GTO betting frequency here?',
            options: ['22%', '47%', '63%', '81%'],
        },
        /LOGIC-15/,
        'arbitrary exact solver frequency guesswork',
    );

    // QUAL-07: bad grammar "in BTN"
    assertBothValidatorsReject(
        {
            ...baseValid,
            question: 'MTT blinds 500/1000 with 40BB effective. Cutoff opens to 2.2BB and you hold Ah Kh in BTN. What is the optimal preflop play?',
        },
        /QUAL-07/,
        'bad grammar "in BTN"',
    );
});

test('(12) Club Arena 3D Metallic TriviaResultSummaryCard wired across Strategy, Daily, and Phase 9 with ZERO visible raw UUID/hash labels', () => {
    const cardJsx = read('src/components/trivia/TriviaResultSummaryCard.jsx');
    const cardCss = read('src/components/trivia/TriviaResultSummaryCard.module.css');
    const strategySrc = read('src/components/trivia/StrategyTrivia.jsx');
    const dailySrc = read('src/components/trivia/daily/DailyTriviaBroadcast.jsx');
    const phase9Src = read('src/components/trivia/phase9/Phase9SettlementReceipt.jsx');

    assert.doesNotThrow(() => parse(cardJsx, { sourceType: 'module', plugins: ['jsx'] }));
    assert.match(cardJsx, /data-trivia-summary-card="metallic-3d"/);
    assert.match(cardJsx, /data-session-id=\{sessionId \|\| undefined\}/);
    assert.match(cardJsx, /data-result-hash=\{resultHash \|\| undefined\}/);
    assert.match(cardCss, /chrome-readout\.webp/);
    assert.match(cardCss, /chrome-stat\.webp/);
    assert.doesNotMatch(cardCss.replace(/\/\*[\s\S]*?\*\//g, ''), /:hover/);
    assert.doesNotMatch(cardCss, /#f5c860/i, 'metallic summary card must use canonical #SMARTERDESIGN chrome/ice palette, zero forbidden gold');

    const FORBIDDEN_RAW_RECEIPT_LABELS = /\b(Run Receipt|Settlement Reference|Score Record|Settlement Request|Result Hash|Diamond Transaction Record)\b/;
    for (const [name, src] of [
        ['TriviaResultSummaryCard.jsx', cardJsx],
        ['StrategyTrivia.jsx', strategySrc],
        ['DailyTriviaBroadcast.jsx', dailySrc],
        ['Phase9SettlementReceipt.jsx', phase9Src],
    ]) {
        assert.doesNotMatch(src, FORBIDDEN_RAW_RECEIPT_LABELS, `${name} must never visibly render raw UUID/hash receipt labels`);
    }

    assert.match(strategySrc, /<TriviaResultSummaryCard\b/);
    assert.match(dailySrc, /<TriviaResultSummaryCard\b/);
    assert.match(phase9Src, /<TriviaResultSummaryCard\b/);
});
