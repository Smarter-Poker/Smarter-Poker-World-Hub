import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
    Compass,
    Users,
    CheckCircle2,
    XCircle,
    ChevronRight,
    RotateCcw,
    Trophy,
    Flame,
    Award,
    Eye,
    EyeOff,
    Volume2,
    VolumeX,
    Target,
} from 'lucide-react';
import { trainingSounds } from '../../../../utils/trainingSounds';
import { useHaptics } from '../../../../hooks/useHaptics';

/**
 * PositionRadarLab - Lab 3: Rotating Dealer Button Position Radar
 * Crisp responsive circular 6-Max / 9-Max poker table with rotating Dealer Button (D),
 * SB, and BB markers. Serves 10+ rapid-fire interactive prompts that force learners to
 * read clockwise from the rotating button instead of memorizing static screen coordinates.
 */

const ROLES_6MAX = ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO'];
const ROLES_9MAX = ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'MP', 'LJ', 'HJ', 'CO'];

const ROLE_FULL_NAMES = {
    BTN: 'Button (Dealer)',
    SB: 'Small Blind',
    BB: 'Big Blind',
    UTG: 'Under the Gun (UTG)',
    'UTG+1': 'Under the Gun +1 (UTG+1)',
    MP: 'Middle Position (MP)',
    LJ: 'Lojack (LJ)',
    HJ: 'Hijack (HJ)',
    CO: 'Cutoff (CO)',
};

const PROMPTS_6MAX = [
    {
        id: 'first-preflop',
        btnSeat: 0,
        targetRole: 'UTG',
        activeRoles: null,
        prompt: 'Tap the seat that acts FIRST preflop (Under the Gun / UTG).',
        explanation:
            'Preflop action always starts immediately clockwise (to the left) of the Big Blind. Because SB and BB already posted forced bets, UTG must make the very first voluntary decision.',
    },
    {
        id: 'first-postflop',
        btnSeat: 2,
        targetRole: 'SB',
        activeRoles: null,
        prompt: 'Tap the seat that acts FIRST postflop (Flop, Turn, and River).',
        explanation:
            'From the Flop onward, action starts with the first active seat clockwise from the Dealer Button (D) - which is the Small Blind.',
    },
    {
        id: 'cutoff',
        btnSeat: 4,
        targetRole: 'CO',
        activeRoles: null,
        prompt: 'Tap the Cutoff (CO) - one seat to the right of the Dealer Button.',
        explanation:
            'The Cutoff sits immediately counter-clockwise (right) of the Dealer Button. It is the second-most profitable seat at the table.',
    },
    {
        id: 'in-position-btn-bb',
        btnSeat: 1,
        targetRole: 'BTN',
        activeRoles: ['BTN', 'BB'],
        prompt: 'On the Flop, only the highlighted seats remain in the pot. Tap the player who is IN POSITION (acts last).',
        explanation:
            'The Dealer Button ALWAYS acts last on every postflop street (Flop, Turn, River), giving maximum information before committing chips.',
    },
    {
        id: 'last-preflop',
        btnSeat: 5,
        targetRole: 'BB',
        activeRoles: null,
        prompt: 'If nobody raises preflop, tap the seat that acts LAST preflop ("has the option").',
        explanation:
            'The Big Blind already has a live forced bet in the pot, so preflop action closes on the BB - who can check for free or raise if everyone only limped.',
    },
    {
        id: 'hijack',
        btnSeat: 3,
        targetRole: 'HJ',
        activeRoles: null,
        prompt: 'Tap the Hijack (HJ) - two seats to the right of the Dealer Button.',
        explanation:
            'Going counter-clockwise from the Button: 1 seat right is Cutoff (CO), 2 seats right is Hijack (HJ).',
    },
    {
        id: 'oop-utg-co',
        btnSeat: 0,
        targetRole: 'UTG',
        activeRoles: ['UTG', 'CO'],
        prompt: 'On the Turn, only the two highlighted seats remain. Tap the player who must act FIRST (Out of Position).',
        explanation:
            'Postflop order runs clockwise from the Button: SB -> BB -> UTG -> HJ -> CO -> BTN. Between UTG and CO, UTG sits closer clockwise to the Button and must act first.',
    },
    {
        id: 'next-button',
        btnSeat: 2,
        targetRole: 'SB',
        activeRoles: null,
        prompt: 'After this hand finishes, the Dealer Button moves clockwise. Tap who becomes the NEW Button next hand.',
        explanation:
            'The Dealer Button moves exactly one seat clockwise every hand - so the current Small Blind becomes the Button next hand!',
    },
    {
        id: 'next-bb',
        btnSeat: 4,
        targetRole: 'UTG',
        activeRoles: null,
        prompt: 'Look ahead one hand: tap the seat that will be forced to post the Big Blind NEXT hand.',
        explanation:
            'Every role shifts one seat clockwise each hand. Whoever is UTG right now will post the Big Blind on the very next deal!',
    },
    {
        id: 'threeway-ip',
        btnSeat: 5,
        targetRole: 'HJ',
        activeRoles: ['SB', 'BB', 'HJ'],
        prompt: 'In this 3-way Flop (highlighted seats), tap the player who acts LAST (In Position).',
        explanation:
            'Order clockwise from D: SB acts 1st, BB acts 2nd, and HJ acts LAST - making HJ In Position against both blinds.',
    },
];

