/**
 * GHOST OPPONENT - Simulated "live" opponent for trivia games
 * Shows an avatar + name + running score alongside the player.
 * Opponent "answers" with realistic delays and ~55% accuracy
 * (so the player wins ~60% of the time - positive dopamine loop).
 */

import { useState, useEffect, useRef } from 'react';

// ══ Realistic poker player names ══
const OPPONENT_NAMES = [
    'AcesHighMike', 'RiverRat_22', 'PokerShark99', 'TheNut$',
    'All1nAndy', 'FoldQueen', 'ChipDust42', 'Bluff_Daddy',
    'PocketKings_J', 'SetMiner88', 'FloatTheFlop', 'StackEmUp',
    'BigSlick_Pro', 'ColdDeck_Chris', 'TiltMaster', 'NittyNate',
    'SuitedAce', 'RunItTwice', 'ValueBet_V', 'CrushTheTable',
    'WSOP_Dreamer', 'GTO_Grinder', 'TripleBrrl', 'FishHunter',
];

function getOpponent(seed) {
    const nameIdx = Math.abs(seed) % OPPONENT_NAMES.length;
    return {
        name: OPPONENT_NAMES[nameIdx],
    };
}

// Difficulty-scaled "thinking" time. A believable opponent hesitates longer on
// a hard question than on an easy one - the old flat 1-4s felt mechanical.
function answerDelayFor(difficulty) {
    switch (String(difficulty || '').toLowerCase()) {
        case 'easy': return 800 + Math.random() * 1400; // 0.8-2.2s
        case 'hard': return 2000 + Math.random() * 3000; // 2.0-5.0s
        case 'medium': return 1400 + Math.random() * 2400; // 1.4-3.8s
        default: return 1000 + Math.random() * 3000; // 1.0-4.0s
    }
}

