/**
 * Wave 2 Trivia Forensic Sweep & Hardening Guards (2026-12-01).
 *
 * One regression gate per root-caused defect fixed in Wave 2:
 *   H1  - Arcade Cash Out gates on answeredCount >= CASH_OUT_MIN_ANSWERED (6), never currentIndex >= 5
 *   H2  - TriviaGame initializes stakePot/stakePotRef from recoveredVerdicts via computeStakePot
 *   H3  - endless.js preserves settlementResult until serverRun.start() succeeds & renders loadError on gameover
 *   H4  - time-attack.js preserves result until serverRun.start() succeeds & renders startError on complete
 *   H5  - TriviaResult exposes PostSettlementReviewDrawer on all [mode].js modes and labels voided (-1) questions Voided
 *   H6  - [mode].js passes score: finalScore for Arcade rank and never fabricates Daily rank against streak holders
 *   H8  - time-attack.js and mixed.js guard active runs against same-identity auth refresh resets
 *   M1  - TriviaLobby deletes pvpRatingsFetchCache on non-OK/unsuccessful responses (stops session cache poisoning)
 *   M2  - TriviaLobby resets isRouting on router routeChangeComplete/routeChangeError and pageshow
 *   M3  - [mode].js includes dailyBonusDiamonds in busEmit.diamondsEarned; achievements.js emits busEmit.diamondsEarned on claim
 *   M4  - achievements.js refreshes quietly on focus when authoritative read is already loaded (preserves StreakFreezeWidget)
 *   M5  - study.js clears masteredIds on sign-out/account switch and includes 2/2 Revenge-graduated items in Mastered tab
 *   M6  - stats.js preserves 2-day gap streak when streakShields >= 1, surfaces freezeError/shieldError, clarifies All-Time mastery
 *   M7  - leaderboard.js filters trivia_scores realtime by mode, debounces reloads, tailors 503 PvP copy, clears pvpViewer
 *   M8  - time-attack.js Fastest Minds fetches .limit(50) before deduplicating distinct users to top 10
 *   M9  - TriviaGame and StrategyTrivia pause auto-advance when a modal dialog is open
 *   M10 - TriviaGame Arcade timer-expiry guards against isAnswerPending
 *   M11 - [mode].js wires onInvalidQuestionRefresh for all serverGraded modes
 *   M12 - ClubTriviaNightsPanel requires inline confirmation before submitting unanswered (-1) slots
 *   M15 - StreakFreezeWidget disables Buy when inventory read failed; /admin/trivia-pool aligns SSR admin/superadmin/god roles
 *   M16 - TriviaResult prefers authoritative server diamondsEarned over client stakePot
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { CASH_OUT_MIN_ANSWERED, computeStakePot } from '../src/lib/trivia/arcadeStakes.js';

const ROOT = process.cwd();
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('H1, H2, M9, M10: TriviaGame uses shared CASH_OUT_MIN_ANSWERED, recovers stakePot, pauses auto-advance for modals, and guards timer expiry on isAnswerPending', () => {
    assert.equal(CASH_OUT_MIN_ANSWERED, 6);
    const recovered = computeStakePot([
        { questionIndex: 0, result: 'correct' },
        { questionIndex: 1, result: 'correct' },
        { questionIndex: 2, result: 'correct' },
        { questionIndex: 3, result: 'correct' },
    ]);
    assert.equal(recovered.pot, 1 + 2 + 3 + 4 * 2);
    assert.equal(recovered.answered, 4);

    const game = read('src/components/trivia/TriviaGame.jsx');
    assert.match(game, /import \{ CASH_OUT_MIN_ANSWERED, STAKE_VALUES, computeStakePot \} from '\.\.\/\.\.\/lib\/trivia\/arcadeStakes';/);
    assert.match(game, /const \[stakePot, setStakePot\] = useState\(recoveredStakePot\);/, 'H2: stakePot initialized from recovered verdicts');
    assert.match(game, /const stakePotRef = useRef\(recoveredStakePot\);/, 'H2: stakePotRef initialized from recovered verdicts');
    assert.match(game, /answeredCount >= CASH_OUT_MIN_ANSWERED/, 'H1: Cash Out requires >= CASH_OUT_MIN_ANSWERED (6) answered');
    assert.doesNotMatch(game, /currentIndex >= 5 && stakePot > 0/, 'H1: off-by-one currentIndex >= 5 never returns');
    assert.match(game, /if \(!timeLimit \|\| timeRemaining > 0 \|\| isGameActive \|\| isAnswerPending\) return;/, 'M10: timer expiry waits for in-flight answer');
    assert.match(game, /document\.querySelector\('\[role="dialog"\]\[aria-modal="true"\]:not\(\[data-reveal-dialog="true"\]\)'\)/, 'M9: TriviaGame pauses auto-advance when non-reveal modal is open');

    const strategy = read('src/components/trivia/StrategyTrivia.jsx');
    assert.match(strategy, /document\.querySelector\('\[role="dialog"\]\[aria-modal="true"\]:not\(\[data-reveal-dialog="true"\]\)'\)/, 'M9: StrategyTrivia pauses auto-advance when non-reveal modal is open');
});

test('H3, H4, H8, M8: endless, time-attack, and mixed preserve terminal results on failed restart, guard active runs on auth refresh, and dedupe scores before limiting', () => {
    const endless = read('pages/hub/trivia/endless.js');
    const startIdx = endless.indexOf('served = await serverRun.start({ count: QUESTIONS_PER_SESSION });');
    const resetIdx = endless.indexOf('setSettlementResult(null);', startIdx);
    assert.ok(startIdx > 0 && resetIdx > startIdx, 'H3: endless resets settlementResult only AFTER serverRun.start() succeeds');
    assert.match(endless, /<h2 id="endless-results-title">Endless Run Complete<\/h2>\s*\{loadError && \(/, 'H3: endless renders loadError visibly on gameover');

    const ta = read('pages/hub/trivia/time-attack.js');
    const taStartIdx = ta.indexOf('served = await serverRun.start({ count: QUESTIONS_PER_SESSION });');
    const taResetIdx = ta.indexOf('setResult(null);', taStartIdx);
    assert.ok(taStartIdx > 0 && taResetIdx > taStartIdx, 'H4: time-attack resets result only AFTER serverRun.start() succeeds');
    assert.match(ta, /<h2 id="time-attack-results-title">Time Is Up<\/h2>\s*\{startError && \(/, 'H4: time-attack renders startError visibly on complete');
    assert.match(ta, /const keepActiveRunMounted = !identityChanged[\s\S]{0,120}if \(!keepActiveRunMounted\) setPageLoading\(true\);/, 'H8: time-attack keeps active run mounted on same-identity auth refresh');
    assert.match(ta, /leaderboard\?panel=time-attack/);
    const taBoard = read('pages/api/trivia/leaderboard.js');
    assert.match(taBoard, /\.eq\('mode', 'time-attack'\)[\s\S]{0,240}\.range\(start, start \+ 99\);/, 'M8: read 100 scores at a time until ten distinct players qualify');
    assert.match(taBoard, /!best.has\(entry.user_id\)[\s\S]{0,90}best.size >= 10/);

    const mixed = read('pages/hub/trivia/mixed.js');
    assert.match(mixed, /const gameStateRef = useRef\(gameState\);/, 'H8: mixed tracks gameStateRef');
    assert.match(mixed, /if \(identityChanged \|\| gameStateRef\.current === 'loading'\) \{\s*setGameState\('ready'\);\s*\}/, 'H8: mixed never kicks an active run back to ready on same-identity auth refresh');
});

test('H5, H6, M3, M11, M16: TriviaResult and [mode].js prefer authoritative diamonds, expose verified review, label voided, fix Arcade/Daily rank, and wire refresh', () => {
    const resultSrc = read('src/components/trivia/TriviaResult.jsx');
    assert.match(resultSrc, /const baseAwardedDiamonds = Number\.isFinite\(Number\(diamondsEarned\)\)/, 'M16: prefers authoritative server diamondsEarned over client stakePot');
    assert.match(resultSrc, /\{canReview \? 'Verified Explanations & Study' : 'Review Answers'\}/, 'H5: PostSettlementReviewDrawer reachable alongside inline review');
    assert.match(resultSrc, /const isVoided = q\?\.correct_index === -1;/, 'H5: detects voided questions');
    assert.match(resultSrc, /isVoided \? 'Voided' : wasSkipped \? 'Skipped' : isCorrect \? 'Correct' : 'Incorrect'/, 'H5: labels voided questions Voided');

    const modeSrc = read('pages/hub/trivia/[mode].js');
    assert.match(modeSrc, /const totalCredited = \(Number\(serverResult\.diamondsAwarded\) \|\| 0\) \+ dailyBonusDiamonds;/, 'M3: busEmit includes dailyBonusDiamonds');
    assert.match(modeSrc, /setResult\(\{\s*mode,\s*score: finalScore,/, 'H6: passes score: finalScore for Arcade rank');
    assert.doesNotMatch(modeSrc, /const roundAcc = Math\.round\(\(\(Number\(result\.correctCount\) \|\| 0\) \/ Number\(result\.totalQuestions\)\) \* 100\);/, 'H6: fabricated Daily accuracy-vs-streak rank removed');
    assert.match(modeSrc, /onInvalidQuestionRefresh=\{serverGraded \? resumeDailyRun : null\}/, 'M11: wires invalid-question refresh for all serverGraded modes');
});

test('M1, M2, M3, M4, M5, M6, M7: Lobby cache/routing, Achievements bus/focus, Study mastered/revenge, Stats shield/errors, Leaderboard realtime', () => {
    const lobby = read('src/components/trivia/TriviaLobby.jsx');
    assert.match(lobby, /if \(!response\.ok\) \{\s*pvpRatingsFetchCache\.delete\(cacheKey\);/, 'M1: clears pvpRatingsFetchCache on non-OK response');
    assert.match(lobby, /if \(payload\?\.success !== true\) \{\s*pvpRatingsFetchCache\.delete\(cacheKey\);/, 'M1: clears pvpRatingsFetchCache on unsuccessful JSON');
    assert.match(lobby, /router\.events\?\.on\?\.\('routeChangeComplete', resetRouting\)/, 'M2: resets isRouting on routeChangeComplete');
    assert.match(lobby, /window\.addEventListener\('pageshow', resetRouting\)/, 'M2: resets isRouting on bfcache pageshow');

    const ach = read('pages/hub/trivia/achievements.js');
    assert.match(ach, /busEmit\.diamondsEarned\(authoritative\.settledDiamonds, 'Trivia Achievement'\)/, 'M3: emits diamondsEarned on settled achievement claim');
    assert.match(ach, /if \(!hasAuthoritativeRead\.current\) \{\s*setIsLoading\(true\);\s*\}/, 'M4: quiet focus refresh does not unmount StreakFreezeWidget');

    const study = read('pages/hub/trivia/study.js');
    assert.match(study, /setSpacedMap\(\{\}\);|setMasteredIds\(\[\]\);/, 'M5: clears SRS/mastered state on sign-out/account switch');
    assert.match(study, /isMastered|isRevengeGraduated/, 'M5: Mastered tab includes graduated/Box-5 cards');

    const stats = read('pages/hub/trivia/stats.js');
    assert.match(stats, /if \(days === 2 && Number\(streakShields\) >= 1\) return value;/, 'M6: streak calculator honors streak shields on 2-day gap');
    assert.match(stats, /if \(freezeError\) partial\.push\(/, 'M6: surfaces freezeError in partialReasons');
    assert.match(stats, /if \(shieldError\) partial\.push\(/, 'M6: surfaces shieldError in partialReasons');
    assert.match(stats, /Based On Your All-Time Verified Category Mastery\./, 'M6: clarifies all-time category mastery scope');

    const lb = read('pages/hub/trivia/leaderboard.js');
    assert.match(lb, /filter: `mode=eq\.\$\{validMode\}`/, 'M7: filters realtime trivia_scores subscription by mode');
    assert.match(lb, /scheduleReload/, 'M7: debounces realtime leaderboard reloads');
    assert.match(lb, /Ranked PvP Elo Ratings Are Not Available Right Now\./, 'M7: tailored 503 copy for PvP Elo board');
});

test('M12 & M15: ClubTriviaNightsPanel incomplete confirmation, StreakFreezeWidget readError guard, and admin/trivia-pool SSR role parity', () => {
    const club = read('src/components/trivia/ClubTriviaNightsPanel.jsx');
    assert.match(club, /const unansweredCount = selectedAnswers\.filter\(/, 'M12: checks unanswered slots before submit');
    assert.match(club, /Confirm Submit Anyway/, 'M12: requires explicit second tap to submit incomplete answers');

    const freeze = read('src/components/trivia/StreakFreezeWidget.jsx');
    assert.match(freeze, /Boolean\(readError && !inventory\)/, 'M15: disables Buy Streak Freeze when vault read failed');

    const adminPool = read('pages/admin/trivia-pool.js');
    assert.match(adminPool, /select\('is_admin, role'\)/, 'M15: SSR selects profile role alongside is_admin');
    assert.match(adminPool, /\['admin', 'superadmin', 'god'\]\.includes\(normalizedRole\)/, 'M15: aligns SSR roles with /api/admin/trivia-pool-status');
});
