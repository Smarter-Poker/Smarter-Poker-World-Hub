/**
 * Speed Drill Game — Extracted from memory-games.js for bundle splitting
 * Flash a hand → Pick the action → Build streaks!
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { motion } from 'framer-motion';
import { SoundEngine } from './GameEngine';
import { getRandomScenario, getRandomEnrichedScenario, pickWeightedHandFromScenario } from './ScenarioDatabase';
import { shareResult, savePersonalBest, getCoachingTip, getNextGameSuggestion } from '../utils/shareCard';
import { computeSpeedDrillAccuracy, gradeSpeedDrill } from '../lib/preflopRangeLab';
import { busEmit } from '../engine/EventBus';
import PositionWeaknessHeatmap from '../components/training/PositionWeaknessHeatmap';
import CircularTimer from '../components/training/CircularTimer';
import AnimatedAccuracyBar from '../components/training/AnimatedAccuracyBar';
import { recordSessionWeakness, recordHandResult } from '../utils/weaknessTracker';
import { getGamePowerUps, purchasePowerUp } from '../utils/powerUps';
import PowerUpBar from '../components/training/PowerUpBar';
import PreflopGuestSavePrompt from '../components/memory-games/PreflopGuestSavePrompt';
import { Heart, ShieldCheck, Zap } from 'lucide-react';
import { GameFrame, GameTopBar, GameIntro, GameResult, GameWeakness, GameNote, GameActions, GameShare, GameCoachTip, GameSuggestedNext, GameNextButton, gradeTone } from '../components/memory-games/PreflopGameKit';
// confetti loaded lazily
let _confetti = null;
async function fireConfetti(opts) { try { if (!_confetti) { const m = await import('canvas-confetti'); _confetti = m.default || m; } _confetti(opts); } catch (e) { console.warn('[App] Handled exception:', e); } }

export default function SpeedDrillGame({ level = 1, onExit, onSelectMode, onScoreUpdate, DiamondEngine, userId }) {
    const [gameState, setGameState] = useState('ready');
    const [currentHand, setCurrentHand] = useState(null);
    const [score, setScore] = useState(0);
    const [streak, setStreak] = useState(0);
    const [maxStreak, setMaxStreak] = useState(0);
    const [lives, setLives] = useState(3);
    const [timeRemaining, setTimeRemaining] = useState(3000);
    const [currentTimeLimit, setCurrentTimeLimit] = useState(3000);
    const [userAnswer, setUserAnswer] = useState(null);
    const [handsPlayed, setHandsPlayed] = useState(0);
    const [correctCount, setCorrectCount] = useState(0);
    const timerRef = useRef(null);
    const mistakesRef = useRef([]);
    const [usedPowerUps, setUsedPowerUps] = useState(new Set());
    const [activePowerUp, setActivePowerUp] = useState(null);
    const [streakFreezeAvailable, setStreakFreezeAvailable] = useState(false);
    const [doublePointsActive, setDoublePointsActive] = useState(false);
    const [eliminatedAction, setEliminatedAction] = useState(null);
    // Mixed-frequency grading verdict for the CURRENT reveal. The reveal UI
    // used to re-derive correctness as userAnswer === correctAction, which
    // contradicts handleAnswer's >=25%-frequency tolerance: a graded-correct
    // mixed action scored points and played the 'correct' sound while the
    // banner showed 'Wrong! Should X' in red. One verdict, stored once.
    const [lastAnswerCorrect, setLastAnswerCorrect] = useState(null);
    const availablePowerUps = getGamePowerUps('speed-drill');

    const INITIAL_TIME = 3000;
    const MIN_TIME = 1000;
    const TIME_DECREASE = 100;

    const getRandomHand = useCallback(() => {
        const scenario = getRandomEnrichedScenario(level);
        if (!scenario) return null;
        // Weighted hand selection: 50% in-range, 30% boundary, 20% any (including folds)
        return pickWeightedHandFromScenario(scenario);
    }, [level]);

    const startGame = useCallback(() => {
        const hand = getRandomHand();
        if (!hand) return;
        setCurrentHand(hand);
        setGameState('playing');
        setTimeRemaining(INITIAL_TIME);
        setCurrentTimeLimit(INITIAL_TIME);
        setScore(0);
        setStreak(0);
        setMaxStreak(0);
        setLives(3);
        setUserAnswer(null);
        setLastAnswerCorrect(null);
        setHandsPlayed(0);
        setCorrectCount(0);
        mistakesRef.current = [];
        setUsedPowerUps(new Set());
        setActivePowerUp(null);
        setStreakFreezeAvailable(false);
        setDoublePointsActive(false);
        setEliminatedAction(null);
        SoundEngine.play('levelUp');
    }, [getRandomHand]);

    const nextHand = useCallback(() => {
        const hand = getRandomHand();
        if (!hand) return;
        const newTimeLimit = Math.max(MIN_TIME, INITIAL_TIME - (streak * TIME_DECREASE));
        setCurrentHand(hand);
        setGameState('playing');
        setTimeRemaining(newTimeLimit);
        setCurrentTimeLimit(newTimeLimit);
        setUserAnswer(null);
        setLastAnswerCorrect(null);
        setEliminatedAction(null);
    }, [getRandomHand, streak]);

    const handleAnswer = useCallback((action) => {
        if (gameState !== 'playing' || !currentHand) return;
        clearInterval(timerRef.current);
        setUserAnswer(action);
        setHandsPlayed(prev => prev + 1);

        // Mixed-frequency grading: if solver frequencies available, any action
        // with >25% frequency counts as correct (mimics GTO Wizard tolerance)
        let isCorrect;
        if (currentHand.frequencies) {
            const actionFreq = currentHand.frequencies[action] || 0;
            isCorrect = actionFreq >= 0.25;
        } else {
            isCorrect = action === currentHand.correctAction;
        }
        setLastAnswerCorrect(isCorrect);

        if (isCorrect) {
            const multiplier = doublePointsActive ? 2 : 1;
            const pointsEarned = (100 + (streak * 10)) * multiplier;
            setScore(prev => prev + pointsEarned);
            setCorrectCount(prev => prev + 1);
            setStreak(prev => prev + 1);
            setMaxStreak(prev => Math.max(prev, streak + 1));
            SoundEngine.play(streak >= 2 ? 'combo' : 'correct');
            if (doublePointsActive) {
                setDoublePointsActive(false);
                setActivePowerUp(prev => (prev === 'DOUBLE_POINTS' ? null : prev));
            }
        } else {
            // Check for streak freeze
            if (streakFreezeAvailable) {
                setStreakFreezeAvailable(false);
                setActivePowerUp(prev => (prev === 'STREAK_FREEZE' ? null : prev));
                SoundEngine.play('correct'); // Softer sound - saved!
                // Don't lose life or streak
            } else {
                setStreak(0);
                setLives(prev => prev - 1);
                SoundEngine.play('wrong');
            }
            mistakesRef.current.push({ position: currentHand.scenario?.title || 'Unknown', hand: currentHand.hand, correct: currentHand.correctAction, picked: action });
            busEmit.decisionIncorrect(streak, { userAction: action, bestAction: currentHand.correctAction, scenario: currentHand.scenario });
        }

        // Record granular spot-type weakness data
        recordHandResult({
            position: currentHand.scenario?.position || 'UNK',
            spotType: currentHand.scenario?.spotType || 'rfi',
            hand: currentHand.hand,
            isCorrect,
            userAction: action,
            correctAction: currentHand.correctAction,
        });

        setGameState('revealed');
    }, [gameState, currentHand, streak, streakFreezeAvailable, doublePointsActive]);

    const handleNext = useCallback(() => {
        if (gameState !== 'revealed') return;
        if (lives > 0) {
            nextHand();
            return;
        }

        setGameState('gameover');
        SoundEngine.play('gameOver');
        const accuracy = computeSpeedDrillAccuracy(correctCount, handsPlayed);
        const grade = gradeSpeedDrill(accuracy);
        savePersonalBest('speed-drill', score, grade, accuracy);
        if (grade === 'S' || grade === 'A') fireConfetti({ particleCount: 120, spread: 80, origin: { y: 0.6 } });
        recordSessionWeakness('speed-drill', mistakesRef.current, handsPlayed);
        const diamondReward = Math.floor(score / 100);
        if (!userId && diamondReward > 0 && DiamondEngine) {
            void DiamondEngine.award(diamondReward).then(newBalance => {
                if (Number.isFinite(newBalance)) onScoreUpdate?.(newBalance);
            });
        }
    }, [gameState, lives, nextHand, correctCount, handsPlayed, score, DiamondEngine, onScoreUpdate, userId]);

    const handlePowerUp = useCallback(async (powerUp) => {
        if (!DiamondEngine || usedPowerUps.has(powerUp.id)) return;
        const purchase = await purchasePowerUp(powerUp, DiamondEngine);
        if (!purchase.success) return;
        setUsedPowerUps(prev => new Set([...prev, powerUp.id]));
        if (Number.isFinite(purchase.balance)) onScoreUpdate?.(purchase.balance);

        if (powerUp.id === 'STREAK_FREEZE') {
            setStreakFreezeAvailable(true);
            setActivePowerUp('STREAK_FREEZE');
        } else if (powerUp.id === 'DOUBLE_POINTS') {
            setDoublePointsActive(true);
            setActivePowerUp('DOUBLE_POINTS');
        } else if (powerUp.id === 'HINT_REVEAL') {
            setActivePowerUp(null);
            // Eliminate one strictly wrong answer (never eliminate a valid >=25% mixed action)
            if (currentHand) {
                const wrongActions = ['fold', 'call', 'raise', 'allin'].filter(a => {
                    if (a === currentHand.correctAction) return false;
                    if (currentHand.frequencies && (currentHand.frequencies[a] || 0) >= 0.25) return false;
                    return true;
                });
                if (wrongActions.length > 0) {
                    setEliminatedAction(wrongActions[Math.floor(Math.random() * wrongActions.length)]);
                }
            }
        }
        SoundEngine.play('levelUp');
    }, [DiamondEngine, usedPowerUps, onScoreUpdate, currentHand]);

    useEffect(() => {
        if (gameState === 'playing') {
            timerRef.current = setInterval(() => {
                setTimeRemaining(prev => {
                    if (prev <= 50) {
                        clearInterval(timerRef.current);
                        handleAnswer('timeout');
                        return 0;
                    }
                    return prev - 50;
                });
            }, 50);
        }
        return () => clearInterval(timerRef.current);
    }, [gameState, handleAnswer]);

    useEffect(() => {
        const handleKey = (e) => {
            const target = e.target instanceof Element ? e.target : null;
            if (target?.closest('button, a, input, select, textarea')) return;
            if (gameState === 'ready' && (e.key === ' ' || e.key === 'Enter')) {
                e.preventDefault();
                startGame();
            } else if (gameState === 'revealed' && (e.key === ' ' || e.key === 'Enter')) {
                e.preventDefault();
                handleNext();
            } else if (gameState === 'gameover' && (e.key === ' ' || e.key === 'Enter')) {
                e.preventDefault();
                startGame();
            } else if (gameState === 'playing') {
                if (e.key === '1') handleAnswer('fold');
                else if (e.key === '2') handleAnswer('call');
                else if (e.key === '3') handleAnswer('raise');
                else if (e.key === '4') handleAnswer('allin');
            }
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [gameState, handleAnswer, handleNext, startGame]);

    const timerPercent = (timeRemaining / currentTimeLimit) * 100;
    const timerColor = timerPercent > 50 ? '#f4f8ff' : timerPercent > 25 ? '#ff8a3d' : '#ff4444';

    return (
        <GameFrame style={{ textAlign: 'center' }}>
            <GameTopBar onExit={onExit} score={score} streak={streak} />

            {gameState === 'ready' && (
                <GameIntro icon={Zap} kicker="Free Local Practice" title="Speed Drill" onStart={startGame}>
                    Flash A Hand, Pick The Action, Build Streaks. Time Gets Shorter The Better You Do. Three Lives, So Do Not Lose Them.
                </GameIntro>
            )}

            {(gameState === 'playing' || gameState === 'revealed') && currentHand && (
                <>
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 8 }}>
                        <span className="sr-only">{lives} Lives Left</span>
                        {[0, 1, 2].map(i => (<span key={i} aria-hidden="true" style={{ display: 'inline-flex', color: i < lives ? '#ff5c74' : '#40576c' }}>{i < lives && streakFreezeAvailable && i === lives - 1 ? <ShieldCheck size={24} color="#86daff" /> : <Heart size={24} fill={i < lives ? '#ff5c74' : 'none'} />}</span>))}
                    </div>
                    <PowerUpBar
                        powerUps={availablePowerUps}
                        usedPowerUps={usedPowerUps}
                        activePowerUp={activePowerUp}
                        onActivate={handlePowerUp}
                        diamondBalance={DiamondEngine?.getBalance() || 0}
                        compact
                    />
                    <div style={{ fontSize: 15, color: '#bdd0e2', marginBottom: 16, fontWeight: 600 }}>{currentHand.scenario.title}</div>
                    <CircularTimer
                        percent={timerPercent}
                        color={timerColor}
                        size={200}
                        thickness={6}
                        isLow={timerPercent < 25}
                    >
                    <div style={{
                        width: 140, height: 100, background: 'linear-gradient(180deg, #0f2236, #050e18)',
                        border: `3px solid ${gameState === 'revealed' ? (lastAnswerCorrect ? '#f4f8ff' : '#ff4444') : '#00D4FF'}`,
                        borderRadius: 16, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                        boxShadow: '0 10px 40px rgba(0,0,0,0.5)',
                    }}>
                        <div style={{ fontSize: 42, fontFamily: "var(--font-rajdhani), 'Rajdhani'", fontWeight: 900, color: '#fff' }}>{currentHand.hand}</div>
                        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>
                            {currentHand.hand.length === 2 ? 'Pair' : currentHand.hand.endsWith('s') ? 'Suited' : 'Offsuit'}
                        </div>
                    </div>
                    </CircularTimer>
                    {gameState === 'revealed' && (
                        <div aria-live="assertive" style={{ marginBottom: 16, border: `2px solid ${lastAnswerCorrect ? '#f4f8ff' : '#ff5c74'}`, background: lastAnswerCorrect ? 'rgba(244,248,255,0.1)' : 'rgba(255,68,92,0.12)', padding: 14, borderRadius: 0 }}>
                            <div style={{ fontSize: 24, fontWeight: 900, color: lastAnswerCorrect ? '#f4f8ff' : '#ff5c74', marginBottom: 10, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                                {lastAnswerCorrect ? 'Correct' : 'Incorrect'}
                            </div>
                            <div style={{ color: 'rgba(255,255,255,0.78)', fontSize: 13 }}>Your Answer: {String(userAnswer).toUpperCase()}</div>
                            <div style={{ color: '#bde9ff', fontSize: 13, marginTop: 3 }}>Correct Answer: {currentHand.correctAction.toUpperCase()}</div>
                            <div style={{ color: 'rgba(255,255,255,0.52)', fontSize: 11, marginTop: 8 }}>This Result Will Stay Open Until You Click Next.</div>
                            {!lastAnswerCorrect && (
                                <img src={`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/gto-panels/panels/gto_${(currentHand.scenario?.position || 'utg').toLowerCase()}_${currentHand.correctAction}_${currentHand.scenario?.stackDepth || 100}bb.png`}
                                    alt="GTO Analysis" style={{ maxWidth: '100%', borderRadius: 12, border: '2px solid rgba(0,212,255,0.3)', marginTop: 8 }}
                                    onError={(e) => { e.target.style.display = 'none'; }} />
                            )}
                        </div>
                    )}
                    <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                        {[{ action: 'fold', bg: 'rgba(100,100,100,0.3)', border: '#666', color: '#fff', label: 'FOLD', key: '1' },
                          { action: 'call', bg: 'rgba(56,189,248,0.3)', border: '#38BDF8', color: '#38BDF8', label: 'CALL', key: '2' },
                          { action: 'raise', bg: 'rgba(239,68,68,0.3)', border: '#EF4444', color: '#EF4444', label: 'RAISE', key: '3' },
                          { action: 'allin', bg: 'rgba(168,85,247,0.3)', border: '#A855F7', color: '#f2f7ff', label: 'ALL-IN', key: '4' }].map(btn => {
                            const isElim = eliminatedAction === btn.action;
                            return (
                                <button key={btn.action} onClick={() => !isElim && handleAnswer(btn.action)} disabled={gameState !== 'playing' || isElim} style={{ flex: '1 1 80px', minHeight: 52, padding: '14px 20px', fontSize: 16, fontWeight: 700, background: isElim ? 'rgba(50,50,50,0.2)' : btn.bg, border: `2px solid ${isElim ? 'rgba(255,255,255,0.05)' : btn.border}`, borderRadius: 12, color: isElim ? 'rgba(255,255,255,0.15)' : btn.color, cursor: (gameState === 'playing' && !isElim) ? 'pointer' : 'default', opacity: isElim ? 0.25 : (gameState === 'playing' ? 1 : 0.5), position: 'relative', touchAction: 'manipulation', textDecoration: isElim ? 'line-through' : 'none' }}>
                                    <span style={{ position: 'absolute', top: -8, right: -6, width: 20, height: 20, background: 'rgba(0,0,0,0.8)', borderRadius: 4, fontSize: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(255,255,255,0.3)', color: '#fff' }}>{btn.key}</span>{isElim ? '✗' : btn.label}
                                </button>
                            );
                        })}
                    </div>
                    {gameState === 'revealed' && (
                        <GameNextButton onClick={handleNext}>
                            {lives <= 0 ? 'View Results →' : 'Next Hand →'}
                        </GameNextButton>
                    )}
                </>
            )}

            {gameState === 'gameover' && (() => {
                const accuracy = computeSpeedDrillAccuracy(correctCount, handsPlayed);
                const diamondReward = Math.floor(score / 100);
                const grade = gradeSpeedDrill(accuracy);
                const suggestion = getNextGameSuggestion('speed-drill', grade);
                const posCounts = {};
                mistakesRef.current.forEach(m => { posCounts[m.position] = (posCounts[m.position] || 0) + 1; });
                const weakRows = Object.entries(posCounts).sort((a, b) => b[1] - a[1]).slice(0, 3);
                return (
                    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} style={{ marginTop: 12 }}>
                        <GameResult
                            grade={grade}
                            metrics={[
                                { label: 'Score', value: score.toLocaleString() },
                                { label: 'Best Streak', value: maxStreak },
                                { label: 'Correct', value: `${correctCount}/${handsPlayed}` },
                            ]}
                        />

                        <AnimatedAccuracyBar accuracy={accuracy} grade={grade} personalBest={(() => { try { const pb = JSON.parse(localStorage.getItem('pb_speed-drill') || 'null'); return Number.isFinite(Number(pb?.accuracy)) ? Math.max(0, Math.min(100, Number(pb.accuracy))) : null; } catch { return null; } })()} />

                        <PreflopGuestSavePrompt mode="speed-drill" accuracy={accuracy} />

                        <PositionWeaknessHeatmap mistakes={mistakesRef.current} totalAnswers={handsPlayed} />

                        <GameWeakness rows={weakRows} />

                        {!userId && diamondReward > 0 && (
                            <GameNote tone="good">+{diamondReward} Local Practice Diamonds</GameNote>
                        )}

                        <GameActions onReplay={startGame} onExit={onExit} />

                        <GameShare onShare={() => shareResult({
                            gameTitle: 'Speed Drill',
                            grade,
                            score,
                            scoreLabel: 'SCORE',
                            color: gradeTone(grade),
                            subtitle: `${handsPlayed} hands \u2022 ${maxStreak} streak`,
                            stats: [
                                { label: 'SCORE', value: score.toLocaleString() },
                                { label: 'STREAK', value: maxStreak },
                                { label: 'HANDS', value: handsPlayed },
                                { label: 'ACCURACY', value: `${accuracy}%` },
                            ],
                        })} />

                        <GameCoachTip>{getCoachingTip(grade)}</GameCoachTip>

                        <GameSuggestedNext
                            suggestion={suggestion}
                            onSelect={() => (suggestion?.mode && onSelectMode ? onSelectMode(suggestion.mode) : onExit?.())}
                        />
                    </motion.div>
                );
            })()}

        </GameFrame>
    );
}
