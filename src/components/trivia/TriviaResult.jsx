/**
 * TRIVIA RESULT - Unified Club Arena 3D Metallic Summary Card results screen.
 *
 * Renders ONE cohesive <TriviaResultSummaryCard> with all rich mode telemetry
 * (Score Ring, Accuracy %, Diamonds Won including Daily Bonus, Streak,
 * Personal Best, Time, Ghost Opponent verdict, Skipped/Voided notes, and
 * non-visible sessionId/resultHash verification metadata), plus uniform
 * centered full-width metallic action plates inside the card.
 *
 * actionsInFooter (additive, default false): when the page prints Back To
 * Lobby and Play Again on the console's own painted plates, this component
 * omits those footer actions and keeps body-level actions inside the card.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { formatTriviaDisplayNumber } from '../../lib/trivia/formatTriviaDisplayNumber';
import { buildSpoilerFreeShareGrid } from '../../lib/trivia/studySpacedRepetition.mjs';
import {
    buildTriviaResultCardUrl,
    downloadResultCardAsPng,
    sanitizeCardFilenameBase,
} from '../../lib/trivia/resultCardDownload.mjs';
import { triggerTriviaHaptic } from '../../lib/trivia/triviaHaptics';
import TriviaResultSummaryCard from './TriviaResultSummaryCard';
import ShareResultCardModal from './ShareResultCardModal';
import PostSettlementReviewDrawer from './PostSettlementReviewDrawer';
import * as audio from '../../lib/trivia/triviaAudio';

// confetti loaded lazily on first use
let _confetti = null;
async function fireConfetti(opts) {
    try {
        if (!_confetti) {
            const m = await import('canvas-confetti');
            _confetti = m.default || m;
        }
        _confetti(opts);
    } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
    }
}

const MODE_TITLES = {
    daily: 'Daily Trivia',
    arcade: 'Quick Stakes Arcade',
    history: 'Poker History',
    rules: 'Poker Rules',
    pro: 'Pro Knowledge',
    mtt: 'MTT Strategy',
    cash: 'Cash Games',
    icm: 'ICM & Chip EV',
    gto: 'GTO Scenarios',
};

export default function TriviaResult({
    mode,
    modeTitle = null,
    correctCount,
    totalQuestions,
    timeSpent,
    timeRemaining,
    xpEarned, // legacy prop - ignored, kept for backward compat
    diamondsEarned,
    streak,
    streakMultiplier = 1,
    isPerfect: isPerfectProp,
    showSpinButton = false,
    showDoubleButton = false,
    onPlayAgain,
    onSpinWheel,
    onDoubleOrNothing,
    onGoHome,
    // Ghost opponent & stakes props
    opponentScore = null,
    opponentName = null,
    stakePot = 0,
    cashedOut = false,
    // Review mode props
    questions = null,
    answers = null,
    // Reward-transparency props (all optional)
    rawDiamonds = null,
    capReached = false,
    timeBonusAwarded = null,
    dailyBonusDiamonds = 0,
    showDailyBonusRow = false,
    personalBest = null,
    beatPersonalBest = false,
    actionsInFooter = false,
    sessionId = null,
    resultHash = null,
    voidedCount = 0,
    skippedCount: skippedCountProp = null,
    verifiedLabel = 'Verified',
    receiptMissing = false,
    settled = true,
    playerName = '',
    userDiamonds = null,
    isVip = false,
    arcadeTicketCount = 0,
    dailyRank = null,
    beatPercentile = null,
    dailyPercentile = null,
}) {
    const safeTotal = Number.isFinite(totalQuestions) && totalQuestions > 0 ? totalQuestions : 0;
    const safeCorrect = Number.isFinite(correctCount) && correctCount > 0 ? correctCount : 0;
    const accuracy = safeTotal > 0 ? Math.round((safeCorrect / safeTotal) * 100) : 0;
    const isPerfect = safeTotal > 0 && (isPerfectProp || safeCorrect === safeTotal);
    const isArcade = mode === 'arcade';

    // Skipped questions (sentinels: -1 skip hint, -2 skip lifeline) are neither
    // right nor wrong - surface the count instead of hiding it inside "wrong".
    const inferredSkippedCount = Array.isArray(answers)
        ? answers.filter((a) => a === -1 || a === -2).length
        : 0;
    const effectiveSkippedCount = Number.isFinite(Number(skippedCountProp))
        ? Math.max(0, Number(skippedCountProp))
        : inferredSkippedCount;

    // Review & modal state
    const [showReview, setShowReview] = useState(false);
    const [shareCardOpen, setShareCardOpen] = useState(false);
    const [verifiedReviewOpen, setVerifiedReviewOpen] = useState(false);
    const [gridCopiedNote, setGridCopiedNote] = useState('');
    const [challengeLinkCopied, setChallengeLinkCopied] = useState(false);
    const [duelChallengeCopied, setDuelChallengeCopied] = useState(false);
    const challengeCopyTimerRef = useRef(null);
    const duelCopyTimerRef = useRef(null);
    const canReview = Boolean(Array.isArray(questions) && Array.isArray(answers) && questions.length > 0);
    const canOpenSettledReview = Boolean(sessionId && settled !== false);

    const shareGrid = useMemo(() => {
        if (!Array.isArray(questions) || !Array.isArray(answers) || questions.length === 0) return '';
        return questions.slice(0, 20).map((q, idx) => {
            const ans = answers[idx];
            if (q?.correct_index === -1) return 'S';
            if (ans === -1 || ans === -2 || ans === undefined || ans === null) return 'S';
            return ans === q?.correct_index ? 'C' : 'W';
        }).join('');
    }, [answers, questions]);

    const baseAwardedDiamonds = Number.isFinite(Number(diamondsEarned))
        ? Math.max(0, Number(diamondsEarned))
        : Math.max(0, Number(stakePot) || 0);
    const shownDailyBonus = showDailyBonusRow ? Math.max(0, Number(dailyBonusDiamonds) || 0) : 0;
    const totalAwardedDiamonds = baseAwardedDiamonds + shownDailyBonus;

    useEffect(() => {
        if (accuracy >= 70) {
            fireConfetti({
                particleCount: isPerfect ? 200 : 80,
                spread: 70,
                origin: { y: 0.6 },
                // Schema inks only; canvas-confetti's default palette is off-schema.
                colors: isPerfect ? ['#86daff', '#f02849', '#c8ffd2', '#45adff'] : ['#45adff', '#86daff', '#e4e7ec'],
                disableForReducedMotion: true,
            });
        }

        let flawlessTimer = null;
        let kaChingTimer = null;

        if (isPerfect) {
            audio.victoryFanfare();
            triggerTriviaHaptic('victory');
            flawlessTimer = setTimeout(() => {
                fireConfetti({
                    particleCount: 100,
                    spread: 100,
                    origin: { y: 0.4 },
                    colors: ['#86daff', '#45adff', '#f4f7fb'],
                    disableForReducedMotion: true,
                });
            }, 800);
        }

        if (totalAwardedDiamonds > 0) {
            kaChingTimer = setTimeout(() => {
                audio.cashOutKaChing();
            }, 450);
        }

        return () => {
            if (flawlessTimer) clearTimeout(flawlessTimer);
            if (kaChingTimer) clearTimeout(kaChingTimer);
            if (challengeCopyTimerRef.current) clearTimeout(challengeCopyTimerRef.current);
            if (duelCopyTimerRef.current) clearTimeout(duelCopyTimerRef.current);
        };
    }, []);

    // Only surface an arcade time bonus when the award genuinely contained one.
    const ARCADE_MAX_TIME_BONUS = 10;
    const inferredTimeBonus = (isArcade && stakePot <= 0 && !cashedOut && accuracy >= 50 && timeRemaining > 0)
        ? Math.min(ARCADE_MAX_TIME_BONUS, Math.floor(timeRemaining / 6))
        : 0;
    const shownTimeBonus = Number.isFinite(timeBonusAwarded)
        ? Math.max(0, timeBonusAwarded)
        : (capReached ? 0 : inferredTimeBonus);

    let subtitleNote = null;
    if (capReached && Number.isFinite(rawDiamonds)) {
        subtitleNote = `Daily Earning Cap Reached: ${formatTriviaDisplayNumber(diamondsEarned)} Of ${formatTriviaDisplayNumber(rawDiamonds)} Diamonds Awarded. Come Back Tomorrow For Full Rewards!`;
    } else if (isArcade && shownTimeBonus > 0) {
        subtitleNote = `+${formatTriviaDisplayNumber(shownTimeBonus)} Bonus Diamonds For ${timeRemaining} Sec Remaining!`;
    }

    const resolvedModeTitle = modeTitle || MODE_TITLES[mode] || 'Poker Trivia';
    const showPlayAgain = isArcade || mode !== 'daily';
    const arcadePlayAgainLabel = isVip
        ? 'Play Again (Free For VIP)'
        : Number(arcadeTicketCount) > 0
            ? 'Play Again (Free Ticket)'
            : 'Play Again (10 Diamonds)';
    const settledSessionId = settled !== false ? sessionId : null;
    const [savingPng, setSavingPng] = useState(false);

    const directResultCardUrl = useMemo(
        () => buildTriviaResultCardUrl({
            mode: mode || 'daily',
            score: safeCorrect,
            total: safeTotal,
            diamonds: totalAwardedDiamonds,
            streak: streak || 0,
            player: playerName || 'Smarter.Poker Player',
            grid: shareGrid,
            sessionId: settledSessionId,
            settled: settled !== false,
        }),
        [mode, playerName, safeCorrect, safeTotal, settled, settledSessionId, shareGrid, streak, totalAwardedDiamonds],
    );

    const handleSaveResultPng = async () => {
        if (savingPng) return;
        setSavingPng(true);
        try {
            await downloadResultCardAsPng(directResultCardUrl, sanitizeCardFilenameBase(mode));
        } catch (_err) {
            if (typeof window !== 'undefined') window.open(directResultCardUrl, '_blank', 'noopener,noreferrer');
        } finally {
            setSavingPng(false);
        }
    };

    const handleCopyChallengeLink = async () => {
        const safeMode = String(mode || 'daily').trim() || 'daily';
        const cleanName = String(playerName || 'Player')
            .trim()
            .replace(/[^a-zA-Z0-9_-]/g, '_')
            .replace(/_+/g, '_')
            .replace(/^_|_$/g, '')
            .slice(0, 32) || 'Player';
        const challengeUrl = `https://smarter.poker/hub/trivia/${safeMode}?challengeFrom=${encodeURIComponent(cleanName)}&targetScore=${safeCorrect}&targetTotal=${safeTotal}`;
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(challengeUrl);
            }
            setChallengeLinkCopied(true);
            if (challengeCopyTimerRef.current) clearTimeout(challengeCopyTimerRef.current);
            challengeCopyTimerRef.current = setTimeout(() => {
                challengeCopyTimerRef.current = null;
                setChallengeLinkCopied(false);
            }, 2600);
        } catch {
            setChallengeLinkCopied(false);
        }
    };

    const handleShareDuelChallengeLink = async () => {
        const origin = typeof window !== 'undefined' && window.location?.origin
            ? window.location.origin
            : 'https://smarter.poker';
        const duelUrl = `${origin}/hub/trivia/tournaments?tab=challenges`;
        try {
            if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                await navigator.share({
                    title: 'Smarter.Poker 1v1 Trivia Challenge',
                    text: `I Just Scored ${safeCorrect}/${safeTotal} In ${resolvedModeTitle}. Challenge Me In 1v1 Poker Trivia:`,
                    url: duelUrl,
                });
                setDuelChallengeCopied(true);
                return;
            }
        } catch (err) {
            if (err?.name === 'AbortError') return;
        }
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(duelUrl);
            }
            setDuelChallengeCopied(true);
            if (duelCopyTimerRef.current) clearTimeout(duelCopyTimerRef.current);
            duelCopyTimerRef.current = setTimeout(() => {
                duelCopyTimerRef.current = null;
                setDuelChallengeCopied(false);
            }, 2600);
        } catch {
            setDuelChallengeCopied(false);
        }
    };

    const handleCopyShareGrid = async () => {
        const text = buildSpoilerFreeShareGrid({
            grid: shareGrid,
            mode: mode || 'daily',
            modeTitle: resolvedModeTitle,
            correct: safeCorrect,
            total: safeTotal,
            streak: !isArcade && streak > 0 ? streak : 0,
        });
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
                setGridCopiedNote('Spoiler-Free Grid Copied! Paste Anywhere To Challenge Friends.');
                return;
            }
        } catch {
            // Fall back to Share Result Card modal when clipboard is unavailable.
        }
        setShareCardOpen(true);
    };

    return (
        <div className="trivia-result">
            {receiptMissing && sessionId ? (
                <p className="trivia-console-copy tc-ink--red" role="alert">
                    The Server Grade Was Received, But Its Verified Confirmation Is Currently Unavailable.
                </p>
            ) : null}

            <TriviaResultSummaryCard
                modeTitle={resolvedModeTitle}
                correct={safeCorrect}
                total={safeTotal}
                diamondsAwarded={baseAwardedDiamonds}
                dailyBonusDiamonds={shownDailyBonus}
                userDiamonds={userDiamonds}
                streak={!isArcade && streak > 0 ? streak : null}
                streakMultiplier={streakMultiplier}
                timeSpent={timeSpent}
                personalBest={personalBest}
                beatPersonalBest={beatPersonalBest}
                opponentScore={opponentScore}
                opponentName={opponentName}
                skippedCount={effectiveSkippedCount}
                voidedCount={Math.max(0, Number(voidedCount) || 0)}
                verifiedLabel={verifiedLabel}
                sessionId={settledSessionId}
                resultHash={settled !== false ? resultHash : null}
                flawless={isPerfect}
                cashedOut={cashedOut}
                dailyRank={dailyRank}
                beatPercentile={beatPercentile}
                dailyPercentile={dailyPercentile}
                subtitleNote={subtitleNote}
            >
                {canReview ? (
                    <button
                        type="button"
                        className="review-toggle tc-word tc-ink--blue"
                        onClick={() => setShowReview(!showReview)}
                        aria-expanded={showReview}
                        aria-controls="trivia-result-review"
                    >
                        {showReview ? 'Hide Answers' : 'Review Answers'}
                    </button>
                ) : null}
                {canOpenSettledReview ? (
                    <button
                        type="button"
                        className="result-action result-action--verified-review tc-word tc-ink--blue"
                        onClick={() => setVerifiedReviewOpen(true)}
                    >
                        {canReview ? 'Verified Explanations & Study' : 'Review Answers'}
                    </button>
                ) : null}

                <button
                    type="button"
                    className="result-action result-action--share-card tc-word tc-ink--cyan"
                    onClick={() => setShareCardOpen(true)}
                >
                    Share Result Card
                </button>

                <button
                    type="button"
                    data-save-result-png="true"
                    className="result-action result-action--save-png tc-word tc-ink--cyan"
                    onClick={() => void handleSaveResultPng()}
                    disabled={savingPng}
                >
                    {savingPng ? 'Saving Result Card...' : 'Save Result Card (PNG)'}
                </button>

                {safeTotal > 0 ? (
                    <>
                        <Link
                            href="/hub/trivia/tournaments?tab=challenges&fromQuiz=1"
                            prefetch={false}
                            data-challenge-friend-cta="true"
                            className="result-action result-action--challenge-friend tc-word tc-ink--green"
                        >
                            Challenge A Friend
                        </Link>
                        <button
                            type="button"
                            className="result-action result-action--copy-duel-link tc-word tc-ink--cyan"
                            data-copy-duel-challenge-link="true"
                            onClick={() => void handleShareDuelChallengeLink()}
                        >
                            {duelChallengeCopied ? '1v1 Challenge Link Copied!' : 'Copy Challenge Link'}
                        </button>
                        <button
                            type="button"
                            className="result-action result-action--challenge-link tc-word tc-ink--green"
                            data-copy-challenge-link="true"
                            onClick={() => void handleCopyChallengeLink()}
                        >
                            {challengeLinkCopied ? 'Beat-My-Score Link Copied!' : 'Copy Beat-My-Score Link'}
                        </button>
                    </>
                ) : null}

                {challengeLinkCopied ? (
                    <p className="trivia-console-copy tc-ink--green" role="status" style={{ margin: '4px 0 0', textAlign: 'center' }}>
                        Challenge Link Copied! Send It To A Friend To Beat Your Score.
                    </p>
                ) : null}

                {shareGrid ? (
                    <button
                        type="button"
                        className="result-action result-action--share-grid tc-word tc-ink--blue"
                        data-copy-share-grid="true"
                        onClick={() => void handleCopyShareGrid()}
                    >
                        Copy Spoiler-Free Grid
                    </button>
                ) : null}

                {gridCopiedNote ? (
                    <p className="trivia-console-copy tc-ink--green" role="status" style={{ margin: '4px 0 0', textAlign: 'center' }}>
                        {gridCopiedNote}
                    </p>
                ) : null}

                {safeTotal > safeCorrect ? (
                    <Link
                        href="/hub/trivia/study?filter=due"
                        data-drill-todays-misses="true"
                        className="result-action result-action--study-misses tc-word tc-ink--blue"
                    >
                        Drill Today's Misses
                    </Link>
                ) : null}

                {showSpinButton && onSpinWheel ? (
                    <button
                        type="button"
                        className="result-action result-action--spin-wheel tc-word tc-ink--cyan"
                        onClick={onSpinWheel}
                    >
                        Spin Prize Wheel!
                    </button>
                ) : null}

                {showDoubleButton && onDoubleOrNothing ? (
                    <button
                        type="button"
                        className="result-action result-action--double tc-word"
                        onClick={onDoubleOrNothing}
                    >
                        Double Or Nothing ({formatTriviaDisplayNumber(diamondsEarned)} To {formatTriviaDisplayNumber(diamondsEarned * 2)} Diamonds)
                    </button>
                ) : null}

                {!actionsInFooter ? (
                    <Link href="/hub/trivia" className="result-action result-action--secondary tc-word">
                        Back To Lobby
                    </Link>
                ) : null}

                {!actionsInFooter && showPlayAgain ? (
                    <button
                        type="button"
                        className="result-action result-action--primary tc-word"
                        onClick={onPlayAgain}
                    >
                        {isArcade ? arcadePlayAgainLabel : 'Play Again'}
                    </button>
                ) : null}
            </TriviaResultSummaryCard>

            {canReview && showReview ? (
                <div className="review-list" id="trivia-result-review">
                    {questions.map((q, idx) => {
                        const userAnswer = answers[idx];
                        const isVoided = q?.correct_index === -1;
                        const wasSkipped = !isVoided && (userAnswer === -1 || userAnswer === -2 || userAnswer === undefined);
                        const isCorrect = !isVoided && !wasSkipped && userAnswer === q.correct_index;
                        const reviewClass = isVoided ? 'voided' : (wasSkipped ? 'skipped' : (isCorrect ? 'correct' : 'incorrect'));
                        return (
                            <div key={idx} className={`review-item ${reviewClass}`}>
                                <div className="review-q-header">
                                    <span className="review-q-num tc-label">Question {idx + 1}</span>
                                    <span className={`review-status ${isVoided || wasSkipped ? 'tc-ink--muted' : isCorrect ? 'tc-ink--green' : 'tc-ink--red'}`}>
                                        {isVoided ? 'Voided' : wasSkipped ? 'Skipped' : isCorrect ? 'Correct' : 'Incorrect'}
                                    </span>
                                </div>
                                <p className="review-question">{q.question}</p>
                                <ul className="review-options">
                                    {(q.options || []).map((opt, oi) => (
                                        <li
                                            key={oi}
                                            className={`review-option ${oi === q.correct_index ? 'is-correct' : ''} ${oi === userAnswer && oi !== q.correct_index ? 'is-wrong' : ''}`}
                                        >
                                            <span className="review-opt-letter">{String.fromCharCode(65 + oi)}</span>
                                            <span className="review-opt-text">{opt}</span>
                                            {oi === q.correct_index ? <span className="review-option-status tc-ink--green">Correct</span> : null}
                                            {oi === userAnswer && oi !== q.correct_index ? <span className="review-option-status tc-ink--red">Selected</span> : null}
                                        </li>
                                    ))}
                                </ul>
                                {q.explanation ? (
                                    <p className="review-explanation">{q.explanation}</p>
                                ) : null}
                            </div>
                        );
                    })}
                </div>
            ) : null}

            <ShareResultCardModal
                open={shareCardOpen}
                onClose={() => setShareCardOpen(false)}
                mode={mode || 'daily'}
                score={safeCorrect}
                total={safeTotal}
                diamonds={totalAwardedDiamonds}
                streak={streak || 0}
                player={playerName || 'Smarter.Poker Player'}
                grid={shareGrid}
                elapsedSeconds={Number.isFinite(Number(timeSpent)) && Number(timeSpent) > 0 ? Math.round(Number(timeSpent)) : null}
                sessionId={settled !== false ? sessionId : null}
            />

            {canOpenSettledReview ? (
                <PostSettlementReviewDrawer
                    open={verifiedReviewOpen}
                    onClose={() => setVerifiedReviewOpen(false)}
                    sessionId={sessionId}
                    title={`${resolvedModeTitle} Question Review`}
                />
            ) : null}
        </div>
    );
}