const PROMPTS_9MAX = [
    {
        id: '9-first-preflop',
        btnSeat: 0,
        targetRole: 'UTG',
        activeRoles: null,
        prompt: '9-Max Table: Tap the seat that acts FIRST preflop (UTG).',
        explanation:
            'Even at a 9-handed full-ring table, UTG is always the first seat clockwise (left) of the Big Blind.',
    },
    {
        id: '9-first-postflop',
        btnSeat: 3,
        targetRole: 'SB',
        activeRoles: null,
        prompt: '9-Max Table: Tap the seat that acts FIRST postflop.',
        explanation:
            'Postflop action always starts with the Small Blind (first seat clockwise from the Dealer Button).',
    },
    {
        id: '9-cutoff',
        btnSeat: 6,
        targetRole: 'CO',
        activeRoles: null,
        prompt: '9-Max Table: Tap the Cutoff (CO).',
        explanation:
            'The Cutoff always sits one seat to the right (counter-clockwise) of the Dealer Button.',
    },
    {
        id: '9-hijack',
        btnSeat: 1,
        targetRole: 'HJ',
        activeRoles: null,
        prompt: '9-Max Table: Tap the Hijack (HJ) - two seats right of the Button.',
        explanation:
            'Count two seats counter-clockwise from D: Cutoff (CO) is 1st, Hijack (HJ) is 2nd.',
    },
    {
        id: '9-lojack',
        btnSeat: 4,
        targetRole: 'LJ',
        activeRoles: null,
        prompt: '9-Max Table: Tap the Lojack (LJ) - three seats right of the Button.',
        explanation:
            'In 9-Max, counting counter-clockwise from D gives CO -> HJ -> LJ (Lojack).',
    },
    {
        id: '9-utg1',
        btnSeat: 7,
        targetRole: 'UTG+1',
        activeRoles: null,
        prompt: '9-Max Table: Tap UTG+1 (second player to act preflop).',
        explanation:
            'Clockwise from BB: 1st is UTG, 2nd is UTG+1 - still early position, requiring tight opening ranges.',
    },
    {
        id: '9-ip-check',
        btnSeat: 2,
        targetRole: 'CO',
        activeRoles: ['BB', 'MP', 'CO'],
        prompt: '9-Max 3-Way Flop (highlighted seats): Tap the seat that acts LAST (In Position).',
        explanation:
            'Going clockwise from D: BB acts 1st, MP acts 2nd, and CO acts LAST (In Position).',
    },
    {
        id: '9-oop-check',
        btnSeat: 5,
        targetRole: 'UTG+1',
        activeRoles: ['UTG+1', 'HJ'],
        prompt: '9-Max Heads-Up Flop (highlighted seats): Tap who acts FIRST (Out of Position).',
        explanation:
            'UTG+1 sits earlier clockwise from the Dealer Button than HJ, so UTG+1 must act first on every postflop street.',
    },
    {
        id: '9-next-btn',
        btnSeat: 8,
        targetRole: 'SB',
        activeRoles: null,
        prompt: '9-Max Rotation: Tap who receives the Dealer Button on the NEXT hand.',
        explanation:
            'The button always rotates one seat clockwise - from BTN to the current SB.',
    },
    {
        id: '9-last-preflop',
        btnSeat: 3,
        targetRole: 'BB',
        activeRoles: null,
        prompt: '9-Max Table: Tap the seat that closes preflop action if nobody raises.',
        explanation:
            'The Big Blind acts last preflop unless a player behind raises and reopens the betting.',
    },
];

