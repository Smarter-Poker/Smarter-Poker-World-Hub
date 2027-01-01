/**
 * Pressure Cooker Game — Extracted from memory-games.js for bundle splitting
 * Bomb defusal style - answer 10 spots before time runs out!
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { motion } from 'framer-motion';
import { SoundEngine } from './GameEngine';
import { getRandomScenario, getRandomEnrichedScenario, pickWeightedHandFromScenario } from './ScenarioDatabase';
import { shareResult, savePersonalBest, getCoachingTip, getNextGameSuggestion } from '../utils/shareCard';
import { busEmit } from '../engine/EventBus';
import PositionWeaknessHeatmap from '../components/training/PositionWeaknessHeatmap';
import CircularTimer from '../components/training/CircularTimer';
import AnimatedAccuracyBar from '../components/training/AnimatedAccuracyBar';
import { recordSessionWeakness, recordHandResult } from '../utils/weaknessTracker';
import { getGamePowerUps, purchasePowerUp } from '../utils/powerUps';
import PowerUpBar from '../components/training/PowerUpBar';
import PreflopGuestSavePrompt from '../components/memory-games/PreflopGuestSavePrompt';
import { Bomb } from 'lucide-react';
import { GameFrame, GameTopBar, GameIntro, GameResult, GameWeakness, GameNote, GameActions, GameShare, GameCoachTip, GameSuggestedNext, GameNextButton, gradeTone } from '../components/memory-games/PreflopGameKit';
let _confetti = null;
async function fireConfetti(opts) { try { if (!_confetti) { const m = await import('canvas-confetti'); _confetti = m.default || m; } _confetti(opts); } catch (e) { console.warn('[App] Handled exception:', e); } }

export default function PressureCookerGame({ level = 1, onExit, onSelectMode, onScoreUpdate, DiamondEngine, userId }) {
    const [gameState, setGameState] = useState('ready');
    const [currentHand, setCurrentHand] = useState(null);
    const [score, setScore] = useState(0);
    const [handsCompleted, setHandsCompleted] = useState(0);
    const [handsRequired] = useState(10);
    const [timeRemaining, setTimeRemaining] = useState(30000);
    const [userAnswer, setUserAnswer] = useState(null);
    const [lastAnswerCorrect, setLastAnswerCorrect] = useState(null);
    const [streak, setStreak] = useState(0);
    const [maxStreak, setMaxStreak] = useState(0);
    const [correctCount, setCorrectCount] = useState(0);
    const timerRef = useRef(null);
    const mistakesRef = useRef([]);
    const handsCompletedRef = useRef(0);
    handsCompletedRef.current = handsCompleted;
    const [usedPowerUps, setUsedPowerUps] = useState(new Set());
    const [activePowerUp, setActivePowerUp] = useState(null);
    const [streakFreezeAvailable, setStreakFreezeAvailable] = useState(false);
    const [eliminatedAction, setEliminatedAction] = useState(null);
    const availablePowerUps = getGamePowerUps('pressure-cooker');

    const TIME_BONUS = 3000;
    const TIME_PENALTY = 5000;
    const INITIAL_TIME = 30000;

    const getRandomHand = useCallback(() => {
        const scenario = getRandomEnrichedScenario(level);
        if (!scenario) return null;
        // Weighted hand selection: 50% in-range, 30% boundary, 20% any (including folds)
        return pickWeightedHandFromScenario(scenario);
    }, [level]);

    const startGame = useCallback(() => {
        const hand = getRandomHand();
        if (!hand) return;
        setCurrentHand(hand); setGameState('playing'); setTimeRemaining(INITIAL_TIME);
        setScore(0); setHandsCompleted(0); setStreak(0); setMaxStreak(0); setCorrectCount(0); setUserAnswer(null); setLastAnswerCorrect(null);
        mistakesRef.current = [];
        setUsedPowerUps(new Set()); setActivePowerUp(null); setStreakFreezeAvailable(false); setEliminatedAction(null);
        SoundEngine.play('levelUp');
    }, [getRandomHand]);

    const nextHand = useCallback(() => {
        const hand = getRandomHand();
        if (!hand) return;
        setCurrentHand(hand); setGameState('playing'); setUserAnswer(null); setLastAnswerCorrect(null); setEliminatedAction(null);
    }, [getRandomHand]);

    const handleAnswer = useCallback((action) => {
        if (gameState !== 'playing' || !currentHand) return;
        setUserAnswer(action);
        let isCorrect;
        if (currentHand.frequencies) {
            const actionFreq = currentHand.frequencies[action] || 0;
            isCorrect = actionFreq >= 0.25;
        } else {
            isCorrect = action === currentHand.correctAction;
        }
        setLastAnswerCorrect(isCorrect);
        const newHandsCompleted = handsCompleted + 1;

        if (isCorrect) {
            setScore(prev => prev + 100 + (streak * 20));
            setStreak(prev => prev + 1);
            setMaxStreak(prev => Math.max(prev, streak + 1));
            setCorrectCount(prev => prev + 1);
            setTimeRemaining(prev => Math.min(prev + TIME_BONUS, 60000));
            SoundEngine.play(streak >= 2 ? 'combo' : 'correct');
        } else {
            if (streakFreezeAvailable) {
                setStreakFreezeAvailable(false);
                setActivePowerUp(prev => (prev === 'STREAK_FREEZE' ? null : prev));
                SoundEngine.play('correct'); // Saved by freeze - no penalty
            } else {
                setStreak(0);
                setTimeRemaining(prev => Math.max(prev - TIME_PENALTY, 0));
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

        setHandsCompleted(newHandsCompleted);
        setGameState('revealed');
    }, [gameState, currentHand, streak, handsCompleted, streakFreezeAvailable]);

    const handleNext = useCallback(() => {
        if (gameState !== 'revealed') return;
        if (handsCompleted < handsRequired) {
            nextHand();
            return;
        }

        setGameState('success');
        SoundEngine.play('levelUp');
        const diamondReward = Math.floor(score / 50) + 10;
        if (!userId && DiamondEngine) {
            void DiamondEngine.award(diamondReward).then(newBalance => {
                if (Number.isFinite(newBalance)) onScoreUpdate?.(newBalance);
            });
        }
        const accuracy = handsCompleted > 0 ? Math.round((correctCount / handsCompleted) * 100) : 0;
        const grade = accuracy >= 95 ? 'S' : accuracy >= 85 ? 'A' : accuracy >= 70 ? 'B' : accuracy >= 50 ? 'C' : 'D';
        savePersonalBest('pressure-cooker', score, grade, accuracy);
        if (grade === 'S' || grade === 'A') fireConfetti({ particleCount: 120, spread: 80, origin: { y: 0.6 } });
        recordSessionWeakness('pressure-cooker', mistakesRef.current, handsCompleted);
    }, [gameState, handsCompleted, handsRequired, nextHand, score, DiamondEngine, onScoreUpdate, correctCount, userId]);

    // Save personal best and session weakness cleanly on timeout failure
    useEffect(() => {
        if (gameState === 'failed') {
            SoundEngine.play('gameOver');
            recordSessionWeakness('pressure-cooker', mistakesRef.current, handsCompletedRef.current);
            if (handsCompleted > 0) {
                const acc = Math.round((correctCount / handsCompleted) * 100);
                const g = acc >= 90 ? 'A' : acc >= 70 ? 'B' : acc >= 50 ? 'C' : 'D';
                savePersonalBest('pressure-cooker', score, g, acc);
            }
        }
    }, [gameState, handsCompleted, correctCount, score]);

    useEffect(() => {
        if (gameState === 'playing') {
            timerRef.current = setInterval(() => {
                setTimeRemaining(prev => {
                    if (prev <= 100) {
                        clearInterval(timerRef.current);
                        return 0;
                    }
                    return prev - 100;
                });
            }, 100);
        }
        return () => clearInterval(timerRef.current);
    }, [gameState]);

    useEffect(() => {
        if (gameState === 'playing' && timeRemaining <= 0) {
            setGameState('failed');
        }
    }, [gameState, timeRemaining]);

    useEffect(() => {
        const handleKey = (e) => {
            const target = e.target instanceof Element ? e.target : null;
            if (target?.closest('button, a, input, select, textarea')) return;
            if ((gameState === 'ready' || gameState === 'success' || gameState === 'failed') && (e.key === ' ' || e.key === 'Enter')) {
                e.preventDefault();
                startGame();
            } else if (gameState === 'revealed' && (e.key === ' ' || e.key === 'Enter')) {
                e.preventDefault();
                handleNext();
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

    const handlePowerUp = useCallback(async (powerUp) => {
        if (!DiamondEngine || usedPowerUps.has(powerUp.id)) return;
        const purchase = await purchasePowerUp(powerUp, DiamondEngine);
        if (!purchase.success) return;
        setUsedPowerUps(prev => new Set([...prev, powerUp.id]));
        if (Number.isFinite(purchase.balance)) onScoreUpdate?.(purchase.balance);

        if (powerUp.id === 'TIME_BOOST') {
            setTimeRemaining(prev => Math.min(prev + 10000, 60000));
            setActivePowerUp(null);
        } else if (powerUp.id === 'STREAK_FREEZE') {
            setStreakFreezeAvailable(true);
            setActivePowerUp('STREAK_FREEZE');
        } else if (powerUp.id === 'HINT_REVEAL') {
            setActivePowerUp(null);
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

    const timerSec = (timeRemaining / 1000).toFixed(1);
    const timerColor = timeRemaining > 15000 ? '#74dfff' : timeRemaining > 7000 ? '#ff8a3d' : '#ff4444';
    const isLowTime = timeRemaining < 7000;

    return (
        <GameFrame style={{ textAlign: 'center' }}>
            <GameTopBar onExit={onExit} score={score} streak={streak}>
                <span style={{ fontSize: 14, color: '#bdd0e2', fontWeight: 600 }}>{handsCompleted}/{handsRequired}</span>
            </GameTopBar>

            {gameState === 'ready' && (
                <GameIntro icon={Bomb} kicker="Free Local Practice" title="Pressure Cooker" onStart={startGame}>
                    Answer 10 Hands Before Time Runs Out. A Correct Answer Adds 3 Seconds, A Wrong Answer Costs 5. The Clock Is Ticking.
                </GameIntro>
            )}

            {(gameState === 'playing' || gameState === 'revealed') && currentHand && (
                <>
                    <PowerUpBar
                        powerUps={availablePowerUps}
                        usedPowerUps={usedPowerUps}
                        activePowerUp={activePowerUp}
                        onActivate={handlePowerUp}
                        diamondBalance={DiamondEngine?.getBalance() || 0}
                        compact
                    />
                    <div style={{ fontSize: 15, color: '#bdd0e2', marginBottom: 8, fontWeight: 600 }}>{currentHand.scenario.title}</div>
                    <CircularTimer
                        percent={Math.min(100, (timeRemaining / 30000) * 100)}
                        color={timerColor}
                        size={220}
                        thickness={7}
                        isLow={isLowTime}
                    >
                        <div style={{ fontSize: 14, fontFamily: "var(--font-rajdhani), 'Rajdhani'", fontWeight: 700, color: timerColor, marginBottom: 4 }}>{timerSec}s</div>
                        <div style={{
                            width: 140, height: 90,
                            background: isLowTime ? 'linear-gradient(180deg, #3a1420, #14060b)' : 'linear-gradient(180deg, #0f2236, #050e18)',
                            border: `3px solid ${gameState === 'revealed' ? (lastAnswerCorrect ? '#74dfff' : '#ff4444') : timerColor}`,
                            borderRadius: 14, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                            boxShadow: isLowTime ? '0 0 40px rgba(255,68,68,0.4)' : '0 10px 40px rgba(0,0,0,0.5)',
                        }}>
                            <div style={{ fontSize: 36, fontFamily: "var(--font-rajdhani), 'Rajdhani'", fontWeight: 900, color: '#fff' }}>{currentHand.hand}</div>
                            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)' }}>{currentHand.hand.length === 2 ? 'Pair' : currentHand.hand.endsWith('s') ? 'Suited' : 'Offsuit'}</div>
                        </div>
                        <div style={{ fontSize: 12, color: '#bdd0e2', marginTop: 4 }}>{handsCompleted}/{handsRequired} Hands</div>
                    </CircularTimer>
                    {gameState === 'revealed' && (
                        <div aria-live="assertive" style={{ marginBottom: 16, border: `2px solid ${lastAnswerCorrect ? '#74dfff' : '#ff5c74'}`, background: lastAnswerCorrect ? 'rgba(116,223,255,0.1)' : 'rgba(255,68,92,0.12)', padding: 14, borderRadius: 0 }}>
                            <div style={{ fontSize: 24, fontWeight: 900, color: lastAnswerCorrect ? '#74dfff' : '#ff5c74', marginBottom: 10, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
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
                            {handsCompleted >= handsRequired ? 'View Results →' : 'Next Hand →'}
                        </GameNextButton>
                    )}
                </>
            )}

            {gameState === 'success' && (() => {
                const accuracy = handsCompleted > 0 ? Math.round((correctCount / handsCompleted) * 100) : 0;
                const diamondReward = Math.floor(score / 50) + 10;
                const grade = accuracy >= 95 ? 'S' : accuracy >= 85 ? 'A' : accuracy >= 70 ? 'B' : accuracy >= 50 ? 'C' : 'D';
                const posCounts = {};
                mistakesRef.current.forEach(m => { posCounts[m.position] = (posCounts[m.position] || 0) + 1; });
                const weakRows = Object.entries(posCounts).sort((a, b) => b[1] - a[1]).slice(0, 3);
                return (
                    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} style={{ marginTop: 12 }}>
                        <GameResult grade={grade} headline="Defused" metrics={[
                            { label: 'Score', value: score.toLocaleString() },
                            { label: 'Time Left', value: `${timerSec}s` },
                            { label: 'Best Streak', value: maxStreak },
                            { label: 'Correct', value: `${correctCount}/${handsCompleted}` },
                        ]} />

                        <AnimatedAccuracyBar accuracy={accuracy} grade={grade} />

                        <PreflopGuestSavePrompt mode="pressure-cooker" accuracy={accuracy} />

                        <PositionWeaknessHeatmap mistakes={mistakesRef.current} totalAnswers={handsCompleted} />

                        <GameWeakness rows={weakRows} />

                        {/* Guest practice uses an explicitly local Diamond balance. */}
                        {!userId && <GameNote tone="good">+{diamondReward} Local Practice Diamonds</GameNote>}

                        <GameActions onReplay={startGame} replayLabel="Play Again" onExit={onExit} />

                        <GameShare onShare={() => shareResult({
                            gameTitle: 'PRESSURE COOKER',
                            grade,
                            score,
                            scoreLabel: 'SCORE',
                            stats: [
                                { label: 'Time Left', value: timerSec + 's' },
                                { label: 'Streak', value: maxStreak },
                                { label: 'Correct', value: `${correctCount}/${handsCompleted}` },
                                { label: 'Accuracy', value: accuracy + '%' },
                            ],
                            color: gradeTone(grade),
                        })} />

                        <GameCoachTip>{getCoachingTip(grade)}</GameCoachTip>

                        {(() => {
                            const suggestion = getNextGameSuggestion('pressure-cooker', grade);
                            return (
                                <GameSuggestedNext
                                    suggestion={suggestion}
                                    onSelect={() => (suggestion?.mode && onSelectMode ? onSelectMode(suggestion.mode) : onExit?.())}
                                />
                            );
                        })()}
                    </motion.div>
                );
            })()}

            {gameState === 'failed' && (() => {
                const accuracy = handsCompleted > 0 ? Math.round((correctCount / handsCompleted) * 100) : 0;
                const grade = accuracy >= 90 ? 'A' : accuracy >= 70 ? 'B' : accuracy >= 50 ? 'C' : 'D';
                const posCounts = {};
                mistakesRef.current.forEach(m => { posCounts[m.position] = (posCounts[m.position] || 0) + 1; });
                const weakRows = Object.entries(posCounts).sort((a, b) => b[1] - a[1]).slice(0, 3);
                return (
                    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} style={{ marginTop: 12 }}>
                        <GameResult grade={grade} headline="Time's Up" metrics={[
                            { label: 'Score', value: score.toLocaleString() },
                            { label: 'Best Streak', value: maxStreak },
                            { label: 'Completed', value: `${handsCompleted}/${handsRequired}` },
                        ]} />

                        <AnimatedAccuracyBar accuracy={accuracy} grade={grade} />

                        <PreflopGuestSavePrompt mode="pressure-cooker" accuracy={accuracy} />

                        <PositionWeaknessHeatmap mistakes={mistakesRef.current} totalAnswers={handsCompleted} />

                        <GameWeakness rows={weakRows} />

                        <GameActions onReplay={startGame} replayLabel="Try Again" onExit={onExit} />

                        <GameShare onShare={() => shareResult({
                            gameTitle: 'PRESSURE COOKER',
                            grade,
                            score,
                            scoreLabel: 'SCORE',
                            stats: [
                                { label: 'Streak', value: maxStreak },
                                { label: 'Completed', value: `${handsCompleted}/${handsRequired}` },
                                { label: 'Accuracy', value: accuracy + '%' },
                            ],
                            color: gradeTone(grade),
                            subtitle: "TIME'S UP!",
                        })} />

                        <GameCoachTip>{getCoachingTip(grade)}</GameCoachTip>

                        {(() => {
                            const suggestion = getNextGameSuggestion('pressure-cooker', grade);
                            return (
                                <GameSuggestedNext
                                    suggestion={suggestion}
                                    onSelect={() => (suggestion?.mode && onSelectMode ? onSelectMode(suggestion.mode) : onExit?.())}
                                />
                            );
                        })()}
                    </motion.div>
                );
            })()}
        </GameFrame>
    );
}
