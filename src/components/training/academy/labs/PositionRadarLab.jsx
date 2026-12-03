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
    Zap,
} from 'lucide-react';
import { trainingSounds } from '../../../../utils/trainingSounds';
import { useHaptics } from '../../../../hooks/useHaptics';
import { authedFetch, getAccessToken } from '../../../../lib/authUtils';
import { countLabel } from '../../../../lib/format/countLabel.mjs';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';
import { useAcademyPrefs } from '../../../../lib/academy/academyPrefs';
import {
    ARENA_BACKGROUND_REPEAT,
    ARENA_BACKGROUND_SIZE,
    ARENA_BACKDROP_COLOR,
} from '../../../../lib/clubArenaTheme';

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
const BLITZ_MIN_PERSIST = 5;
const PERSONAL_BEST_STORAGE_KEY = 'sp_academy_position_radar_best_streak';

function shuffleArray(items) {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function generateSeatBlitzPrompt(tableMode, roundNum) {
    const roles = tableMode === '6max' ? ROLES_6MAX : ROLES_9MAX;
    const seatCount = roles.length;
    const btnSeat = Math.floor(Math.random() * seatCount);
    const seatForRole = (role) => (btnSeat + roles.indexOf(role)) % seatCount;
    const seatLabel = (seatNum) => `Seat ${seatNum + 1}`;
    const postflopOrderIdx = (role) => (roles.indexOf(role) - 1 + seatCount) % seatCount;

    const archetype = roundNum % 4;

    if (archetype === 0) {
        // Exact Seat-Name identification (focus on non-blind/button seats so badges do not give it away)
        const nonMarkedRoles = roles.filter((r) => r !== 'BTN' && r !== 'SB' && r !== 'BB');
        const targetRole = nonMarkedRoles[Math.floor(Math.random() * nonMarkedRoles.length)];
        const targetSeatNum = seatForRole(targetRole);
        const distractors = shuffleArray(roles.filter((r) => r !== targetRole))
            .slice(0, 3)
            .map((r) => ROLE_FULL_NAMES[r]);
        const answer = ROLE_FULL_NAMES[targetRole];
        const options = shuffleArray([answer, ...distractors]);
        const offset = roles.indexOf(targetRole);
        return {
            id: `blitz-seat-${roundNum}-${btnSeat}-${targetRole}`,
            kind: 'Exact Seat Name',
            btnSeat,
            targetRole,
            highlightSeat: targetSeatNum,
            activeRoles: null,
            prompt: `The Dealer Button (D) Is At ${seatLabel(btnSeat)}. What Position Is Highlighted At ${seatLabel(targetSeatNum)}?`,
            options,
            answer,
            explanation: `Counting ${countLabel(offset, 'Seat')} clockwise from the Dealer Button at ${seatLabel(btnSeat)} lands on ${seatLabel(targetSeatNum)} - ${answer}.`,
        };
    }

    if (archetype === 1) {
        // Preflop vs Postflop first/last to act or next-hand rotation
        const subVariants = [
            {
                key: 'first-preflop',
                kind: 'Preflop Action Order',
                targetRole: 'UTG',
                prompt: `Dealer Button Is At ${seatLabel(btnSeat)} (${tableMode === '6max' ? '6-Max' : '9-Max'}). Which Seat Acts FIRST Preflop?`,
                explanation: (ansSeat) =>
                    `Preflop action always opens immediately clockwise (left) of the Big Blind - making ${ansSeat} (Under the Gun) first to act.`,
            },
            {
                key: 'first-postflop',
                kind: 'Postflop Action Order',
                targetRole: 'SB',
                prompt: `Dealer Button Is At ${seatLabel(btnSeat)}. All Seats See The Flop. Which Seat Acts FIRST Postflop?`,
                explanation: (ansSeat) =>
                    `From the Flop onward, action starts with the first active seat clockwise from the Dealer Button - ${ansSeat} (Small Blind).`,
            },
            {
                key: 'last-preflop',
                kind: 'Preflop Closing Option',
                targetRole: 'BB',
                prompt: `Dealer Button Is At ${seatLabel(btnSeat)}. If Nobody Raises Preflop, Which Seat Acts LAST With The Option?`,
                explanation: (ansSeat) =>
                    `${ansSeat} (Big Blind) already posted a live forced bet, so preflop action closes on the Big Blind when everyone limps.`,
            },
            {
                key: 'next-button',
                kind: 'Button Rotation',
                targetRole: 'SB',
                prompt: `Dealer Button Is At ${seatLabel(btnSeat)} This Hand. Which Seat Receives The Dealer Button Next Hand?`,
                explanation: (ansSeat) =>
                    `The Dealer Button moves one seat clockwise after every hand - so ${ansSeat} (current Small Blind) becomes the Button next deal.`,
            },
        ];
        const variant = subVariants[Math.floor(Math.random() * subVariants.length)];
        const targetSeatNum = seatForRole(variant.targetRole);
        const answer = seatLabel(targetSeatNum);
        const otherSeats = shuffleArray(
            Array.from({ length: seatCount }, (_, idx) => idx).filter((idx) => idx !== targetSeatNum)
        )
            .slice(0, 3)
            .map((idx) => seatLabel(idx));
        const options = shuffleArray([answer, ...otherSeats]);
        return {
            id: `blitz-order-${roundNum}-${btnSeat}-${variant.key}`,
            kind: variant.kind,
            btnSeat,
            targetRole: variant.targetRole,
            highlightSeat: null,
            activeRoles: null,
            prompt: variant.prompt,
            options,
            answer,
            explanation: variant.explanation(answer),
        };
    }

    // Archetypes 2 & 3: IP vs OOP (4 highlighted seats active postflop)
    const activeRoles = shuffleArray(roles).slice(0, 4);
    const sortedPostflop = [...activeRoles].sort(
        (a, b) => postflopOrderIdx(a) - postflopOrderIdx(b)
    );
    const askInPosition = archetype === 2;
    const targetRole = askInPosition
        ? sortedPostflop[sortedPostflop.length - 1]
        : sortedPostflop[0];
    const targetSeatNum = seatForRole(targetRole);
    const answer = seatLabel(targetSeatNum);
    const options = shuffleArray(activeRoles.map((r) => seatLabel(seatForRole(r))));
    const orderChain = sortedPostflop
        .map((r) => `${seatLabel(seatForRole(r))} (${r})`)
        .join(' -> ');

    return {
        id: `blitz-ipoop-${roundNum}-${btnSeat}-${askInPosition ? 'ip' : 'oop'}`,
        kind: askInPosition ? 'In Position (Acts Last)' : 'Out Of Position (Acts First)',
        btnSeat,
        targetRole,
        highlightSeat: null,
        activeRoles,
        prompt: askInPosition
            ? `Four Highlighted Seats Reach The Flop (Button At ${seatLabel(btnSeat)}). Which Seat Is IN POSITION (Acts LAST)?`
            : `Four Highlighted Seats Reach The Turn (Button At ${seatLabel(btnSeat)}). Which Seat Is OUT OF POSITION (Acts FIRST)?`,
        options,
        answer,
        explanation: askInPosition
            ? `Postflop order runs clockwise from the Dealer Button: ${orderChain}. ${answer} (${ROLE_FULL_NAMES[targetRole]}) acts LAST with full information.`
            : `Postflop order runs clockwise from the Dealer Button: ${orderChain}. ${answer} (${ROLE_FULL_NAMES[targetRole]}) sits earliest clockwise from D and must act FIRST.`,
    };
}

export function PositionRadarLab({ onComplete, soundEnabled = true }) {
    const haptic = useHaptics();
    const arenaTheme = useClubArenaTableTheme();
    const [prefs] = useAcademyPrefs();
    const [labMode, setLabMode] = useState('curated'); // 'curated' | 'blitz'
    const [tableMode, setTableMode] = useState('6max'); // '6max' | '9max'
    const [promptIdx, setPromptIdx] = useState(0);
    const [selectedSeat, setSelectedSeat] = useState(null);
    const [showLabels, setShowLabels] = useState(false);
    const [score, setScore] = useState(0);
    const [answered, setAnswered] = useState(0);
    const [streak, setStreak] = useState(0);
    const [bestStreak, setBestStreak] = useState(0);
    const [localSound, setLocalSound] = useState(soundEnabled);
    const [completedBanner, setCompletedBanner] = useState(false);
    const completedRef = useRef(false);
    const curatedPersistedRef = useRef(false);
    const runStartRef = useRef(Date.now());

    // Endless Seat Blitz state
    const [blitzRound, setBlitzRound] = useState(1);
    const [blitzPrompt, setBlitzPrompt] = useState(() => generateSeatBlitzPrompt('6max', 0));
    const [blitzChoice, setBlitzChoice] = useState(null);
    const [blitzScore, setBlitzScore] = useState(0);
    const [blitzAnswered, setBlitzAnswered] = useState(0);
    const [blitzStreak, setBlitzStreak] = useState(0);
    const [blitzBestStreak, setBlitzBestStreak] = useState(0);
    const [personalBestStreak, setPersonalBestStreak] = useState(0);
    const lastPersistedBlitzRef = useRef(0);

    useEffect(() => {
        setLocalSound(soundEnabled);
    }, [soundEnabled]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        try {
            const saved = Number(localStorage.getItem(PERSONAL_BEST_STORAGE_KEY) || 0);
            if (Number.isFinite(saved) && saved > 0) {
                setPersonalBestStreak(saved);
            }
        } catch (_) {
            // ignore storage errors
        }
    }, []);

    const persistLabRun = useCallback((modeName, correctCount, totalCount, runBestStreak) => {
        if (totalCount < 1 || !getAccessToken()) return;
        const accuracyPct = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
        const durationSec = Math.max(0, Math.round((Date.now() - runStartRef.current) / 1000));
        authedFetch('/api/training/academy/lab-run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                labId: 'position-radar',
                mode: modeName,
                correctCount,
                totalCount,
                accuracyPct,
                bestStreak: runBestStreak,
                durationSec,
            }),
        }).catch(() => {});
    }, []);

    const flushPendingBlitzRun = useCallback(
        (curScore, curAnswered, curBest) => {
            if (curAnswered >= BLITZ_MIN_PERSIST && curAnswered !== lastPersistedBlitzRef.current) {
                lastPersistedBlitzRef.current = curAnswered;
                persistLabRun(`endless_seat_blitz_${tableMode}`, curScore, curAnswered, curBest);
            }
        },
        [persistLabRun, tableMode]
    );

    const isBlitz = labMode === 'blitz';
    const roles = tableMode === '6max' ? ROLES_6MAX : ROLES_9MAX;
    const prompts = tableMode === '6max' ? PROMPTS_6MAX : PROMPTS_9MAX;
    const curatedPrompt = prompts[promptIdx % prompts.length];
    const activePrompt = isBlitz ? blitzPrompt : curatedPrompt;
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
            const offset = (seatNum - activePrompt.btnSeat + seatCount) % seatCount;
            const role = roles[offset];
            const angle = -Math.PI / 2 + (seatNum * 2 * Math.PI) / seatCount;
            const xPct = 50 + radiusX * Math.cos(angle);
            const yPct = 50 + radiusY * Math.sin(angle);
            const isActiveInHand =
                !activePrompt.activeRoles || activePrompt.activeRoles.includes(role);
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
    }, [seatCount, activePrompt, roles]);

    const targetSeat = seats.find((s) => s.role === activePrompt.targetRole);
    const isRevealed = isBlitz ? blitzChoice !== null : selectedSeat !== null;
    const isCorrect = isBlitz
        ? blitzChoice !== null && blitzChoice === blitzPrompt.answer
        : isRevealed && targetSeat && selectedSeat === targetSeat.seatNum;

    const displayScore = isBlitz ? blitzScore : score;
    const displayAnswered = isBlitz ? blitzAnswered : answered;
    const displayStreak = isBlitz ? blitzStreak : streak;
    const accuracy = displayAnswered > 0 ? Math.round((displayScore / displayAnswered) * 100) : 0;

    const handleLabModeSwitch = (nextLabMode) => {
        if (nextLabMode === labMode) return;
        haptic('light');
        if (labMode === 'blitz') {
            flushPendingBlitzRun(blitzScore, blitzAnswered, blitzBestStreak);
        }
        setLabMode(nextLabMode);
        runStartRef.current = Date.now();
        if (nextLabMode === 'blitz') {
            setBlitzChoice(null);
            setBlitzPrompt(generateSeatBlitzPrompt(tableMode, blitzRound));
        }
    };

    const handleModeSwitch = (nextMode) => {
        if (nextMode === tableMode) return;
        haptic('light');
        if (labMode === 'blitz') {
            flushPendingBlitzRun(blitzScore, blitzAnswered, blitzBestStreak);
            setBlitzChoice(null);
            setBlitzRound(1);
            setBlitzScore(0);
            setBlitzAnswered(0);
            setBlitzStreak(0);
            setBlitzBestStreak(0);
            lastPersistedBlitzRef.current = 0;
            setBlitzPrompt(generateSeatBlitzPrompt(nextMode, 0));
        }
        setTableMode(nextMode);
        setPromptIdx(0);
        setSelectedSeat(null);
        runStartRef.current = Date.now();
    };

    const handleSeatClick = (seat) => {
        if (isBlitz || isRevealed) return;
        setSelectedSeat(seat.seatNum);
        const ok = seat.role === curatedPrompt.targetRole;
        const nextAnswered = answered + 1;
        const nextScore = ok ? score + 1 : score;
        const nextAccuracy = Math.round((nextScore / nextAnswered) * 100);
        setAnswered(nextAnswered);
        setScore(nextScore);

        let nextBest = bestStreak;
        if (ok) {
            const nextStreak = streak + 1;
            setStreak(nextStreak);
            nextBest = Math.max(bestStreak, nextStreak);
            setBestStreak(nextBest);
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
            if (!curatedPersistedRef.current) {
                curatedPersistedRef.current = true;
                persistLabRun(`curated_${tableMode}`, nextScore, nextAnswered, nextBest);
            }
        } else if (nextAnswered === prompts.length && !curatedPersistedRef.current) {
            curatedPersistedRef.current = true;
            persistLabRun(`curated_${tableMode}`, nextScore, nextAnswered, nextBest);
        }
    };

    const handleBlitzSelect = (opt) => {
        if (blitzChoice !== null) return;
        setBlitzChoice(opt);
        const ok = opt === blitzPrompt.answer;
        const nextAnswered = blitzAnswered + 1;
        const nextScore = ok ? blitzScore + 1 : blitzScore;
        const nextAccuracy = Math.round((nextScore / nextAnswered) * 100);
        setBlitzAnswered(nextAnswered);
        setBlitzScore(nextScore);

        let nextBest = blitzBestStreak;
        if (ok) {
            const nextStreak = blitzStreak + 1;
            setBlitzStreak(nextStreak);
            nextBest = Math.max(blitzBestStreak, nextStreak);
            setBlitzBestStreak(nextBest);
            if (nextBest > personalBestStreak) {
                setPersonalBestStreak(nextBest);
                try {
                    localStorage.setItem(PERSONAL_BEST_STORAGE_KEY, String(nextBest));
                } catch (_) {
                    // ignore
                }
            }
            haptic('success');
            playSfx(nextStreak >= 3 ? 'streak' : 'correct');
        } else {
            setBlitzStreak(0);
            haptic('medium');
            playSfx('incorrect');
        }

        if (nextAnswered >= BLITZ_MIN_PERSIST && nextAnswered % 5 === 0) {
            lastPersistedBlitzRef.current = nextAnswered;
            persistLabRun(`endless_seat_blitz_${tableMode}`, nextScore, nextAnswered, nextBest);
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
        if (isBlitz) {
            const nextRound = blitzRound + 1;
            setBlitzRound(nextRound);
            setBlitzChoice(null);
            setBlitzPrompt(generateSeatBlitzPrompt(tableMode, nextRound));
            return;
        }
        setSelectedSeat(null);
        setPromptIdx((i) => (i + 1) % prompts.length);
    };

    const handleReset = () => {
        haptic('light');
        if (isBlitz) {
            flushPendingBlitzRun(blitzScore, blitzAnswered, blitzBestStreak);
            setBlitzRound(1);
            setBlitzChoice(null);
            setBlitzScore(0);
            setBlitzAnswered(0);
            setBlitzStreak(0);
            setBlitzBestStreak(0);
            lastPersistedBlitzRef.current = 0;
            runStartRef.current = Date.now();
            setBlitzPrompt(generateSeatBlitzPrompt(tableMode, 0));
            return;
        }
        setPromptIdx(0);
        setSelectedSeat(null);
        setScore(0);
        setAnswered(0);
        setStreak(0);
        setBestStreak(0);
        curatedPersistedRef.current = false;
        runStartRef.current = Date.now();
    };

    const keyHandlerRef = useRef(null);
    keyHandlerRef.current = (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (
            e.target &&
            (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable)
        ) {
            return;
        }
        if (isBlitz) {
            if (blitzChoice === null) {
                const idxMap = { '1': 0, '2': 1, '3': 2, '4': 3 };
                if (e.key in idxMap && blitzPrompt.options[idxMap[e.key]] !== undefined) {
                    e.preventDefault();
                    handleBlitzSelect(blitzPrompt.options[idxMap[e.key]]);
                }
            } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
                e.preventDefault();
                handleNext();
            }
        } else if (isRevealed && (e.key === 'Enter' || e.key === 'ArrowRight')) {
            e.preventDefault();
            handleNext();
        }
    };

    useEffect(() => {
        const onKeyDown = (e) => keyHandlerRef.current?.(e);
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    return (
        <section className="pr-lab" aria-label="Rotating Dealer Button Position Radar">
            <style dangerouslySetInnerHTML={{ __html: `
                .pr-lab {
                    box-sizing: border-box;
                    width: 100%;
                    max-width: 100%;
                    overflow-x: hidden;
                    background: var(--sp-bg, #0B1220);
                    color: var(--sp-text-primary, #F8FAFC);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 8px;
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
                    border-radius: 8px;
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
                .pr-mode-tabs {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 8px;
                    margin-bottom: 12px;
                }
                @media (max-width: 600px) {
                    .pr-mode-tabs {
                        grid-template-columns: 1fr;
                    }
                }
                .pr-mode-tab {
                    min-height: 44px;
                    padding: 8px 14px;
                    border-radius: 8px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: var(--sp-text-secondary, #CBD5E1);
                    font-size: 0.84rem;
                    font-weight: 700;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    gap: 7px;
                }
                .pr-mode-tab[aria-selected="true"] {
                    background: rgba(0, 212, 255, 0.16);
                    border-color: #00D4FF;
                    color: #00D4FF;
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
                    border-radius: 8px;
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
                    border-radius: 6px;
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                    font-size: 0.78rem;
                    font-weight: 700;
                    color: #CBD5E1;
                }
                .pr-icon-btn {
                    min-width: 44px;
                    min-height: 44px;
                    border-radius: 8px;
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
                    border-radius: 8px;
                    background: rgba(74, 222, 128, 0.12);
                    border: 1px solid rgba(74, 222, 128, 0.4);
                    color: #4ADE80;
                    font-size: 0.84rem;
                    font-weight: 600;
                }
                .pr-prompt-card {
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid rgba(0, 212, 255, 0.35);
                    border-radius: 8px;
                    padding: 12px 14px;
                    margin-bottom: 14px;
                }
                .pr-prompt-meta {
                    display: flex;
                    flex-wrap: wrap;
                    justify-content: space-between;
                    gap: 6px;
                    font-size: 0.75rem;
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
                    color: #F8FAFC;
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
                    border-radius: 8px;
                    border: 2px solid var(--sp-border, #283654);
                    background: #111A2E;
                    color: #F8FAFC;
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
                .pr-seat-btn.blitz-focus {
                    border-color: #22D3EE;
                    background: rgba(0, 212, 255, 0.18);
                    box-shadow: 0 0 16px rgba(0, 212, 255, 0.45);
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
                    line-height: 1.1;
                }
                .pr-seat-sub {
                    font-size: 0.75rem;
                    font-weight: 700;
                    color: #94A3B8;
                    line-height: 1.1;
                }
                .pr-badge-row {
                    display: flex;
                    gap: 3px;
                    margin-top: 2px;
                }
                .pr-chip-tag {
                    font-size: 0.75rem;
                    font-weight: 800;
                    padding: 1px 5px;
                    border-radius: 4px;
                    line-height: 1.2;
                }
                .pr-chip-d {
                    background: #38BDF8;
                    color: #0B1220;
                }
                .pr-chip-sb {
                    background: #22D3EE;
                    color: #06101F;
                }
                .pr-chip-bb {
                    background: #60A5FA;
                    color: #0B1220;
                }
                .pr-blitz-options {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: 10px;
                    margin-bottom: 14px;
                }
                @media (max-width: 600px) {
                    .pr-blitz-options {
                        grid-template-columns: 1fr;
                    }
                }
                .pr-blitz-opt {
                    min-height: 48px;
                    padding: 12px 14px;
                    border-radius: 8px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: #F8FAFC;
                    font-size: 0.88rem;
                    font-weight: 700;
                    text-align: left;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    transition: border-color 0.14s ease, background 0.14s ease;
                }
                .pr-blitz-opt:hover:not(:disabled) {
                    border-color: #00D4FF;
                    background: #18233C;
                }
                .pr-blitz-opt.correct {
                    border-color: #4ADE80;
                    background: rgba(74, 222, 128, 0.16);
                    color: #4ADE80;
                }
                .pr-blitz-opt.wrong {
                    border-color: #F87171;
                    background: rgba(248, 113, 113, 0.16);
                    color: #FCA5A5;
                }
                .pr-feedback {
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 8px;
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
                    border-radius: 8px;
                    border: none;
                    background: linear-gradient(135deg, #00D4FF 0%, #3B82F6 100%);
                    color: #040D18;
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
                        {displayScore}/{displayAnswered} ({accuracy}%)
                    </span>
                    <span className="pr-stat-pill">
                        <Flame size={14} color="#60A5FA" />
                        {displayStreak}
                    </span>
                    {isBlitz && (
                        <span className="pr-stat-pill">
                            <Award size={14} color="#4ADE80" />
                            Best {personalBestStreak}
                        </span>
                    )}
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

            <div className="pr-mode-tabs" role="tablist" aria-label="Position radar modes">
                <button
                    type="button"
                    role="tab"
                    className="pr-mode-tab"
                    aria-selected={!isBlitz}
                    onClick={() => handleLabModeSwitch('curated')}
                >
                    <Target size={16} />
                    Curated Seat Radar
                </button>
                <button
                    type="button"
                    role="tab"
                    className="pr-mode-tab"
                    aria-selected={isBlitz}
                    onClick={() => handleLabModeSwitch('blitz')}
                >
                    <Zap size={16} />
                    Endless Seat Blitz
                </button>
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
                    Position Radar Mastered ({accuracy}% Across {countLabel(displayAnswered, 'Prompt')})! Try 9-Max Or Endless Seat Blitz.
                </div>
            )}

            <div className="pr-prompt-card">
                <div className="pr-prompt-meta">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        {isBlitz ? <Zap size={13} /> : <Target size={13} />}
                        {isBlitz
                            ? `Blitz Hand ${blitzRound} - ${blitzPrompt.kind}`
                            : `Prompt ${(promptIdx % prompts.length) + 1} Of ${prompts.length}`}
                    </span>
                    <span>
                        {isBlitz
                            ? `Personal Best: ${countLabel(personalBestStreak, 'Hand')}`
                            : `Goal: ${COMPLETE_MIN_ACCURACY}%+ On ${countLabel(COMPLETE_MIN_PROMPTS, 'Prompt')}`}
                    </span>
                </div>
                <p className="pr-prompt-text">{activePrompt.prompt}</p>
            </div>

            <div
                data-four-color-deck={prefs.fourColorDeck ? 'true' : 'false'}
                style={{
                    borderRadius: 8,
                    padding: '14px 10px',
                    marginBottom: 14,
                    border: '1px solid rgba(56, 189, 248, 0.28)',
                    backgroundColor: ARENA_BACKDROP_COLOR,
                    backgroundImage:
                        arenaTheme?.backgroundLayers ||
                        'linear-gradient(180deg, #101828 0%, #0b1424 45%, #060a12 100%)',
                    backgroundSize: arenaTheme?.backgroundLayers ? ARENA_BACKGROUND_SIZE : 'cover',
                    backgroundRepeat: arenaTheme?.backgroundLayers ? ARENA_BACKGROUND_REPEAT : 'no-repeat',
                }}
            >
            <div className="pr-table-stage" style={{ marginBottom: 0 }} aria-label={`${tableMode} poker table`}>
                <div
                    aria-hidden="true"
                    style={{
                        position: 'absolute',
                        inset: 0,
                        clipPath: 'ellipse(32.2% 27.3% at 50% 50%)',
                        background:
                            arenaTheme?.feltLayers ||
                            'radial-gradient(ellipse at center, #16393A 0%, #0E232B 70%, #06101F 100%)',
                        pointerEvents: 'none',
                    }}
                />
                <svg className="pr-table-svg" viewBox="0 0 460 396" aria-hidden="true">
                    {/* Outer rail */}
                    <ellipse
                        cx="230"
                        cy="198"
                        rx="162"
                        ry="122"
                        fill="none"
                        stroke="#283654"
                        strokeWidth="14"
                    />
                    {/* Felt rim */}
                    <ellipse
                        cx="230"
                        cy="198"
                        rx="148"
                        ry="108"
                        fill="none"
                        stroke="rgba(0, 212, 255, 0.38)"
                        strokeWidth="2.5"
                    />
                    {/* Clockwise directional arc */}
                    <path
                        d="M 188 156 A 56 42 0 0 1 274 156"
                        fill="none"
                        stroke="rgba(0, 212, 255, 0.55)"
                        strokeWidth="2"
                        strokeDasharray="4 4"
                    />
                    <polygon points="278,158 268,150 269,161" fill="#00D4FF" opacity="0.85" />
                    <text
                        x="230"
                        y="194"
                        textAnchor="middle"
                        fill="#F8FAFC"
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
                        fill="#CBD5E1"
                        fontSize="12"
                        fontWeight="600"
                    >
                        {tableMode === '6max' ? '6-MAX TABLE' : '9-MAX FULL RING'}
                    </text>
                </svg>

                {seats.map((seat) => {
                    const isTarget = seat.role === activePrompt.targetRole;
                    const isPicked = !isBlitz && selectedSeat === seat.seatNum;
                    const isBlitzFocus = isBlitz && blitzPrompt.highlightSeat === seat.seatNum;
                    const hasSubset = Boolean(activePrompt.activeRoles);
                    let cls = '';
                    if (isRevealed) {
                        if (isTarget) cls = 'correct';
                        else if (isPicked) cls = 'wrong';
                        else if (hasSubset && !seat.isActiveInHand) cls = 'folded';
                    } else if (isBlitzFocus) {
                        cls = 'blitz-focus';
                    } else if (hasSubset) {
                        cls = seat.isActiveInHand ? 'in-hand' : 'folded';
                    }

                    const showRoleText = isRevealed || (showLabels && !isBlitzFocus);

                    return (
                        <button
                            key={seat.seatNum}
                            type="button"
                            className={`pr-seat-btn ${cls}`}
                            style={{ left: `${seat.xPct}%`, top: `${seat.yPct}%` }}
                            disabled={isBlitz || isRevealed}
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
                                {seat.isBtn && (
                                    <span
                                        className="pr-chip-tag pr-chip-d"
                                        style={{
                                            background: arenaTheme?.dealerButton?.bg || '#38BDF8',
                                            color: arenaTheme?.dealerButton?.color || '#0B1220',
                                        }}
                                    >
                                        D
                                    </span>
                                )}
                                {seat.isSb && <span className="pr-chip-tag pr-chip-sb">SB</span>}
                                {seat.isBb && <span className="pr-chip-tag pr-chip-bb">BB</span>}
                            </div>
                        </button>
                    );
                })}
            </div>
            </div>

            {isBlitz && (
                <div className="pr-blitz-options" role="group" aria-label="Endless seat blitz choices">
                    {blitzPrompt.options.map((opt, idx) => {
                        let cls = '';
                        if (blitzChoice !== null) {
                            if (opt === blitzPrompt.answer) cls = 'correct';
                            else if (opt === blitzChoice) cls = 'wrong';
                        }
                        return (
                            <button
                                key={opt}
                                type="button"
                                className={`pr-blitz-opt ${cls}`}
                                disabled={blitzChoice !== null}
                                onClick={() => handleBlitzSelect(opt)}
                            >
                                {blitzChoice !== null && opt === blitzPrompt.answer && (
                                    <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
                                )}
                                {blitzChoice !== null &&
                                    opt === blitzChoice &&
                                    opt !== blitzPrompt.answer && (
                                        <XCircle size={17} style={{ flexShrink: 0 }} />
                                    )}
                                <span style={{ color: '#94A3B8', fontSize: 12, fontWeight: 800, flexShrink: 0 }}>
                                    [{idx + 1}]
                                </span>
                                <span>{opt}</span>
                            </button>
                        );
                    })}
                </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
                <span
                    style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        padding: '4px 10px',
                        borderRadius: 6,
                        background: '#06101F',
                        border: '1px solid rgba(148, 163, 184, 0.28)',
                        color: '#94A3B8',
                        fontSize: 12,
                        fontWeight: 700,
                    }}
                >
                    {isBlitz
                        ? 'Keys: 1-4 Pick Seat · Enter / Right Arrow Next'
                        : 'Keys: Enter / Right Arrow Next Hand'}
                </span>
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
                            {isBlitz
                                ? isCorrect
                                    ? `Spot On - ${blitzPrompt.answer}!`
                                    : `Correct Answer: ${blitzPrompt.answer}`
                                : isCorrect
                                ? `Spot On - ${ROLE_FULL_NAMES[activePrompt.targetRole]}!`
                                : `Correct Seat: ${targetSeat?.seatLabel} (${ROLE_FULL_NAMES[activePrompt.targetRole]})`}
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
                        {activePrompt.explanation}
                    </p>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                        <button type="button" className="pr-next-btn" onClick={handleNext}>
                            {isBlitz ? 'Next Blitz Hand' : 'Rotate Button & Next'}
                            <ChevronRight size={17} />
                        </button>
                    </div>
                </div>
            )}
        </section>
    );
}

export default PositionRadarLab;
