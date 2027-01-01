/* eslint-disable react/display-name */
/**
 * UNIVERSAL TRAINING TABLE — FULL IMPLEMENTATION
 * ═══════════════════════════════════════════════════════════════════════════
 * IMPLEMENTS:
 * - Phase 3: Cinematic Deal (500ms/800ms/1000ms timing)
 * - Phase 4: The Brain (Evaluation + Visual Feedback)
 * - Phase 5: Resolution (Auto-progression)
 * 
 * HARD RULES:
 * - NO <script> tags
 * - NO dangerouslySetInnerHTML
 * - 100% React state-driven
 * - INLINE STYLES ONLY
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useState, useEffect, useCallback, useMemo, memo } from 'react';
import { TRAINING_CLINICS } from '../../data/TRAINING_CLINICS';
import { useTrainingAccountant } from '../../hooks/useTrainingAccountant';
import { getLaw } from '../../data/POKER_LAWS';

// Data-Driven GameLoop Engines
import { loadGameData, GameLoopStartingState } from '../../engine/gameDataLoader';
import {
    useActionReplay
} from '../../engine/actionReplayEngine';
import { trainingSounds } from '../../utils/trainingSounds';
import { getClubArenaTheme, onClubArenaThemeChange } from '../../lib/clubArenaTheme';

// TypeScript interfaces
interface Question {
    id: string;
    heroCards: string[];
    position: string;
    stackDepth: number;
    villainAction: string;
    correctAction: string;
    lawId: string;
    explanation: string;
}

interface Level {
    level: number;
    name: string;
    passThreshold: number;
    questions: Question[];
}

interface StartingState {
    heroCards: string[];
    villainCards: string[];
    board: string[];
    pot: number;
    dealerBtn: string;
    heroStack: number;
    villainStack: number;
}

interface Clinic {
    id: string;
    name: string;
    title?: string;
    startingState?: StartingState;
    questions?: Question[];  // Legacy support
    levels?: Level[];        // New structure
}

// Game Phase Enum
enum GamePhase {
    IDLE = 'idle',
    DEALING = 'dealing',
    VILLAIN_ACTION = 'villain_action',
    PLAYER_TURN = 'player_turn',
    EVALUATING = 'evaluating',
    SHOWING_FEEDBACK = 'showing_feedback',
    TRANSITIONING = 'transitioning'
}

interface UniversalTrainingTableProps {
    gameId: string;
    onAnswer?: (action: string) => void;
}

export default function UniversalTrainingTable({ gameId, onAnswer }: UniversalTrainingTableProps) {
    // Get authenticated user ID on mount
    const [userId, setUserId] = useState<string | null>(null);

    // Club Arena theme lock-in: the player's saved Arena table look paints the
    // training felt too. Client-only (localStorage), never at module scope/SSR.
    const [arenaTheme, setArenaTheme] = useState<ReturnType<typeof getClubArenaTheme> | null>(null);
    useEffect(() => {
        setArenaTheme(getClubArenaTheme());
        return onClubArenaThemeChange(setArenaTheme);
    }, []);

    useEffect(() => {
        // BULLETPROOF: Use authUtils (safe getter) to avoid AbortError
        import('../../lib/authUtils').then(({ getAuthUser }) => {
            const user = getAuthUser();
            setUserId(user?.id || null);
        });
    }, []);

    // Initialize the Accountant (Engine 4)
    const { logCorrectAnswer, logMistake, storeLeakForIntercept } = useTrainingAccountant(userId);

    // PHASE 1: DATA LOCK - Find the clinic (memoized to prevent re-lookups)
    const clinic = useMemo(() => TRAINING_CLINICS.find(c => c.id === gameId) as Clinic | undefined, [gameId]);

    // PHASE 2: STATE ENGINE
    const [gamePhase, setGamePhase] = useState<GamePhase>(GamePhase.IDLE);
    const [heroCards, setHeroCards] = useState<string[]>(['??', '??']);
    const [villainCards, setVillainCards] = useState<string[]>(['??', '??']);
    const [villainAction, setVillainAction] = useState<string>('');
    const [boardCards, setBoardCards] = useState<string[]>([]);
    const [pot, setPot] = useState(0);

    // Feedback state
    const [showFeedback, setShowFeedback] = useState(false);
    const [isCorrect, setIsCorrect] = useState(false);
    const [explanation, setExplanation] = useState('');
    const [diamondsEarned, setDiamondsEarned] = useState(0);

    // Flash overlay state
    const [flashColor, setFlashColor] = useState<string | null>(null);

    // Question tracking
    const [questionIndex, setQuestionIndex] = useState(0);
    const [score, setScore] = useState(0);
    const [totalDiamonds, setTotalDiamonds] = useState(0);

    // Session complete state
    const [sessionComplete, setSessionComplete] = useState(false);

    // Level tracking
    const [levelIndex, setLevelIndex] = useState(0);

    // Detected leaks in this session
    const [detectedLeaks, setDetectedLeaks] = useState<string[]>([]);

    // ═══════════════════════════════════════════════════════════════════════
    // DATA-DRIVEN GAMELOOP INTEGRATION
    // ═══════════════════════════════════════════════════════════════════════

    // Load structured game data with validation
    const gameData = loadGameData(gameId);
    const startingState = gameData?.startingState as GameLoopStartingState | undefined;
    const isGameLoopReady = gameData?.isGameLoopReady ?? false;

    // Action Replay Hook - replays pre-hero actions with animations
    const {
        isReplaying,
        currentStep,
        ghostedSeats,
        allInSeats,
        narrative,
        startReplay,
        skipReplay
    } = useActionReplay(startingState?.actionHistory, {
        autoStart: false, // Will trigger manually after deal
        onComplete: () => {
            // Unlock player buttons after replay completes
            setGamePhase(GamePhase.PLAYER_TURN);
        }
    });

    // Get questions from current level or legacy questions array (memoized)
    const totalLevels = useMemo(() => clinic?.levels?.length || 1, [clinic]);
    const currentLevel = useMemo(() => clinic?.levels?.[levelIndex] || null, [clinic, levelIndex]);
    const questions = useMemo(() => currentLevel?.questions || clinic?.questions || [], [currentLevel, clinic]);

    // PHASE 3: CINEMATIC DEAL SEQUENCE
    useEffect(() => {
        if (questions.length === 0) return;

        const question = questions[questionIndex];
        if (!question) return;

        // T+0ms: Reset to IDLE
        setGamePhase(GamePhase.IDLE);
        setHeroCards(['??', '??']);
        setVillainCards(['??', '??']);
        setVillainAction('');
        setBoardCards([]);
        setShowFeedback(false);
        setFlashColor(null);

        // T+500ms: Deal Hero Cards (from question or startingState)
        const dealTimer = setTimeout(() => {
            setGamePhase(GamePhase.DEALING);
            // Use per-question heroCards if available, fallback to startingState
            setHeroCards(question.heroCards || clinic?.startingState?.heroCards || ['Ah', 'Kh']);
            setPot(question.stackDepth || clinic?.startingState?.pot || 12);
            setBoardCards(clinic?.startingState?.board || []);
            trainingSounds.play('deal');
        }, 500);

        // T+800ms: Start Action Replay OR Legacy Villain Action
        const villainTimer = setTimeout(() => {
            setGamePhase(GamePhase.VILLAIN_ACTION);

            if (isGameLoopReady && startingState?.actionHistory?.length) {
                // DATA-DRIVEN: Trigger cinematic action replay
                startReplay();
                // Narrative will update automatically via hook
            } else {
                // LEGACY: Just show simple villain action text
                setVillainAction(question.villainAction || 'Bets 2.5BB');
            }
            trainingSounds.play('chipClick');
        }, 800);

        // T+1000ms: Player Turn - Unlock buttons (only if NOT replaying)
        // When replaying, buttons unlock via onComplete callback
        const unlockTimer = setTimeout(() => {
            if (!isGameLoopReady) {
                setGamePhase(GamePhase.PLAYER_TURN);
            }
            // If GameLoop ready, replay's onComplete handles this
        }, 1000);

        return () => {
            clearTimeout(dealTimer);
            clearTimeout(villainTimer);
            clearTimeout(unlockTimer);
        };
    }, [clinic, questionIndex, levelIndex, isGameLoopReady, startReplay]);

    // PHASE 4: THE BRAIN - Evaluation Logic
    const handleAction = useCallback((action: string) => {
        if (gamePhase !== GamePhase.PLAYER_TURN) return;

        console.log('Player action:', action);
        onAnswer?.(action);

        // Lock buttons immediately
        setGamePhase(GamePhase.EVALUATING);

        // Get current question from the questions array
        const question = questions[questionIndex];
        if (!question) return;

        // Check if correct
        const correct = action.toLowerCase() === question.correctAction.toLowerCase();
        setIsCorrect(correct);
        setExplanation(question.explanation || 'Good decision!');

        // Track score locally (diamonds awarded at level completion, not per question)
        const baseDiamonds = correct ? 5 : 0;
        setDiamondsEarned(baseDiamonds);

        if (correct) {
            setScore(prev => prev + 1);
            setTotalDiamonds(prev => prev + baseDiamonds);
            // NOTE: Diamonds are NOT logged here - awarded at level completion
        } else {
            // Log mistake to Supabase with lawId for leak detection (per question)
            if (question.lawId) {
                console.log(`▲ LEAK DETECTED: ${question.lawId}`);

                // Track leak in session state for Victory Screen
                setDetectedLeaks(prev => {
                    if (!prev.includes(question.lawId)) {
                        return [...prev, question.lawId];
                    }
                    return prev;
                });

                logMistake(clinic?.id || gameId, questionIndex, question.lawId, clinic?.id)
                    .then((result) => {
                        if (result) {
                            // Store in localStorage for LeakFixerIntercept
                            storeLeakForIntercept(question.lawId, result.confidence, result.mistakeCount);
                        }
                    })
                    .catch(console.warn);
            }
        }

        // VISUAL FEEDBACK: Screen flash
        setFlashColor(correct ? 'rgba(56, 189, 248, 0.4)' : 'rgba(239, 68, 68, 0.4)');

        // Clear flash after 300ms
        setTimeout(() => {
            setFlashColor(null);
        }, 300);

        // Show Professor feedback after flash
        setTimeout(() => {
            setGamePhase(GamePhase.SHOWING_FEEDBACK);
            setShowFeedback(true);
        }, 400);

    }, [gamePhase, questions, questionIndex, onAnswer]);

    // PHASE 5: RESOLUTION - Dismiss feedback and transition
    const handleDismissFeedback = useCallback(() => {
        setShowFeedback(false);
        setGamePhase(GamePhase.TRANSITIONING);

        // Clear villain cards
        setVillainCards(['??', '??']);
        setVillainAction('');

        // Move to next question after delay
        setTimeout(() => {
            const nextIndex = questionIndex + 1;
            const totalQuestions = questions.length;

            if (nextIndex >= totalQuestions) {
                // Session complete - show Victory Screen
                console.log('Session Complete! Final Score:', score + (isCorrect ? 1 : 0));
                setSessionComplete(true);
            } else {
                setQuestionIndex(nextIndex);
            }
        }, 500);
    }, [questionIndex, questions, score, isCorrect]);

    useEffect(() => {
        if (!showFeedback) return undefined;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') handleDismissFeedback();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [showFeedback, handleDismissFeedback]);

    // Handle replay
    const handleReplay = useCallback(() => {
        setSessionComplete(false);
        setQuestionIndex(0);
        setScore(0);
        setTotalDiamonds(0);
        setGamePhase(GamePhase.IDLE);
    }, []);

    // Handle return to hub
    const handleReturnToHub = useCallback(() => {
        window.location.href = '/hub/training';
    }, []);

    // Handle next level
    const handleNextLevel = useCallback(() => {
        if (levelIndex < totalLevels - 1) {
            setLevelIndex(prev => prev + 1);
            setSessionComplete(false);
            setQuestionIndex(0);
            setScore(0);
            setTotalDiamonds(0);
            setDetectedLeaks([]);
            setGamePhase(GamePhase.IDLE);
        }
    }, [levelIndex, totalLevels]);

    // Determine if buttons should be active (memoized)
    const buttonsActive = useMemo(() => gamePhase === GamePhase.PLAYER_TURN, [gamePhase]);

    // RENDER

    // Loading skeleton while clinic loads
    const [isInitializing, setIsInitializing] = useState(true);
    useEffect(() => {
        const timer = setTimeout(() => setIsInitializing(false), 100);
        return () => clearTimeout(timer);
    }, []);

    // EARLY RETURN FLAG: Fail fast if clinic not found (must occur AFTER all hooks)
    if (!clinic) {
        return (
            <div style={{
                width: '100%',
                height: '100dvh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: '#0f172a',
                color: '#fff'
            }}>
                <div style={{ textAlign: 'center' }}>
                    <h1 style={{ fontSize: 24, fontWeight: 'bold', marginBottom: 16 }}>Error: Clinic Not Found</h1>
                    <p style={{ color: '#9ca3af' }}>Game ID: {gameId}</p>
                </div>
            </div>
        );
    }

    // PHASE 6: VICTORY SCREEN
    if (sessionComplete) {
        const totalQuestions = questions.length;
        const accuracy = totalQuestions > 0 ? Math.round((score / totalQuestions) * 100) : 0;
        const passed = accuracy >= 85;
        const hasNextLevel = levelIndex < totalLevels - 1;
        const levelName = currentLevel?.name || `Level ${levelIndex + 1}`;

        // Show loading skeleton during initial render
        if (isInitializing) {
            return (
                <div style={{
                    width: '100%',
                    height: '100dvh',
                    background: 'linear-gradient(to bottom, #0f172a, #1e293b)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                }}>
                    <div style={{
                        width: 520,
                        height: 400,
                        background: 'linear-gradient(135deg, #1a2744, #0a1628)',
                        borderRadius: 0,
                        padding: 40,
                        animation: 'pulse 1.5s ease-in-out infinite'
                    }} />
                </div>
            );
        }

        return (
            <div style={{
                width: '100%',
                height: '100dvh',
                background: 'linear-gradient(to bottom, #0f172a, #1e293b)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 20
            }}>
                <div style={{
                    background: 'linear-gradient(135deg, #1a2744, #0a1628)',
                    padding: '40px 50px',
                    borderRadius: 0,
                    border: passed ? '3px solid #f4f8ff' : '3px solid #ff7a86',
                    textAlign: 'center',
                    maxWidth: 520,
                    width: '100%',
                    boxShadow: passed
                        ? '0 0 60px rgba(244, 248, 255, 0.3)'
                        : '0 0 60px rgba(255, 122, 134, 0.2)'
                }}>
                    {/* Level Badge */}
                    <div style={{
                        background: 'rgba(255,255,255,0.1)',
                        padding: '6px 16px',
                        borderRadius: 0,
                        display: 'inline-block',
                        marginBottom: 16,
                        fontSize: 14,
                        color: '#9ca3af'
                    }}>
                        {levelName} • L{levelIndex + 1}/{totalLevels}
                    </div>

                    {/* Trophy/Result Icon */}
                    <div style={{ fontSize: 72, marginBottom: 12 }}>
                        {passed ? '': ''}
                    </div>

                    {/* Title */}
                    <h1 style={{
                        fontSize: 28,
                        fontWeight: 'bold',
                        color: passed ? '#f4f8ff' : '#86daff',
                        marginBottom: 20,
                        margin: 0
                    }}>
                        {passed ? 'LEVEL COMPLETE!' : 'KEEP PRACTICING'}
                    </h1>

                    {/* Accuracy */}
                    <div style={{
                        fontSize: 56,
                        fontWeight: 'bold',
                        color: passed ? '#f4f8ff' : '#86daff',
                        marginBottom: 4
                    }}>
                        {accuracy}%
                    </div>
                    <div style={{ color: '#9ca3af', marginBottom: 20 }}>
                        {score} / {totalQuestions} Correct • Need 85% To Pass
                    </div>

                    {/* Detected Leaks Section */}
                    {detectedLeaks.length > 0 && (
                        <div style={{
                            background: 'rgba(239, 68, 68, 0.1)',
                            border: '1px solid rgba(239, 68, 68, 0.3)',
                            borderRadius: 0,
                            padding: 16,
                            marginBottom: 20,
                            textAlign: 'left'
                        }}>
                            <div style={{
                                color: '#ef4444',
                                fontWeight: 'bold',
                                marginBottom: 8,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8
                            }}>
                                ▲ {detectedLeaks.length} Leak{detectedLeaks.length > 1 ? 's': ''} Detected
                            </div>
                            <div style={{ color: '#fca5a5', fontSize: 14 }}>
                                {detectedLeaks.slice(0, 3).map(leakId => {
                                    const law = getLaw(leakId);
                                    return (
                                        <div key={leakId} style={{ marginBottom: 4 }}>
                                            • {law?.name || leakId}
                                        </div>
                                    );
                                })}
                                {detectedLeaks.length > 3 && (
                                    <div style={{ opacity: 0.7 }}>
                                        +{detectedLeaks.length - 3} More
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Primary Action Button */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        {passed && hasNextLevel ? (
                            <button
                                onClick={handleNextLevel}
                                style={{
                                    padding: '18px 32px',
                                    background: 'linear-gradient(135deg, #0369a1, #075985)',
                                    border: 'none',
                                    borderRadius: 0,
                                    color: '#fff',
                                    fontSize: 18,
                                    fontWeight: 'bold',
                                    cursor: 'pointer',
                                    boxShadow: '0 4px 20px rgba(244, 248, 255, 0.4)'
                                }}
                            >
                                 NEXT LEVEL
                            </button>
                        ) : (
                            <button
                                onClick={handleReplay}
                                style={{
                                    padding: '18px 32px',
                                    background: passed ? '#2563eb' : '#1d8fe0',
                                    border: 'none',
                                    borderRadius: 0,
                                    color: '#fff',
                                    fontSize: 18,
                                    fontWeight: 'bold',
                                    cursor: 'pointer'
                                }}
                            >
                                {passed ? 'REPLAY LEVEL': 'TRY AGAIN'}
                            </button>
                        )}

                        {/* Secondary Buttons */}
                        <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
                            {passed && hasNextLevel && (
                                <button
                                    onClick={handleReplay}
                                    style={{
                                        padding: '12px 24px',
                                        background: 'transparent',
                                        border: '1px solid rgba(255,255,255,0.2)',
                                        borderRadius: 10,
                                        color: '#9ca3af',
                                        fontSize: 14,
                                        cursor: 'pointer'
                                    }}
                                >
                                    Replay
                                </button>
                            )}
                            <button
                                onClick={handleReturnToHub}
                                style={{
                                    padding: '12px 24px',
                                    background: 'transparent',
                                    border: '1px solid rgba(255,255,255,0.2)',
                                    borderRadius: 10,
                                    color: '#9ca3af',
                                    fontSize: 14,
                                    cursor: 'pointer'
                                }}
                            >
                                Back To Hub
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    // Show loading skeleton during initial render
    if (isInitializing) {
        return (
            <div style={{
                width: '100%',
                height: '100dvh',
                background: 'linear-gradient(to bottom, #0f172a, #1e293b)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
            }}>
                <div style={{
                    width: 700,
                    height: 400,
                    background: arenaTheme ? arenaTheme.feltLayers : 'linear-gradient(135deg, #075985, #0c4a6e)',
                    borderRadius: '50%',
                    border: '8px solid #1e3a5f',
                    animation: 'pulse 1.5s ease-in-out infinite'
                }} />
            </div>
        );
    }

    return (
        <div style={{
            width: '100%',
            height: '100dvh',
            background: 'linear-gradient(to bottom, #0f172a, #1e293b)',
            position: 'relative',
            overflow: 'hidden'
        }}>
            {/* FLASH OVERLAY */}
            {flashColor && (
                <div style={{
                    position: 'absolute',
                    inset: 0,
                    background: flashColor,
                    zIndex: 100,
                    pointerEvents: 'none',
                    transition: 'opacity 0.3s'
                }} />
            )}

            {/* Title Bar */}
            <div style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: 64,
                background: 'rgba(15, 23, 42, 0.8)',
                backdropFilter: 'blur(8px)',
                borderBottom: '1px solid rgba(0, 212, 255, 0.3)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0 20px',
                zIndex: 50
            }}>
                <h1 style={{ fontSize: 20, fontWeight: 'bold', color: '#fff' }}>
                    {clinic?.title || clinic?.name}
                </h1>
                <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 16,
                    color: '#fff',
                    fontSize: 14
                }}>
                    <span style={{ color: '#60a5fa' }}>L{levelIndex + 1}/{totalLevels}</span>
                    <span>Q: {questionIndex + 1}/{questions.length}</span>
                    <span style={{ color: '#f4f8ff' }}>✓ {score}</span>
                </div>
            </div>

            {/* Poker Table */}
            <div style={{
                position: 'absolute',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                width: 700,
                height: 400,
                background: arenaTheme ? arenaTheme.feltLayers : 'linear-gradient(135deg, #075985, #0c4a6e)',
                borderRadius: '50%',
                border: '8px solid #1e3a5f',
                boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)'
            }}>
                {/* Table Center - Pot */}
                <div style={{
                    position: 'absolute',
                    top: '50%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    textAlign: 'center'
                }}>
                    <div style={{ color: '#86daff', fontSize: 24, fontWeight: 'bold' }}>
                        POT: {pot}BB
                    </div>
                </div>

                {/* Board Cards */}
                {boardCards.length > 0 && (
                    <div style={{
                        position: 'absolute',
                        top: '35%',
                        left: '50%',
                        transform: 'translateX(-50%)',
                        display: 'flex',
                        gap: 8
                    }}>
                        {boardCards.map((card, i) => (
                            <Card key={i} card={card} />
                        ))}
                    </div>
                )}
            </div>

            {/* VILLAIN - Top Center */}
            <div style={{
                position: 'absolute',
                top: 80,
                left: '50%',
                transform: 'translateX(-50%)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8
            }}>
                <div style={{ color: '#fff', fontSize: 14, fontWeight: 600 }}>VILLAIN</div>
                <div style={{ display: 'flex', gap: 8 }}>
                    {villainCards.map((card, i) => (
                        <Card key={i} card={card} size="small" />
                    ))}
                </div>
                {/* Action Narrative - GameLoop mode */}
                {isReplaying && narrative && (
                    <div style={{
                        background: 'linear-gradient(135deg, #1e3a5f, #0f2744)',
                        color: '#fff',
                        padding: '10px 20px',
                        borderRadius: 0,
                        fontWeight: 600,
                        fontSize: 14,
                        border: '1px solid rgba(0, 212, 255, 0.3)',
                        boxShadow: '0 4px 15px rgba(0, 0, 0, 0.3)',
                        animation: 'fadeIn 0.3s ease',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12
                    }}>
                        <span style={{ color: '#00d4ff'}}></span>
                        {narrative}
                        <button
                            onClick={skipReplay}
                            style={{
                                background: 'rgba(255,255,255,0.1)',
                                border: 'none',
                                borderRadius: 6,
                                color: '#9ca3af',
                                padding: '4px 8px',
                                fontSize: 12,
                                cursor: 'pointer',
                                marginLeft: 8
                            }}
                        >
                            Skip →
                        </button>
                    </div>
                )}
                {/* Legacy villain action display */}
                {!isReplaying && villainAction && (
                    <div style={{
                        background: '#dc2626',
                        color: '#fff',
                        padding: '8px 16px',
                        borderRadius: 8,
                        fontWeight: 'bold',
                        fontSize: 14,
                        animation: 'fadeIn 0.3s ease'
                    }}>
                        {villainAction}
                    </div>
                )}
            </div>

            {/* HERO - Bottom Center */}
            <div style={{
                position: 'absolute',
                bottom: 150,
                left: '50%',
                transform: 'translateX(-50%)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8
            }}>
                <div style={{ display: 'flex', gap: 8 }}>
                    {heroCards.map((card, i) => (
                        <Card key={i} card={card} />
                    ))}
                </div>
                <div style={{ color: '#fff', fontSize: 14, fontWeight: 600 }}>YOU</div>
            </div>

            {/* Action Buttons */}
            <div style={{
                position: 'absolute',
                bottom: 40,
                left: '50%',
                transform: 'translateX(-50%)',
                display: 'flex',
                gap: 16
            }}>
                <ActionButton
                    label="FOLD"
                    color="#dc2626"
                    onClick={() => handleAction('fold')}
                    disabled={!buttonsActive}
                />
                <ActionButton
                    label="CALL"
                    color="#2563eb"
                    onClick={() => handleAction('call')}
                    disabled={!buttonsActive}
                />
                <ActionButton
                    label="RAISE"
                    color="#0284c7"
                    onClick={() => handleAction('raise')}
                    disabled={!buttonsActive}
                />
            </div>

            {/* PROFESSOR FEEDBACK OVERLAY */}
            {showFeedback && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="training-feedback-title"
                    style={{
                        position: 'absolute',
                        bottom: 0,
                        left: 0,
                        right: 0,
                        background: isCorrect
                            ? 'linear-gradient(135deg, #075985, #0c4a6e)'
                            : 'linear-gradient(135deg, #991b1b, #7f1d1d)',
                        padding: '40px 20px',
                        borderRadius: 0,
                        zIndex: 200
                    }}
                >
                    <div style={{
                        maxWidth: 600,
                        margin: '0 auto',
                        textAlign: 'center',
                        color: '#fff'
                    }}>
                        <div style={{
                            fontSize: 48,
                            marginBottom: 16
                        }}>
                            {isCorrect ? '✓': '✕'}
                        </div>
                        <div id="training-feedback-title" style={{
                            fontSize: 24,
                            fontWeight: 'bold',
                            marginBottom: 8
                        }}>
                            {isCorrect ? 'CORRECT!' : 'INCORRECT'}
                        </div>
                        {isCorrect && (
                            <div style={{
                                fontSize: 18,
                                color: '#86daff',
                                marginBottom: 16
                            }}>
                                +{diamondsEarned}
                            </div>
                        )}
                        <div style={{
                            fontSize: 16,
                            lineHeight: 1.5,
                            color: 'rgba(255,255,255,0.9)'
                        }}>
                            {explanation}
                        </div>
                        <button type="button" onClick={handleDismissFeedback} style={{
                            minWidth: 180,
                            minHeight: 48,
                            marginTop: 24,
                            padding: '12px 24px',
                            border: '1px solid rgba(191, 232, 255, 0.72)',
                            borderRadius: 0,
                            background: 'linear-gradient(180deg, #e8f8ff 0%, #57cbea 8%, #086e9d 55%, #032b43 100%)',
                            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.9), 0 8px 24px rgba(0,0,0,0.45)',
                            color: '#fff',
                            fontSize: 14,
                            fontWeight: 800,
                            cursor: 'pointer',
                            textTransform: 'uppercase',
                            letterSpacing: 1
                        }}>
                            Next
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