export default function GhostOpponent({
    totalQuestions = 10,
    currentQuestionIndex = 0,
    playerCorrectCount = 0,
    isGameActive = true,
    realAccuracy = null, // Community accuracy from trivia_scores (0-1), null = fallback
    questionDifficulty = null, // optional: 'easy' | 'medium' | 'hard'
    friendGhost = null, // optional real friend-ghost run: { displayName, perQuestionOutcomes, avgMsPerQuestion }
    onOpponentResult, // callback: (opponentScore, opponentName) when game ends
    onScoreUpdate, // live callback: (opponentScore, opponentName) whenever progress advances
    onUpdate, // alias for onScoreUpdate
    scoreStateRef = null, // optional ref updated synchronously with { score, name, flush }
}) {
    const [fallbackOpponent, setFallbackOpponent] = useState(null);
    useEffect(() => {
        setFallbackOpponent(getOpponent(Date.now()));
    }, []);
    const opponent = friendGhost?.displayName
        ? { name: `${friendGhost.displayName} (Ghost)` }
        : (fallbackOpponent || { name: 'Opponent' });
    const friendGhostRef = useRef(friendGhost);
    friendGhostRef.current = friendGhost;
    const [opponentScore, setOpponentScore] = useState(0);
    const [opponentAnswered, setOpponentAnswered] = useState(false);
    const [opponentCorrect, setOpponentCorrect] = useState(null);
    const [showReaction, setShowReaction] = useState(false);
    const answeredQuestionsRef = useRef(new Set());

    // Use real community accuracy if available, otherwise 55% default
    const accuracy = realAccuracy != null ? Math.max(0.35, Math.min(0.75, realAccuracy)) : 0.55;

    // Latest values for use inside cleanup, which must not close over a stale
    // render (accuracy in particular arrives asynchronously).
    const accuracyRef = useRef(accuracy);
    accuracyRef.current = accuracy;
    const scoreRef = useRef(0);
    const opponentNameRef = useRef(opponent.name);
    opponentNameRef.current = opponent.name;
    const currentQuestionIndexRef = useRef(currentQuestionIndex);
    currentQuestionIndexRef.current = currentQuestionIndex;
    const onScoreUpdateRef = useRef(onScoreUpdate || onUpdate || null);
    onScoreUpdateRef.current = onScoreUpdate || onUpdate || null;

    const emitLiveProgress = () => {
        const snapshot = { score: scoreRef.current, name: opponentNameRef.current };
        if (scoreStateRef && typeof scoreStateRef === 'object') {
            scoreStateRef.current = {
                ...snapshot,
                flush: () => {
                    applyOpponentAnswer(currentQuestionIndexRef.current);
                    return { score: scoreRef.current, name: opponentNameRef.current };
                },
            };
        }
        if (typeof onScoreUpdateRef.current === 'function') {
            onScoreUpdateRef.current(snapshot.score, snapshot.name);
        }
    };

    const applyOpponentAnswer = (questionIndex) => {
        if (answeredQuestionsRef.current.has(questionIndex)) return null;
        answeredQuestionsRef.current.add(questionIndex);
        const ghostSplits = friendGhostRef.current?.perQuestionOutcomes;
        const correct = Array.isArray(ghostSplits) && ghostSplits[questionIndex]
            ? Boolean(ghostSplits[questionIndex].correct)
            : Math.random() < accuracyRef.current;
        if (correct) {
            scoreRef.current += 1;
            if (isMountedRef.current) {
                setOpponentScore(scoreRef.current);
            }
        }
        emitLiveProgress();
        return correct;
    };

    // Simulate opponent answering each question.
    // Phase 69: track inner reaction-hide setTimeout so it gets cleared
    // alongside the outer timer on unmount/dep-change. Was previously
    // firing setShowReaction(false) on an unmounted component when user
    // navigated away mid-reaction-flash.
    const reactionHideTimerRef = useRef(null);
    const isMountedRef = useRef(true);
    useEffect(() => {
        isMountedRef.current = true;
        emitLiveProgress();
        return () => { isMountedRef.current = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        emitLiveProgress();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [opponent.name]);

    useEffect(() => {
        if (!isGameActive || answeredQuestionsRef.current.has(currentQuestionIndex)) return undefined;

        setOpponentAnswered(false);
        setOpponentCorrect(null);
        setShowReaction(false);

        const splitElapsed = Number(friendGhostRef.current?.perQuestionOutcomes?.[currentQuestionIndex]?.elapsedMs);
        const avgGhostMs = Number(friendGhostRef.current?.avgMsPerQuestion);
        const delay = Number.isFinite(splitElapsed) && splitElapsed > 0
            ? Math.max(700, Math.min(7500, Math.round(splitElapsed)))
            : Number.isFinite(avgGhostMs) && avgGhostMs > 0
                ? Math.max(700, Math.min(7500, Math.round(avgGhostMs)))
                : answerDelayFor(questionDifficulty);
        const timer = setTimeout(() => {
            const correct = applyOpponentAnswer(currentQuestionIndex);
            if (correct === null) return;
            setOpponentCorrect(correct);
            setOpponentAnswered(true);
            setShowReaction(true);

            // Hide reaction after 1.5s - tracked in ref so cleanup can clear.
            if (reactionHideTimerRef.current) clearTimeout(reactionHideTimerRef.current);
            reactionHideTimerRef.current = setTimeout(() => setShowReaction(false), 1500);
        }, delay);

        const questionIndexAtSetup = currentQuestionIndex;
        return () => {
            clearTimeout(timer);
            if (reactionHideTimerRef.current) clearTimeout(reactionHideTimerRef.current);
            // A fast player advances the question (arcade auto-advances 800ms
            // after answering) long before the ghost's 1-4s timer fires. The
            // old cleanup simply dropped that answer, so the "opponent" ended
            // most games on ~0 points and the intended ~60% win rate collapsed
            // into a hollow guaranteed win. Resolve the pending answer now
            // instead of discarding it.
            if (isMountedRef.current) applyOpponentAnswer(questionIndexAtSetup);
        };
    }, [currentQuestionIndex, isGameActive, questionDifficulty]);

    // Report final score + name when game ends. Read from the ref so a
    // just-resolved final answer is included rather than a stale state value.
    const reportedRef = useRef(false);
    useEffect(() => {
        if (isGameActive || reportedRef.current || !onOpponentResult) return;
        reportedRef.current = true;
        onOpponentResult(scoreRef.current, opponent.name);
    }, [isGameActive, onOpponentResult, opponent.name]);

    const playerLeading = playerCorrectCount > opponentScore;
    const tied = playerCorrectCount === opponentScore;
    const opponentLeading = !playerLeading && !tied;
    const opponentStatus = !isGameActive
        ? 'Finished'
        : showReaction
            ? (opponentCorrect ? 'Correct' : 'Wrong')
            : opponentAnswered
                ? 'Answered'
                : 'Thinking';
    const statusInk = showReaction && isGameActive
        ? (opponentCorrect ? 'tc-ink--green' : 'tc-ink--red')
        : 'tc-ink--muted';

    // Printed on the console glass as two label / value rows with an
    // engraved rule between them. No avatar, badge or bar is drawn.
    return (
        <div
            className="ghost-opponent"
            data-friend-ghost={friendGhost ? 'true' : undefined}
            role="group"
            aria-label={`Head To Head Over ${Math.max(1, totalQuestions)} Questions`}
        >
            <ul className="tc-rows ghost-opponent__rows">
                <li className="tc-row ghost-opponent__row">
                    <span className="tc-row__label">You</span>
                    <span className={`tc-row__value ${playerLeading ? 'tc-ink--green' : 'tc-ink--silver'}`}>
                        {playerCorrectCount} Correct
                    </span>
                </li>
                <li className="tc-row ghost-opponent__row">
                    <span className={`tc-row__label ghost-opponent__name${friendGhost ? ' tc-ink--cyan' : ''}`}>
                        {opponent.name}
                    </span>
                    <span className="tc-row__value ghost-opponent__value">
                        <span className={`ghost-opponent__status ${statusInk}`} aria-live="polite">{opponentStatus}</span>
                        <span className={opponentLeading ? 'tc-ink--green' : 'tc-ink--silver'}>{opponentScore} Correct</span>
                    </span>
                </li>
            </ul>
        </div>
    );
}