const COMPLETE_MIN_PROMPTS = 8;
const COMPLETE_MIN_ACCURACY = 70;

export function PositionRadarLab({ onComplete, soundEnabled = true }) {
    const haptic = useHaptics();
    const [tableMode, setTableMode] = useState('6max'); // '6max' | '9max'
    const [promptIdx, setPromptIdx] = useState(0);
    const [selectedSeat, setSelectedSeat] = useState(null);
    const [showLabels, setShowLabels] = useState(false);
    const [score, setScore] = useState(0);
    const [answered, setAnswered] = useState(0);
    const [streak, setStreak] = useState(0);
    const [localSound, setLocalSound] = useState(soundEnabled);
    const [completedBanner, setCompletedBanner] = useState(false);
    const completedRef = useRef(false);

    useEffect(() => {
        setLocalSound(soundEnabled);
    }, [soundEnabled]);

    const roles = tableMode === '6max' ? ROLES_6MAX : ROLES_9MAX;
    const prompts = tableMode === '6max' ? PROMPTS_6MAX : PROMPTS_9MAX;
    const currentPrompt = prompts[promptIdx % prompts.length];
    const seatCount = roles.length;

    const playSfx = useCallback(
        (name) => {
            if (!localSound) return;
            try {
                trainingSounds.init();
                trainingSounds.setEnabled(true);
                trainingSounds.play(name);
            } catch (_) {
                // ignore
            }
        },
        [localSound]
    );

    const seats = useMemo(() => {
        const radiusX = 41;
        const radiusY = 39;
        return Array.from({ length: seatCount }).map((_, seatNum) => {
            const offset = (seatNum - currentPrompt.btnSeat + seatCount) % seatCount;
            const role = roles[offset];
            const angle = -Math.PI / 2 + (seatNum * 2 * Math.PI) / seatCount;
            const xPct = 50 + radiusX * Math.cos(angle);
            const yPct = 50 + radiusY * Math.sin(angle);
            const isActiveInHand =
                !currentPrompt.activeRoles || currentPrompt.activeRoles.includes(role);
            return {
                seatNum,
                seatLabel: `S${seatNum + 1}`,
                role,
                xPct,
                yPct,
                isBtn: role === 'BTN',
                isSb: role === 'SB',
                isBb: role === 'BB',
                isActiveInHand,
            };
        });
    }, [seatCount, currentPrompt, roles]);

    const targetSeat = seats.find((s) => s.role === currentPrompt.targetRole);
    const isRevealed = selectedSeat !== null;
    const isCorrect = isRevealed && targetSeat && selectedSeat === targetSeat.seatNum;
    const accuracy = answered > 0 ? Math.round((score / answered) * 100) : 0;

    const handleModeSwitch = (nextMode) => {
        if (nextMode === tableMode) return;
        haptic('light');
        setTableMode(nextMode);
        setPromptIdx(0);
        setSelectedSeat(null);
    };

    const handleSeatClick = (seat) => {
        if (isRevealed) return;
        setSelectedSeat(seat.seatNum);
        const ok = seat.role === currentPrompt.targetRole;
        const nextAnswered = answered + 1;
        const nextScore = ok ? score + 1 : score;
        const nextAccuracy = Math.round((nextScore / nextAnswered) * 100);
        setAnswered(nextAnswered);
        setScore(nextScore);

        if (ok) {
            const nextStreak = streak + 1;
            setStreak(nextStreak);
            haptic('success');
            playSfx(nextStreak >= 3 ? 'streak' : 'correct');
        } else {
            setStreak(0);
            haptic('medium');
            playSfx('incorrect');
        }

        if (
            nextAnswered >= COMPLETE_MIN_PROMPTS &&
            nextAccuracy >= COMPLETE_MIN_ACCURACY &&
            !completedRef.current
        ) {
            completedRef.current = true;
            setCompletedBanner(true);
            playSfx('mastery');
            onComplete?.({ score: nextScore, total: nextAnswered, accuracy: nextAccuracy });
        }
    };

    const handleNext = () => {
        haptic('light');
        playSfx('questionLoad');
        setSelectedSeat(null);
        setPromptIdx((i) => (i + 1) % prompts.length);
    };

    const handleReset = () => {
        haptic('light');
        setPromptIdx(0);
        setSelectedSeat(null);
        setScore(0);
        setAnswered(0);
        setStreak(0);
    };

    return (
        <section className="pr-lab" aria-label="Rotating Dealer Button Position Radar">
            <style dangerouslySetInnerHTML={{ __html: `
                .pr-lab {
                    box-sizing: border-box;
                    width: 100%;
                    max-width: 100%;
                    overflow-x: hidden;
                    background: var(--sp-bg, #0B1220);
                    color: var(--sp-text-primary, #F1F5F9);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 16px;
                    padding: 16px;
                    font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                }
                .pr-lab *, .pr-lab *::before, .pr-lab *::after {
                    box-sizing: border-box;
                }
                .pr-lab button:focus-visible {
                    outline: 3px solid var(--sp-accent-cyan, #00D4FF);
                    outline-offset: 2px;
                }
                .pr-header {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                    gap: 10px;
                    margin-bottom: 12px;
                }
                .pr-title-row {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                }
                .pr-icon-box {
                    width: 40px;
                    height: 40px;
                    border-radius: 10px;
                    background: rgba(0, 212, 255, 0.14);
                    border: 1px solid rgba(0, 212, 255, 0.35);
                    color: #00D4FF;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .pr-title {
                    margin: 0;
                    font-size: 1.05rem;
                    font-weight: 700;
                }
                .pr-subtitle {
                    margin: 2px 0 0;
                    font-size: 0.8rem;
                    color: var(--sp-text-tertiary, #94A3B8);
                }
                .pr-controls-row {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                    gap: 8px;
                    margin-bottom: 12px;
                }
                .pr-pill-group {
                    display: flex;
                    gap: 6px;
                    flex-wrap: wrap;
                }
                .pr-pill {
                    min-height: 44px;
                    padding: 8px 14px;
                    border-radius: 10px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: var(--sp-text-secondary, #CBD5E1);
                    font-size: 0.82rem;
                    font-weight: 700;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                }
                .pr-pill[aria-pressed="true"] {
                    background: rgba(0, 212, 255, 0.16);
                    border-color: #00D4FF;
                    color: #00D4FF;
                }
                .pr-stat-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    padding: 6px 10px;
                    border-radius: 999px;
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                    font-size: 0.78rem;
                    font-weight: 700;
                    color: #CBD5E1;
                }
                .pr-icon-btn {
                    min-width: 44px;
                    min-height: 44px;
                    border-radius: 10px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: #CBD5E1;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                }
                .pr-complete-banner {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    padding: 10px 14px;
                    margin-bottom: 12px;
                    border-radius: 12px;
                    background: rgba(74, 222, 128, 0.12);
                    border: 1px solid rgba(74, 222, 128, 0.4);
                    color: #4ADE80;
                    font-size: 0.84rem;
                    font-weight: 600;
                }
                .pr-prompt-card {
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid rgba(0, 212, 255, 0.35);
                    border-radius: 14px;
                    padding: 12px 14px;
                    margin-bottom: 14px;
                }
                .pr-prompt-meta {
                    display: flex;
                    justify-content: space-between;
                    font-size: 0.74rem;
                    font-weight: 700;
                    color: #00D4FF;
                    margin-bottom: 4px;
                    text-transform: uppercase;
                    letter-spacing: 0.05em;
                }
                .pr-prompt-text {
                    margin: 0;
                    font-size: 0.96rem;
                    font-weight: 700;
                    color: #F1F5F9;
                    line-height: 1.4;
                }
                .pr-table-stage {
                    position: relative;
                    width: 100%;
                    max-width: 460px;
                    aspect-ratio: 1 / 0.86;
                    margin: 0 auto 14px;
                    user-select: none;
                }
                .pr-table-svg {
                    position: absolute;
                    inset: 0;
                    width: 100%;
                    height: 100%;
                    pointer-events: none;
                }
                .pr-seat-btn {
                    position: absolute;
                    transform: translate(-50%, -50%);
                    min-width: 56px;
                    min-height: 48px;
                    padding: 5px 8px;
                    border-radius: 12px;
                    border: 2px solid var(--sp-border, #283654);
                    background: #111A2E;
                    color: #F1F5F9;
                    cursor: pointer;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    gap: 2px;
                    transition: transform 0.14s ease, border-color 0.14s ease, background 0.14s ease;
                    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
                    z-index: 2;
                }
                .pr-seat-btn:hover:not(:disabled) {
                    border-color: #00D4FF;
                    transform: translate(-50%, -50%) scale(1.06);
                }
                .pr-seat-btn.in-hand {
                    border-color: #00D4FF;
                    box-shadow: 0 0 14px rgba(0, 212, 255, 0.35);
                }
                .pr-seat-btn.folded {
                    opacity: 0.42;
                }
                .pr-seat-btn.correct {
                    border-color: #4ADE80;
                    background: rgba(20, 83, 45, 0.9);
                    color: #4ADE80;
                    opacity: 1;
                    box-shadow: 0 0 18px rgba(74, 222, 128, 0.45);
                }
                .pr-seat-btn.wrong {
                    border-color: #F87171;
                    background: rgba(127, 29, 29, 0.9);
                    color: #FCA5A5;
                    opacity: 1;
                }
                .pr-seat-name {
                    font-size: 0.78rem;
                    font-weight: 800;
                    line-height: 1;
                }
                .pr-seat-sub {
                    font-size: 0.66rem;
                    font-weight: 700;
                    color: #94A3B8;
                    line-height: 1;
                }
                .pr-badge-row {
                    display: flex;
                    gap: 3px;
                    margin-top: 2px;
                }
                .pr-chip-tag {
                    font-size: 0.62rem;
                    font-weight: 800;
                    padding: 1px 5px;
                    border-radius: 999px;
                    line-height: 1.2;
                }
                .pr-chip-d {
                    background: #38BDF8;
                    color: #0B1220;
                }
                .pr-chip-sb {
                    background: #38BDF8;
                    color: #07101D;
                }
                .pr-chip-bb {
                    background: #60A5FA;
                    color: #0B1220;
                }
                .pr-feedback {
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 14px;
                    padding: 14px;
                }
                .pr-feedback.ok {
                    border-color: rgba(74, 222, 128, 0.5);
                }
                .pr-feedback.bad {
                    border-color: rgba(248, 113, 113, 0.5);
                }
                .pr-next-btn {
                    min-height: 46px;
                    padding: 10px 18px;
                    border-radius: 12px;
                    border: none;
                    background: linear-gradient(135deg, #00D4FF 0%, #0EA5E9 100%);
                    color: #07101D;
                    font-size: 0.9rem;
                    font-weight: 800;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                }
            ` }} />

            <div className="pr-header">
                <div className="pr-title-row">
                    <div className="pr-icon-box" aria-hidden="true">
                        <Compass size={20} />
                    </div>
                    <div>
                        <h3 className="pr-title">Rotating Dealer Button Position Radar</h3>
                        <p className="pr-subtitle">
                            Read Clockwise From The Dealer Button (D) - Never Memorize Fixed Screen Spots.
                        </p>
                    </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <span className="pr-stat-pill">
                        <Trophy size={14} color="#38BDF8" />
                        {score}/{answered} ({accuracy}%)
                    </span>
                    <span className="pr-stat-pill">
                        <Flame size={14} color="#60A5FA" />
                        {streak}
                    </span>
                    <button
                        type="button"
                        className="pr-icon-btn"
                        onClick={() => setLocalSound((s) => !s)}
                        aria-label={localSound ? 'Mute sound' : 'Unmute sound'}
                    >
                        {localSound ? <Volume2 size={17} /> : <VolumeX size={17} />}
                    </button>
                    <button
                        type="button"
                        className="pr-icon-btn"
                        onClick={handleReset}
                        aria-label="Reset radar score"
                    >
                        <RotateCcw size={17} />
                    </button>
                </div>
            </div>

            <div className="pr-controls-row">
                <div className="pr-pill-group" role="group" aria-label="Table size">
                    <button
                        type="button"
                        className="pr-pill"
                        aria-pressed={tableMode === '6max'}
                        onClick={() => handleModeSwitch('6max')}
                    >
                        <Users size={15} />
                        6-Max Table
                    </button>
                    <button
                        type="button"
                        className="pr-pill"
                        aria-pressed={tableMode === '9max'}
                        onClick={() => handleModeSwitch('9max')}
                    >
                        <Users size={15} />
                        9-Max Full Ring
                    </button>
                </div>

                <button
                    type="button"
                    className="pr-pill"
                    aria-pressed={showLabels}
                    onClick={() => {
                        haptic('light');
                        setShowLabels((v) => !v);
                    }}
                >
                    {showLabels ? <EyeOff size={15} /> : <Eye size={15} />}
                    {showLabels ? 'Hide Seat Labels' : 'Training Hint'}
                </button>
            </div>

            {completedBanner && (
                <div className="pr-complete-banner" role="status">
                    <Award size={18} />
                    Position Radar Mastered ({accuracy}% Across {answered} Prompts)! Try 9-Max Mode Too.
                </div>
            )}

            <div className="pr-prompt-card">
                <div className="pr-prompt-meta">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Target size={13} />
                        Prompt {(promptIdx % prompts.length) + 1} Of {prompts.length}
                    </span>
                    <span>
                        Goal: {COMPLETE_MIN_ACCURACY}%+ On {COMPLETE_MIN_PROMPTS} Prompts
                    </span>
                </div>
                <p className="pr-prompt-text">{currentPrompt.prompt}</p>
            </div>

            <div className="pr-table-stage" aria-label={`${tableMode} poker table`}>
                <svg className="pr-table-svg" viewBox="0 0 460 396" aria-hidden="true">
                    <defs>
                        <radialGradient id="prFeltGrad" cx="50%" cy="50%" r="55%">
                            <stop offset="0%" stopColor="#16393A" />
                            <stop offset="70%" stopColor="#0E232B" />
                            <stop offset="100%" stopColor="#0A1622" />
                        </radialGradient>
                    </defs>
                    {/* Outer rail */}
                    <ellipse
                        cx="230"
                        cy="198"
                        rx="162"
                        ry="122"
                        fill="#111A2E"
                        stroke="#283654"
                        strokeWidth="6"
                    />
                    {/* Felt */}
                    <ellipse
                        cx="230"
                        cy="198"
                        rx="148"
                        ry="108"
                        fill="url(#prFeltGrad)"
                        stroke="rgba(0, 212, 255, 0.3)"
                        strokeWidth="2"
                    />
                    {/* Clockwise directional arc */}
                    <path
                        d="M 188 156 A 56 42 0 0 1 274 156"
                        fill="none"
                        stroke="rgba(0, 212, 255, 0.45)"
                        strokeWidth="2"
                        strokeDasharray="4 4"
                    />
                    <polygon points="278,158 268,150 269,161" fill="#00D4FF" opacity="0.7" />
                    <text
                        x="230"
                        y="194"
                        textAnchor="middle"
                        fill="#CBD5E1"
                        fontSize="12"
                        fontWeight="700"
                        letterSpacing="1.4"
                    >
                        CLOCKWISE ACTION
                    </text>
                    <text
                        x="230"
                        y="214"
                        textAnchor="middle"
                        fill="#64748B"
                        fontSize="11"
                        fontWeight="600"
                    >
                        {tableMode === '6max' ? '6-MAX TABLE' : '9-MAX FULL RING'}
                    </text>
                </svg>

                {seats.map((seat) => {
                    const isTarget = seat.role === currentPrompt.targetRole;
                    const isPicked = selectedSeat === seat.seatNum;
                    const hasSubset = Boolean(currentPrompt.activeRoles);
                    let cls = '';
                    if (isRevealed) {
                        if (isTarget) cls = 'correct';
                        else if (isPicked) cls = 'wrong';
                    } else if (hasSubset) {
                        cls = seat.isActiveInHand ? 'in-hand' : 'folded';
                    }

                    const showRoleText = isRevealed || showLabels;

                    return (
                        <button
                            key={seat.seatNum}
                            type="button"
                            className={`pr-seat-btn ${cls}`}
                            style={{ left: `${seat.xPct}%`, top: `${seat.yPct}%` }}
                            disabled={isRevealed}
                            onClick={() => handleSeatClick(seat)}
                            aria-label={`Seat ${seat.seatNum + 1}${
                                seat.isBtn ? ', Dealer Button' : seat.isSb ? ', Small Blind' : seat.isBb ? ', Big Blind' : ''
                            }`}
                        >
                            <span className="pr-seat-name">
                                {showRoleText ? seat.role : seat.seatLabel}
                            </span>
                            {showRoleText && (
                                <span className="pr-seat-sub">{seat.seatLabel}</span>
                            )}
                            <div className="pr-badge-row">
                                {seat.isBtn && <span className="pr-chip-tag pr-chip-d">D</span>}
                                {seat.isSb && <span className="pr-chip-tag pr-chip-sb">SB</span>}
                                {seat.isBb && <span className="pr-chip-tag pr-chip-bb">BB</span>}
                            </div>
                        </button>
                    );
                })}
            </div>

            {isRevealed && (
                <div className={`pr-feedback ${isCorrect ? 'ok' : 'bad'}`} role="status">
                    <div
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            fontWeight: 700,
                            fontSize: '0.94rem',
                            color: isCorrect ? '#4ADE80' : '#F87171',
                            marginBottom: 6,
                        }}
                    >
                        {isCorrect ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
                        <span>
                            {isCorrect
                                ? `Spot On - ${ROLE_FULL_NAMES[currentPrompt.targetRole]}!`
                                : `Correct Seat: ${targetSeat?.seatLabel} (${ROLE_FULL_NAMES[currentPrompt.targetRole]})`}
                        </span>
                    </div>
                    <p
                        style={{
                            margin: 0,
                            fontSize: '0.85rem',
                            lineHeight: 1.5,
                            color: '#CBD5E1',
                        }}
                    >
                        {currentPrompt.explanation}
                    </p>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                        <button type="button" className="pr-next-btn" onClick={handleNext}>
                            Rotate Button &amp; Next
                            <ChevronRight size={17} />
                        </button>
                    </div>
                </div>
            )}
        </section>
    );
}

export default PositionRadarLab;