// Action Button Component - Memoized to prevent re-renders when props don't change
const ActionButton = memo(({
    label,
    color,
    onClick,
    disabled
}: {
    label: string;
    color: string;
    onClick: () => void;
    disabled: boolean;
}) => {
    return (
        <button
            onClick={onClick}
            disabled={disabled}
            style={{
                padding: '16px 32px',
                background: disabled ? '#4b5563' : color,
                border: 'none',
                borderRadius: 0,
                color: '#fff',
                fontSize: 16,
                fontWeight: 'bold',
                cursor: disabled ? 'not-allowed' : 'pointer',
                opacity: disabled ? 0.5 : 1,
                transition: 'all 0.15s ease',
                transform: disabled ? 'none' : 'scale(1)',
                boxShadow: disabled ? 'none' : '0 4px 15px rgba(0,0,0,0.3)'
            }}
        >
            {label}
        </button>
    );
});

// Card Component - Pure CSS, no images - Memoized to prevent re-renders
const Card = memo(({ card, size = 'medium' }: { card: string; size?: 'small' | 'medium' }) => {
    const isBack = card === '??' || !card;

    const dimensions = useMemo(() => size === 'small'
        ? { width: 48, height: 64 }
        : { width: 64, height: 96 }, [size]);

    // Parse card unconditionally before early return to preserve hook order (React #310).
    const rank = useMemo(() => (isBack ? '' : card.slice(0, -1)), [card, isBack]);
    const suit = useMemo(() => (isBack ? '' : card.slice(-1)), [card, isBack]);

    if (isBack) {
        return (
            <div style={{
                ...dimensions,
                background: 'linear-gradient(135deg, #dc2626, #991b1b)',
                borderRadius: 8,
                border: '2px solid #fff',
                boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.3)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
            }}>
                <span style={{ color: '#fff', fontSize: 24, fontWeight: 'bold' }}>?</span>
            </div>
        );
    }

    const suitSymbols: Record<string, string> = {
        'h': '♥',
        'd': '♦',
        'c': '♣',
        's': '♠'
    };

    const isRed = suit === 'h' || suit === 'd';

    return (
        <div style={{
            ...dimensions,
            background: '#fff',
            borderRadius: 8,
            border: '2px solid #1f2937',
            boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.3)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center'
        }}>
            <span style={{
                fontSize: size === 'small' ? 18 : 24,
                fontWeight: 'bold',
                color: isRed ? '#dc2626' : '#000'
            }}>
                {rank}
            </span>
            <span style={{
                fontSize: size === 'small' ? 16 : 20,
                color: isRed ? '#dc2626' : '#000'
            }}>
                {suitSymbols[suit] || suit}
            </span>
        </div>
    );
});
