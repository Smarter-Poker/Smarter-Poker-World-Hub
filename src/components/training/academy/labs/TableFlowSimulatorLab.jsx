import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
    Play,
    Coins,
    CheckCircle2,
    XCircle,
    ChevronRight,
    RotateCcw,
    Lock,
    Award,
    Layers,
    Info,
    AlertTriangle,
    Trophy,
    Volume2,
    VolumeX,
    Sparkles,
    Flame,
    Zap,
} from 'lucide-react';
import Card from '../../Card';
import Chip from '../../Chip';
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
 * TableFlowSimulatorLab - Lab 2: Animated 6-Max Hand Walkthrough & Side-Pot / Chip-Stack Lab
 * Tab A:
 *   1. Step-by-Step 6-Max Hand Walkthrough (Blinds -> Preflop -> Flop -> Turn -> River -> Showdown)
 *      teaching legal actions and WHY Check disappears when facing a bet.
 *   2. Interactive Short-Stack All-In Side-Pot Visualizer showing Main Pot vs Side Pot payout order.
 * Tab B:
 *   Visual Chip-Stack & Pot Counter using Chip.tsx (White $1, Red $5, Green $25, Black $100)
 *   for counting stacks, "how much more to call?", half-pot bets, and min-raise math.
 */

const SIDEPOT_SCENARIOS = [
    {
        id: 'classic-3way',
        title: 'Classic Short-Stack All-In ($30 / $100 / $100)',
        players: [
            { name: 'Seat 1 (Short Stack)', stack: 30, hand: ['Ah', 'Ad'], desc: 'Pocket Aces (Best Hand)' },
            { name: 'Seat 2 (Mid Stack)', stack: 100, hand: ['Ks', 'Kc'], desc: 'Pocket Kings (2nd Best)' },
            { name: 'Seat 3 (Big Stack)', stack: 100, hand: ['Qd', 'Qh'], desc: 'Pocket Queens (3rd Best)' },
        ],
        mainPot: 90,
        mainFormula: '$30 × 3 players = $90',
        sidePot: 140,
        sideFormula: '($100 − $30) × 2 players = $140',
        sideWinner: 'Seat 2 (Pocket Kings)',
        mainWinner: 'Seat 1 (Pocket Aces)',
        takeaway:
            'Seat 1 can only win up to $30 from each opponent ($90 Main Pot). The extra $70 each from Seat 2 and Seat 3 forms a $140 Side Pot that Seat 1 is ineligible to win. Dealers award the Side Pot first (Seat 2 beats Seat 3), then the Main Pot (Seat 1 beats all).',
    },
    {
        id: 'squeeze-3way',
        title: 'Short-Stack Doubles, Side Pot Still Bigger ($20 / $75 / $75)',
        players: [
            { name: 'Seat 1 (Short Stack)', stack: 20, hand: ['Ac', 'Kc'], desc: 'Ace-High Flush (Best Hand)' },
            { name: 'Seat 2 (Covered)', stack: 75, hand: ['Js', 'Jd'], desc: 'Set of Jacks (2nd Best)' },
            { name: 'Seat 3 (Caller)', stack: 75, hand: ['As', 'Qh'], desc: 'Top Pair Aces (3rd Best)' },
        ],
        mainPot: 60,
        mainFormula: '$20 × 3 players = $60',
        sidePot: 110,
        sideFormula: '($75 − $20) × 2 players = $110',
        sideWinner: 'Seat 2 (Set of Jacks)',
        mainWinner: 'Seat 1 (Ace-High Flush)',
        takeaway:
            'Even though Seat 1 holds the best hand overall, their stack capped the Main Pot at $60. Seat 2 still walks away with a $110 Side Pot profit by beating Seat 3!',
    },
    {
        id: 'bigstack-scoop',
        title: 'Deep Stack Scoops Both Pots ($40 / $120 / $120)',
        players: [
            { name: 'Seat 1 (Short Stack)', stack: 40, hand: ['Ts', 'Th'], desc: 'Pair of Tens (3rd Best)' },
            { name: 'Seat 2 (All-In)', stack: 120, hand: ['Ah', 'Ks'], desc: 'Top Pair Aces (2nd Best)' },
            { name: 'Seat 3 (Big Stack)', stack: 120, hand: ['7c', '7d'], desc: 'Set of Sevens (Best Hand!)' },
        ],
        mainPot: 120,
        mainFormula: '$40 × 3 players = $120',
        sidePot: 160,
        sideFormula: '($120 − $40) × 2 players = $160',
        sideWinner: 'Seat 3 (Set of Sevens)',
        mainWinner: 'Seat 3 (Set of Sevens)',
        takeaway:
            'When a deeper stack holds the best hand of all three players, they scoop BOTH the $160 Side Pot and the $120 Main Pot ($280 total), eliminating Seat 1 and Seat 2.',
    },
];

const CHIP_DRILLS = [
    {
        id: 'count-1',
        type: 'Count the Stack',
        prompt: 'Count this bet made of Green ($25), Red ($5), and White ($1) chips. What is the total?',
        stacks: [
            { denom: 25, count: 2 },
            { denom: 5, count: 3 },
            { denom: 1, count: 4 },
        ],
        options: ['$59', '$64', '$69', '$74'],
        answer: '$69',
        explanation: '2 × $25 ($50) + 3 × $5 ($15) + 4 × $1 ($4) = $69.',
    },
    {
        id: 'call-1',
        type: 'How Much More to Call?',
        prompt: 'You posted the $2 Big Blind (already in front of you). The Hijack raises to $15. How much MORE must you put in to call?',
        heroPosted: [{ denom: 1, count: 2 }],
        stacks: [
            { denom: 5, count: 3 },
        ],
        options: ['$12', '$13', '$15', '$17'],
        answer: '$13',
        explanation: 'Your $2 Big Blind is already part of your bet. To match $15 total, you only add $15 − $2 = $13 more.',
    },
    {
        id: 'half-pot-1',
        type: 'Half-Pot Bet Sizing',
        prompt: 'Count the current pot below. How much is an exact 50% (half-pot) bet?',
        stacks: [
            { denom: 25, count: 2 },
            { denom: 5, count: 4 },
        ],
        options: ['$25', '$30', '$35', '$40'],
        answer: '$35',
        explanation: 'Pot = 2 × $25 ($50) + 4 × $5 ($20) = $70. Half of $70 is $35.',
    },
    {
        id: 'count-2',
        type: 'Count the Stack',
        prompt: 'A player pushes forward this stack with a Black ($100) chip on bottom. What is the bet size?',
        stacks: [
            { denom: 100, count: 1 },
            { denom: 25, count: 3 },
            { denom: 5, count: 2 },
            { denom: 1, count: 3 },
        ],
        options: ['$178', '$183', '$188', '$193'],
        answer: '$188',
        explanation: '1 × $100 ($100) + 3 × $25 ($75) + 2 × $5 ($10) + 3 × $1 ($3) = $188.',
    },
    {
        id: 'call-2',
        type: 'How Much More to Call?',
        prompt: 'You bet $10 on the flop (already on the felt). Your opponent raises to $35. How much MORE do you add to call?',
        heroPosted: [{ denom: 5, count: 2 }],
        stacks: [
            { denom: 25, count: 1 },
            { denom: 5, count: 2 },
        ],
        options: ['$20', '$25', '$30', '$35'],
        answer: '$25',
        explanation: 'Your $10 flop bet already counts toward the $35 total. You only need to put in $35 − $10 = $25 more.',
    },
    {
        id: 'half-pot-2',
        type: 'Half-Pot Bet Sizing',
        prompt: 'Count the pot below, then pick an exact half-pot (50%) continuation bet.',
        stacks: [
            { denom: 100, count: 1 },
            { denom: 25, count: 1 },
            { denom: 5, count: 3 },
        ],
        options: ['$65', '$70', '$75', '$80'],
        answer: '$70',
        explanation: 'Pot = $100 + $25 + (3 × $5 = $15) = $140. Half of $140 is $70.',
    },
    {
        id: 'min-raise-1',
        type: 'Minimum Legal Re-Raise',
        prompt: 'Villain bets $10. Another player raises to $30 (a $20 raise increment). What is the MINIMUM legal total for your re-raise?',
        stacks: [
            { denom: 25, count: 1 },
            { denom: 5, count: 1 },
        ],
        options: ['$40', '$50', '$60', '$45'],
        answer: '$50',
        explanation: 'A legal re-raise must match at least the size of the previous raise increment ($30 − $10 = $20). So $30 + $20 = $50 minimum total.',
    },
    {
        id: 'count-3',
        type: 'Count the Stack',
        prompt: 'Count this river value bet quickly without misreading the colors!',
        stacks: [
            { denom: 100, count: 2 },
            { denom: 25, count: 2 },
            { denom: 5, count: 4 },
            { denom: 1, count: 5 },
        ],
        options: ['$265', '$270', '$275', '$280'],
        answer: '$275',
        explanation: '2 × $100 ($200) + 2 × $25 ($50) + 4 × $5 ($20) + 5 × $1 ($5) = $275.',
    },
];

const DENOM_META = [
    { denom: 1, name: 'White', value: '$1' },
    { denom: 5, name: 'Red', value: '$5' },
    { denom: 25, name: 'Green', value: '$25' },
    { denom: 100, name: 'Black', value: '$100' },
];

const CHIP_TARGET = 5;
const BLITZ_MIN_PERSIST = 5;
const PERSONAL_BEST_STORAGE_KEY = 'sp_academy_table_flow_best_streak';
const POSTFLOP_ORDER_6MAX = ['SB', 'BB', 'UTG', 'HJ', 'CO', 'BTN'];

function shuffleList(items) {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function buildUniqueDollarOptions(correctValue, candidates) {
    const seen = new Set([correctValue]);
    const pool = [correctValue];
    for (const c of candidates) {
        if (c > 0 && !seen.has(c)) {
            seen.add(c);
            pool.push(c);
        }
        if (pool.length === 4) break;
    }
    let step = 5;
    while (pool.length < 4) {
        const fallback = correctValue + step;
        if (!seen.has(fallback)) {
            seen.add(fallback);
            pool.push(fallback);
        }
        step += 5;
    }
    return shuffleList(pool).map((v) => `$${v}`);
}

function generateActionOrderQuestion(roundNum) {
    const category = roundNum % 4;

    if (category === 0) {
        // Preflop / Flop / Turn / River Action Order
        const streets = ['Preflop', 'Flop', 'Turn', 'River'];
        const street = streets[Math.floor(Math.random() * streets.length)];

        if (street === 'Preflop') {
            const askLast = Math.random() < 0.45;
            if (askLast) {
                const answer = 'BB (Big Blind)';
                const options = shuffleList([
                    answer,
                    'BTN (Dealer Button)',
                    'SB (Small Blind)',
                    'UTG (Under The Gun)',
                ]);
                return {
                    id: `tf-blitz-pre-last-${roundNum}`,
                    category: 'Action Order',
                    street: 'Preflop',
                    activeSeats: ['SB', 'BB', 'UTG', 'HJ', 'CO', 'BTN'],
                    prompt: 'Six Players Are Dealt Cards. Everyone Just Limps (Calls The Big Blind) With Zero Raises. Who Acts LAST Preflop?',
                    options,
                    answer,
                    explanation:
                        'Because the Big Blind already posted a live forced bet, preflop action closes on the BB - who can check for free or raise ("the option").',
                };
            }
            const answer = 'UTG (Under The Gun)';
            const options = shuffleList([
                answer,
                'SB (Small Blind)',
                'BB (Big Blind)',
                'BTN (Dealer Button)',
            ]);
            return {
                id: `tf-blitz-pre-first-${roundNum}`,
                category: 'Action Order',
                street: 'Preflop',
                activeSeats: ['SB', 'BB', 'UTG', 'HJ', 'CO', 'BTN'],
                prompt: 'Blinds Are Posted And Hole Cards Are Dealt At A 6-Max Table. Which Seat Makes The FIRST Voluntary Action Preflop?',
                options,
                answer,
                explanation:
                    'Preflop action always starts immediately clockwise (to the left) of the Big Blind - Under The Gun (UTG).',
            };
        }

        const activeSeats = shuffleList(POSTFLOP_ORDER_6MAX).slice(0, 4);
        const sortedSeats = [...activeSeats].sort(
            (a, b) => POSTFLOP_ORDER_6MAX.indexOf(a) - POSTFLOP_ORDER_6MAX.indexOf(b)
        );
        const askFirst = Math.random() < 0.5;
        const answer = askFirst ? sortedSeats[0] : sortedSeats[sortedSeats.length - 1];
        const options = shuffleList(sortedSeats);
        const chain = sortedSeats.join(' -> ');

        return {
            id: `tf-blitz-${street.toLowerCase()}-${roundNum}-${askFirst ? 'first' : 'last'}`,
            category: 'Action Order',
            street,
            activeSeats: sortedSeats,
            prompt: askFirst
                ? `On The ${street}, Four Seats Remain Active: ${sortedSeats.join(', ')}. Which Seat Acts FIRST?`
                : `On The ${street}, Four Seats Remain Active: ${sortedSeats.join(', ')}. Which Seat Acts LAST (In Position)?`,
            options,
            answer,
            explanation: askFirst
                ? `Postflop order runs clockwise from the Dealer Button (${chain}). ${answer} sits earliest clockwise from D and must act first on the ${street}.`
                : `Postflop order runs clockwise from the Dealer Button (${chain}). ${answer} acts last on the ${street}, seeing every opponent act first.`,
        };
    }

    if (category === 1) {
        // Blind-Posting & Forced Bets
        const useSeatRotation = Math.random() < 0.45;
        if (useSeatRotation) {
            const btnSeat = 1 + Math.floor(Math.random() * 6);
            const sbSeat = (btnSeat % 6) + 1;
            const bbSeat = ((btnSeat + 1) % 6) + 1;
            const utgSeat = ((btnSeat + 2) % 6) + 1;
            const coSeat = ((btnSeat + 4) % 6) + 1;
            const answer = `Seat ${sbSeat} (SB) & Seat ${bbSeat} (BB)`;
            const options = shuffleList([
                answer,
                `Seat ${coSeat} (SB) & Seat ${btnSeat} (BB)`,
                `Seat ${bbSeat} (SB) & Seat ${utgSeat} (BB)`,
                `Seat ${btnSeat} (SB) & Seat ${sbSeat} (BB)`,
            ]);
            return {
                id: `tf-blitz-blinds-seat-${roundNum}-${btnSeat}`,
                category: 'Blind Posting',
                street: 'Blinds',
                activeSeats: [`Seat ${btnSeat} [D]`, `Seat ${sbSeat}`, `Seat ${bbSeat}`],
                prompt: `At A 6-Max Table (Seats 1 To 6 Clockwise), Seat ${btnSeat} Holds The Dealer Button (D). Which Seats Post The Small Blind And Big Blind?`,
                options,
                answer,
                explanation: `Blinds always sit immediately clockwise from the Dealer Button: 1 seat left is Small Blind (Seat ${sbSeat}) and 2 seats left is Big Blind (Seat ${bbSeat}).`,
            };
        }

        const stakePairs = [
            [1, 2],
            [2, 5],
            [5, 10],
            [10, 20],
        ];
        const [sb, bb] = stakePairs[Math.floor(Math.random() * stakePairs.length)];
        const inSb = Math.random() < 0.5;
        const posted = inSb ? sb : bb;
        const mult = 3 + Math.floor(Math.random() * 4);
        const openTotal = bb * mult;
        const toCall = openTotal - posted;
        const options = buildUniqueDollarOptions(toCall, [
            openTotal,
            openTotal - (inSb ? bb : sb),
            openTotal + posted,
            toCall + bb,
        ]);
        const seatName = inSb ? 'Small Blind' : 'Big Blind';
        return {
            id: `tf-blitz-blind-call-${roundNum}-${sb}-${bb}`,
            category: 'Blind Posting',
            street: 'Preflop',
            activeSeats: [`$${sb}/$${bb}`, seatName, `Open $${openTotal}`],
            prompt: `Stakes Are $${sb}/$${bb}. You Already Posted The $${posted} ${seatName}. Hijack Opens To $${openTotal}. How Much MORE Do You Add To Call?`,
            options,
            answer: `$${toCall}`,
            explanation: `Your live $${posted} ${seatName} already counts toward the $${openTotal} bet, so you only add $${openTotal} - $${posted} = $${toCall} more to call.`,
        };
    }

    if (category === 2) {
        // Minimum-Raise Math
        const isPreflop3Bet = Math.random() < 0.45;
        if (isPreflop3Bet) {
            const stakePairs = [
                [1, 2],
                [2, 5],
                [5, 10],
            ];
            const [sb, bb] = stakePairs[Math.floor(Math.random() * stakePairs.length)];
            const openMult = 3 + Math.floor(Math.random() * 3);
            const openAmt = bb * openMult;
            const raiseInc = openAmt - bb;
            const min3Bet = openAmt + raiseInc;
            const options = buildUniqueDollarOptions(min3Bet, [
                openAmt * 2,
                openAmt + bb,
                min3Bet + bb,
                min3Bet - bb,
            ]);
            return {
                id: `tf-blitz-min3bet-${roundNum}-${openAmt}`,
                category: 'Minimum Raise',
                street: 'Preflop',
                activeSeats: [`Blinds $${sb}/$${bb}`, `Open $${openAmt}`],
                prompt: `At $${sb}/$${bb} NLH, Cutoff Raises To $${openAmt} (A $${raiseInc} Raise Over The $${bb} Big Blind). What Is The MINIMUM Legal Total For Your 3-Bet?`,
                options,
                answer: `$${min3Bet}`,
                explanation: `A legal re-raise must match at least the prior raise increment ($${openAmt} - $${bb} = $${raiseInc}). Adding $${raiseInc} onto $${openAmt} makes $${min3Bet} the minimum legal 3-bet.`,
            };
        }

        const street = ['Flop', 'Turn', 'River'][Math.floor(Math.random() * 3)];
        const baseBets = [10, 15, 20, 25, 30, 40];
        const increments = [15, 20, 25, 30, 40, 50];
        const initialBet = baseBets[Math.floor(Math.random() * baseBets.length)];
        const raiseInc = increments[Math.floor(Math.random() * increments.length)];
        const raiseTotal = initialBet + raiseInc;
        const minReraise = raiseTotal + raiseInc;
        const options = buildUniqueDollarOptions(minReraise, [
            raiseTotal * 2,
            raiseTotal + initialBet,
            minReraise - 5,
            minReraise + 10,
        ]);

        return {
            id: `tf-blitz-minraise-${roundNum}-${initialBet}-${raiseTotal}`,
            category: 'Minimum Raise',
            street,
            activeSeats: [`Bet $${initialBet}`, `Raise To $${raiseTotal}`],
            prompt: `On The ${street}, Villain Bets $${initialBet} And Another Player Raises To $${raiseTotal}. What Is The MINIMUM Legal Total For Your Re-Raise?`,
            options,
            answer: `$${minReraise}`,
            explanation: `The previous raise increment was $${raiseTotal} - $${initialBet} = $${raiseInc}. Your minimum legal re-raise must add at least $${raiseInc} on top of $${raiseTotal}, totaling $${minReraise}.`,
        };
    }

    // Category 3: Showdown-Order & Side-Pot Rules
    const showdownVariant = Math.floor(Math.random() * 3);
    if (showdownVariant === 0) {
        const pairs = [
            ['HJ', 'BTN'],
            ['SB', 'CO'],
            ['BB', 'BTN'],
            ['UTG', 'CO'],
        ];
        const [aggressor, caller] = pairs[Math.floor(Math.random() * pairs.length)];
        const betSize = [25, 40, 60, 85, 110][Math.floor(Math.random() * 5)];
        const answer = `${aggressor} (Last River Aggressor)`;
        const options = shuffleList([
            answer,
            `${caller} (The Player Who Called)`,
            'Small Blind Seat Always Shows First',
            'Dealer Button Always Shows First',
        ]);
        return {
            id: `tf-blitz-sd-agg-${roundNum}-${aggressor}`,
            category: 'Showdown Order',
            street: 'Showdown',
            activeSeats: [aggressor, caller, `River Bet $${betSize}`],
            prompt: `On The River, ${aggressor} Bets $${betSize} And ${caller} Calls. Who Is Required To Table Their Cards FIRST At Showdown?`,
            options,
            answer,
            explanation: `At showdown, the last player to make an aggressive action (bet or raise) on the River must show first. Because ${aggressor} bet and ${caller} called, ${aggressor} tables first.`,
        };
    }

    if (showdownVariant === 1) {
        const pairs = [
            ['SB', 'BTN'],
            ['BB', 'CO'],
            ['UTG', 'BTN'],
            ['HJ', 'CO'],
        ];
        const [firstSeat, secondSeat] = pairs[Math.floor(Math.random() * pairs.length)];
        const answer = `${firstSeat} (First Clockwise From Button)`;
        const options = shuffleList([
            answer,
            `${secondSeat} (Closer To Button)`,
            'Whoever Bet The Flop Always Shows First',
            'Dealer Deals One Extra Card To Break Order',
        ]);
        return {
            id: `tf-blitz-sd-chk-${roundNum}-${firstSeat}`,
            category: 'Showdown Order',
            street: 'Showdown',
            activeSeats: [firstSeat, secondSeat, 'River Checked'],
            prompt: `On The River, Both ${firstSeat} And ${secondSeat} Check (No River Bet). Who Must Show FIRST At Showdown?`,
            options,
            answer,
            explanation: `When the River checks through with no bet, showdown order follows normal postflop order clockwise from the Dealer Button - so ${firstSeat} shows first.`,
        };
    }

    const shortStacks = [20, 30, 40, 50];
    const deepStacks = [80, 100, 120, 150];
    const s1 = shortStacks[Math.floor(Math.random() * shortStacks.length)];
    const s2 = deepStacks[Math.floor(Math.random() * deepStacks.length)];
    const mainPot = s1 * 3;
    const sidePot = (s2 - s1) * 2;
    const answer = `The $${sidePot} Side Pot (Awarded 1st)`;
    const options = shuffleList([
        answer,
        `The $${mainPot} Main Pot (Awarded 1st)`,
        'Both Pots Are Split Equally Before Turning Cards',
        'Excess Chips Above The Short Stack Are Refunded',
    ]);
    return {
        id: `tf-blitz-sd-side-${roundNum}-${s1}-${s2}`,
        category: 'Showdown Order',
        street: 'Showdown',
        activeSeats: [`All-In $${s1}`, `All-In $${s2}`, `All-In $${s2}`],
        prompt: `Three Players Are All-In For $${s1}, $${s2}, And $${s2}. Which Pot Does The Dealer Award FIRST At Showdown?`,
        options,
        answer,
        explanation: `Dealers always resolve the outermost Side Pot FIRST ($${sidePot} between the two $${s2} stacks), then award the $${mainPot} Main Pot last so all three players stay live for the main pot.`,
    };
}

function VisualChipPile({ stacks }) {
    return (
        <div
            style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'center',
                alignItems: 'flex-end',
                gap: 14,
                padding: '10px 4px',
            }}
        >
            {stacks.map((group) => (
                <div
                    key={group.denom}
                    style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 6,
                    }}
                >
                    <div
                        style={{
                            position: 'relative',
                            width: 40,
                            height: 36 + (group.count - 1) * 7,
                        }}
                    >
                        {Array.from({ length: group.count }).map((_, i) => (
                            <div
                                key={i}
                                style={{
                                    position: 'absolute',
                                    bottom: i * 7,
                                    left: 2,
                                    zIndex: i + 1,
                                }}
                            >
                                <Chip denomination={group.denom} size="medium" animate={false} />
                            </div>
                        ))}
                    </div>
                    <span
                        style={{
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            color: '#CBD5E1',
                            background: '#18233C',
                            border: '1px solid #283654',
                            borderRadius: 6,
                            padding: '2px 7px',
                        }}
                    >
                        {group.count} × ${group.denom}
                    </span>
                </div>
            ))}
        </div>
    );
}

export function TableFlowSimulatorLab({ onComplete, soundEnabled = true }) {
    const haptic = useHaptics();
    const arenaTheme = useClubArenaTableTheme();
    const [prefs] = useAcademyPrefs();
    const [stackUnit, setStackUnit] = useState('usd'); // 'usd' | 'bb'
    const formatStackAmount = useCallback(
        (amountUsd) => {
            if (stackUnit === 'bb') {
                const bbVal = amountUsd / 2;
                return `${Number.isInteger(bbVal) ? bbVal : bbVal.toFixed(1)} BB`;
            }
            return `$${amountUsd}`;
        },
        [stackUnit]
    );
    const toggleStackUnit = useCallback(() => {
        haptic('light');
        setStackUnit((u) => (u === 'usd' ? 'bb' : 'usd'));
    }, [haptic]);
    const [activeTab, setActiveTab] = useState('walkthrough'); // 'walkthrough' | 'chips' | 'blitz'
    const [subMode, setSubMode] = useState('hand'); // 'hand' | 'sidepot'
    const [localSound, setLocalSound] = useState(soundEnabled);
    const completedRef = useRef(false);
    const walkthroughPersistedRef = useRef(false);
    const chipPersistedRef = useRef(false);
    const runStartRef = useRef(Date.now());
    const [labCompleted, setLabCompleted] = useState(false);

    // --- Tab A1: 6-Max Hand Walkthrough state ---
    // Steps: 0=Blinds, 1=Preflop, 2=Flop, 3=Turn, 4=River, 5=Showdown
    const [streetStep, setStreetStep] = useState(0);
    const [pot, setPot] = useState(3); // $1 SB + $2 BB
    const [heroStack, setHeroStack] = useState(200);
    const [villainStack, setVillainStack] = useState(200);
    const [walkthroughNote, setWalkthroughNote] = useState(
        'SB posts $1 and BB posts $2 automatically before cards are dealt. These forced blinds create an initial $3 pot to fight over.'
    );
    const [disabledTip, setDisabledTip] = useState('');
    const [actionLog, setActionLog] = useState(['Blinds posted: SB $1, BB $2 ($3 pot)']);

    // --- Tab A2: Side-Pot Visualizer state ---
    const [sidePotIdx, setSidePotIdx] = useState(0);
    const [sidePotStage, setSidePotStage] = useState(0); // 0=All-In, 1=Main Pot, 2=Side Pot, 3=Payout Order

    // --- Tab B: Chip Counter state ---
    const [chipIdx, setChipIdx] = useState(0);
    const [chipChoice, setChipChoice] = useState(null);
    const [chipScore, setChipScore] = useState(0);
    const [chipAnswered, setChipAnswered] = useState(0);
    const [chipStreak, setChipStreak] = useState(0);
    const [chipBestStreak, setChipBestStreak] = useState(0);

    // --- Tab C: Endless Action-Order Blitz state ---
    const [blitzRound, setBlitzRound] = useState(1);
    const [blitzQ, setBlitzQ] = useState(() => generateActionOrderQuestion(0));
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
                labId: 'table-flow',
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
                persistLabRun('endless_action_order_blitz', curScore, curAnswered, curBest);
            }
        },
        [persistLabRun]
    );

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

    const markComplete = useCallback(
        (meta) => {
            if (!completedRef.current) {
                completedRef.current = true;
                setLabCompleted(true);
                playSfx('mastery');
                onComplete?.(meta);
            }
        },
        [onComplete, playSfx]
    );

    const handleTabChange = (nextTab) => {
        if (nextTab === activeTab) return;
        haptic('light');
        if (activeTab === 'blitz') {
            flushPendingBlitzRun(blitzScore, blitzAnswered, blitzBestStreak);
        }
        setActiveTab(nextTab);
        runStartRef.current = Date.now();
    };

    const resetWalkthrough = () => {
        haptic('light');
        setStreetStep(0);
        setPot(3);
        setHeroStack(200);
        setVillainStack(200);
        setDisabledTip('');
        setWalkthroughNote(
            'SB posts $1 and BB posts $2 automatically before cards are dealt. These forced blinds create an initial $3 pot to fight over.'
        );
        setActionLog(['Blinds posted: SB $1, BB $2 ($3 pot)']);
    };

    const handleWalkthroughAction = (action) => {
        setDisabledTip('');

        if (streetStep === 0 && action === 'deal') {
            haptic('light');
            playSfx('deal');
            setStreetStep(1);
            setPot(9); // $3 blinds + $6 HJ open
            setVillainStack(194);
            setWalkthroughNote(
                'Preflop action starts clockwise to the left of BB (UTG). UTG folds, Hijack raises to $6, Cutoff folds. Action is on YOU (Button) facing a $6 bet!'
            );
            setActionLog((log) => [...log, 'Preflop: UTG folds · HJ raises to $6 · CO folds']);
            return;
        }

        if (streetStep === 1) {
            if (action === 'check_blocked') {
                haptic('medium');
                playSfx('incorrect');
                setDisabledTip(
                    'Why is CHECK disabled? You can ONLY check when the bet to you is $0. Because HJ bet $6, your only legal options are Fold, Call $6, or Raise.'
                );
                return;
            }
            if (action === 'fold') {
                haptic('medium');
                setDisabledTip(
                    'Folding Ace-King on the Button gives up a premium hand! Try Call $6 or Raise to $18 to experience the Flop.'
                );
                return;
            }
            haptic('success');
            playSfx('chipClick');
            if (action === 'call') {
                setHeroStack((s) => s - 6);
                setPot((p) => p + 6);
                setActionLog((log) => [
                    ...log,
                    'Hero (BTN) calls $6 · SB & BB fold -> Flop ($15 pot)',
                ]);
            } else {
                // Raise to $18, HJ calls $12 more
                setHeroStack((s) => s - 18);
                setVillainStack((s) => s - 12);
                setPot((p) => p + 30);
                setActionLog((log) => [
                    ...log,
                    'Hero (BTN) 3-bets to $18 · SB & BB fold · HJ calls -> Flop ($39 pot)',
                ]);
            }
            setStreetStep(2);
            setWalkthroughNote(
                'Flop dealt: K♠ 8♥ 3♦ - you hit Top Pair, Top Kicker! Postflop, the earliest remaining seat clockwise from the Button acts first: HJ checks to you. Notice CHECK is now unlocked!'
            );
            return;
        }

        if (streetStep === 2) {
            if (action === 'fold_tip') {
                haptic('medium');
                setDisabledTip(
                    'Never fold when you can Check for free! Checking costs $0 and guarantees you see the next card.'
                );
                return;
            }
            haptic('success');
            playSfx('chipClick');
            if (action === 'bet') {
                setHeroStack((s) => s - 12);
                setVillainStack((s) => s - 12);
                setPot((p) => p + 24);
                setActionLog((log) => [...log, 'Flop: HJ checks · Hero bets $12 · HJ calls']);
            } else {
                setActionLog((log) => [...log, 'Flop: HJ checks · Hero checks back']);
            }
            setStreetStep(3);
            // Turn: HJ leads $20!
            setVillainStack((s) => s - 20);
            setPot((p) => p + 20);
            setWalkthroughNote(
                'Turn dealt: 4♣. Surprise - HJ leads out and bets $20! Because there is an active bet in front of you again, CHECK disappears immediately.'
            );
            setActionLog((log) => [...log, 'Turn (4♣): HJ bets $20']);
            return;
        }

        if (streetStep === 3) {
            if (action === 'check_blocked') {
                haptic('medium');
                playSfx('incorrect');
                setDisabledTip(
                    'CHECK disappeared again because HJ bet $20 on the Turn! Facing any bet, you must Fold, Call, or Raise.'
                );
                return;
            }
            if (action === 'fold') {
                haptic('medium');
                setDisabledTip(
                    'You hold Top Pair Top Kicker (A♠ K♦) on a dry board - don\'t fold now! Call $20 or Raise to $45 to reach the River.'
                );
                return;
            }
            haptic('success');
            playSfx('chipClick');
            if (action === 'call') {
                setHeroStack((s) => s - 20);
                setPot((p) => p + 20);
                setActionLog((log) => [...log, 'Hero calls $20 -> River']);
            } else {
                setHeroStack((s) => s - 45);
                setVillainStack((s) => s - 25);
                setPot((p) => p + 70);
                setActionLog((log) => [...log, 'Hero raises to $45 · HJ calls -> River']);
            }
            setStreetStep(4);
            setWalkthroughNote(
                'River dealt: 2♠ (final card!). HJ checks to you. Since you act last (In Position), you control whether to Check back for a free showdown or Bet for value!'
            );
            setActionLog((log) => [...log, 'River (2♠): HJ checks']);
            return;
        }

        if (streetStep === 4) {
            haptic('success');
            playSfx('correct');
            let finalPot = pot;
            if (action === 'bet') {
                setHeroStack((s) => s - 30);
                setVillainStack((s) => s - 30);
                finalPot = pot + 60;
                setPot(finalPot);
                setActionLog((log) => [
                    ...log,
                    'Hero value-bets $30 · HJ calls with K♣ Q♣ -> Showdown!',
                ]);
            } else {
                setActionLog((log) => [...log, 'Hero checks back -> Showdown!']);
            }
            setHeroStack((s) => s + finalPot);
            setStreetStep(5);
            setWalkthroughNote(
                'Showdown! Both players paired the King, but your Ace kicker (A♠ K♦) dominates HJ\'s Queen kicker (K♣ Q♣). You win the entire pot!'
            );
            markComplete({ mode: 'walkthrough', finalPot });
            if (!walkthroughPersistedRef.current) {
                walkthroughPersistedRef.current = true;
                persistLabRun('walkthrough', 5, 5, 5);
            }
        }
    };

    const currentSidePot = SIDEPOT_SCENARIOS[sidePotIdx];
    const currentChipDrill = CHIP_DRILLS[chipIdx % CHIP_DRILLS.length];

    const handleChipAnswer = (opt) => {
        if (chipChoice !== null) return;
        const ok = opt === currentChipDrill.answer;
        setChipChoice(opt);
        const nextAnswered = chipAnswered + 1;
        const nextScore = ok ? chipScore + 1 : chipScore;
        setChipAnswered(nextAnswered);
        setChipScore(nextScore);

        let nextBest = chipBestStreak;
        if (ok) {
            const nextStreak = chipStreak + 1;
            setChipStreak(nextStreak);
            nextBest = Math.max(chipBestStreak, nextStreak);
            setChipBestStreak(nextBest);
            haptic('success');
            playSfx('correct');
        } else {
            setChipStreak(0);
            haptic('medium');
            playSfx('incorrect');
        }

        if (nextAnswered >= CHIP_TARGET) {
            markComplete({ mode: 'chips', score: nextScore, total: nextAnswered });
            if (!chipPersistedRef.current) {
                chipPersistedRef.current = true;
                persistLabRun('chip_counter', nextScore, nextAnswered, nextBest);
            }
        }
    };

    const handleNextChipDrill = () => {
        haptic('light');
        playSfx('chipClick');
        setChipChoice(null);
        setChipIdx((i) => (i + 1) % CHIP_DRILLS.length);
    };

    const handleBlitzAnswer = (opt) => {
        if (blitzChoice !== null) return;
        setBlitzChoice(opt);
        const ok = opt === blitzQ.answer;
        const nextAnswered = blitzAnswered + 1;
        const nextScore = ok ? blitzScore + 1 : blitzScore;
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
            persistLabRun('endless_action_order_blitz', nextScore, nextAnswered, nextBest);
        }

        if (nextAnswered >= BLITZ_MIN_PERSIST) {
            markComplete({ mode: 'endless_action_order_blitz', score: nextScore, total: nextAnswered });
        }
    };

    const handleNextBlitz = () => {
        haptic('light');
        playSfx('questionLoad');
        const nextRound = blitzRound + 1;
        setBlitzRound(nextRound);
        setBlitzChoice(null);
        setBlitzQ(generateActionOrderQuestion(nextRound));
    };

    const handleResetBlitz = () => {
        haptic('light');
        flushPendingBlitzRun(blitzScore, blitzAnswered, blitzBestStreak);
        setBlitzRound(1);
        setBlitzChoice(null);
        setBlitzScore(0);
        setBlitzAnswered(0);
        setBlitzStreak(0);
        setBlitzBestStreak(0);
        lastPersistedBlitzRef.current = 0;
        runStartRef.current = Date.now();
        setBlitzQ(generateActionOrderQuestion(0));
    };

    const blitzAccuracy = blitzAnswered > 0 ? Math.round((blitzScore / blitzAnswered) * 100) : 0;

    const keyHandlerRef = useRef(null);
    keyHandlerRef.current = (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (
            e.target &&
            (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable)
        ) {
            return;
        }
        const idxMap = { '1': 0, '2': 1, '3': 2, '4': 3 };

        if (activeTab === 'blitz') {
            if (blitzChoice === null) {
                if (e.key in idxMap && blitzQ.options[idxMap[e.key]] !== undefined) {
                    e.preventDefault();
                    handleBlitzAnswer(blitzQ.options[idxMap[e.key]]);
                }
            } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
                e.preventDefault();
                handleNextBlitz();
            }
            return;
        }

        if (activeTab === 'chips') {
            if (chipChoice === null) {
                if (e.key in idxMap && currentChipDrill.options[idxMap[e.key]] !== undefined) {
                    e.preventDefault();
                    handleChipAnswer(currentChipDrill.options[idxMap[e.key]]);
                }
            } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
                e.preventDefault();
                handleNextChipDrill();
            }
            return;
        }

        if (activeTab === 'walkthrough' && (e.key === 'Enter' || e.key === 'ArrowRight')) {
            e.preventDefault();
            if (subMode === 'hand') {
                if (streetStep === 0) handleWalkthroughAction('deal');
                else if (streetStep === 1) handleWalkthroughAction('call');
                else if (streetStep === 2) handleWalkthroughAction('bet');
                else if (streetStep === 3) handleWalkthroughAction('call');
                else if (streetStep === 4) handleWalkthroughAction('bet');
                else resetWalkthrough();
            } else if (sidePotStage < 3) {
                haptic('light');
                playSfx('chipClick');
                setSidePotStage((s) => s + 1);
            } else {
                haptic('light');
                setSidePotIdx((i) => (i + 1) % SIDEPOT_SCENARIOS.length);
                setSidePotStage(0);
            }
        }
    };

    useEffect(() => {
        const onKeyDown = (e) => keyHandlerRef.current?.(e);
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    const visibleBoard =
        streetStep < 2
            ? []
            : streetStep === 2
            ? ['Ks', '8h', '3d']
            : streetStep === 3
            ? ['Ks', '8h', '3d', '4c']
            : ['Ks', '8h', '3d', '4c', '2s'];

    const streetNames = ['Blinds', 'Preflop', 'Flop', 'Turn', 'River', 'Showdown'];

    return (
        <section className="tf-lab" aria-label="Table Flow and Chip Stack Lab">
            <style dangerouslySetInnerHTML={{ __html: `
                .tf-lab {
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
                .tf-lab *, .tf-lab *::before, .tf-lab *::after {
                    box-sizing: border-box;
                }
                .tf-lab button:focus-visible {
                    outline: 3px solid var(--sp-accent-cyan, #00D4FF);
                    outline-offset: 2px;
                }
                .tf-header {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                    gap: 12px;
                    margin-bottom: 14px;
                }
                .tf-title-row {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                }
                .tf-icon-box {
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
                .tf-title {
                    margin: 0;
                    font-size: 1.05rem;
                    font-weight: 700;
                }
                .tf-subtitle {
                    margin: 2px 0 0;
                    font-size: 0.8rem;
                    color: var(--sp-text-tertiary, #94A3B8);
                }
                .tf-tabs {
                    display: grid;
                    grid-template-columns: repeat(3, minmax(0, 1fr));
                    gap: 8px;
                    margin-bottom: 14px;
                }
                @media (max-width: 600px) {
                    .tf-tabs {
                        grid-template-columns: 1fr;
                    }
                }
                .tf-tab-btn {
                    min-height: 46px;
                    padding: 10px 12px;
                    border-radius: 8px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: var(--sp-text-secondary, #CBD5E1);
                    font-size: 0.85rem;
                    font-weight: 700;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    gap: 7px;
                    transition: all 0.15s ease;
                }
                .tf-tab-btn[aria-selected="true"] {
                    background: rgba(0, 212, 255, 0.16);
                    border-color: #00D4FF;
                    color: #00D4FF;
                }
                .tf-sub-pills {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 8px;
                    margin-bottom: 14px;
                }
                .tf-pill {
                    min-height: 44px;
                    padding: 8px 14px;
                    border-radius: 8px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: var(--sp-text-secondary, #CBD5E1);
                    font-size: 0.82rem;
                    font-weight: 600;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                }
                .tf-pill[aria-pressed="true"] {
                    background: rgba(74, 222, 128, 0.14);
                    border-color: #4ADE80;
                    color: #4ADE80;
                }
                .tf-complete-banner {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    padding: 10px 14px;
                    margin-bottom: 14px;
                    border-radius: 8px;
                    background: rgba(74, 222, 128, 0.12);
                    border: 1px solid rgba(74, 222, 128, 0.4);
                    color: #4ADE80;
                    font-size: 0.84rem;
                    font-weight: 600;
                }
                .tf-streets {
                    display: grid;
                    grid-template-columns: repeat(6, 1fr);
                    gap: 6px;
                    margin-bottom: 14px;
                }
                @media (max-width: 600px) {
                    .tf-streets {
                        grid-template-columns: repeat(3, 1fr);
                    }
                }
                .tf-street-step {
                    padding: 6px 8px;
                    border-radius: 6px;
                    text-align: center;
                    font-size: 0.75rem;
                    font-weight: 700;
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                    color: var(--sp-text-tertiary, #94A3B8);
                }
                .tf-street-step.active {
                    background: rgba(0, 212, 255, 0.16);
                    border-color: #00D4FF;
                    color: #00D4FF;
                }
                .tf-street-step.done {
                    background: rgba(74, 222, 128, 0.12);
                    border-color: rgba(74, 222, 128, 0.4);
                    color: #4ADE80;
                }
                .tf-felt {
                    background: radial-gradient(ellipse at center, #132C2E 0%, #0D1A29 72%, #06101F 100%);
                    border: 1px solid rgba(0, 212, 255, 0.25);
                    border-radius: 8px;
                    padding: 16px 12px;
                    margin-bottom: 14px;
                }
                .tf-table-bar {
                    display: flex;
                    flex-wrap: wrap;
                    justify-content: space-between;
                    align-items: center;
                    gap: 8px;
                    margin-bottom: 14px;
                }
                .tf-pot-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    padding: 6px 12px;
                    border-radius: 6px;
                    background: rgba(56, 189, 248, 0.15);
                    border: 1px solid rgba(56, 189, 248, 0.45);
                    color: #38BDF8;
                    font-size: 0.85rem;
                    font-weight: 800;
                }
                .tf-seat-strip {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 6px;
                    justify-content: center;
                    margin-bottom: 14px;
                }
                .tf-mini-seat {
                    padding: 5px 10px;
                    border-radius: 6px;
                    font-size: 0.75rem;
                    font-weight: 700;
                    background: rgba(17, 26, 46, 0.85);
                    border: 1px solid var(--sp-border, #283654);
                    color: var(--sp-text-tertiary, #94A3B8);
                }
                .tf-mini-seat.hero {
                    border-color: #00D4FF;
                    color: #00D4FF;
                    background: rgba(0, 212, 255, 0.12);
                }
                .tf-mini-seat.villain {
                    border-color: #60A5FA;
                    color: #60A5FA;
                    background: rgba(59, 130, 246, 0.12);
                }
                .tf-board-row {
                    display: flex;
                    flex-wrap: wrap;
                    justify-content: center;
                    gap: 6px;
                    min-height: 76px;
                    align-items: center;
                    margin-bottom: 14px;
                }
                .tf-card-slot {
                    width: 48px;
                    height: 67px;
                    border-radius: 6px;
                    border: 1px dashed rgba(148, 163, 184, 0.35);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 0.75rem;
                    color: #94A3B8;
                }
                .tf-hands-split {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 10px;
                }
                @media (max-width: 600px) {
                    .tf-hands-split {
                        grid-template-columns: 1fr;
                    }
                }
                .tf-hand-panel {
                    background: rgba(17, 26, 46, 0.86);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 8px;
                    padding: 10px;
                    text-align: center;
                }
                .tf-hand-panel.winner {
                    border-color: #4ADE80;
                    box-shadow: 0 0 16px rgba(74, 222, 128, 0.2);
                }
                .tf-note-box {
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 8px;
                    padding: 12px 14px;
                    margin-bottom: 12px;
                    font-size: 0.86rem;
                    line-height: 1.5;
                    color: var(--sp-text-secondary, #CBD5E1);
                }
                .tf-warn-box {
                    display: flex;
                    align-items: flex-start;
                    gap: 8px;
                    background: rgba(59, 130, 246, 0.12);
                    border: 1px solid rgba(59, 130, 246, 0.45);
                    border-radius: 8px;
                    padding: 10px 12px;
                    margin-bottom: 12px;
                    font-size: 0.82rem;
                    color: #BAE6FD;
                    line-height: 1.45;
                }
                .tf-action-bar {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 10px;
                    margin-bottom: 12px;
                }
                .tf-act-btn {
                    flex: 1 1 115px;
                    min-height: 48px;
                    padding: 10px 14px;
                    border-radius: 8px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: var(--sp-text-primary, #F8FAFC);
                    font-size: 0.88rem;
                    font-weight: 700;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    gap: 6px;
                    transition: all 0.15s ease;
                }
                .tf-act-btn.primary {
                    background: linear-gradient(135deg, #00D4FF 0%, #3B82F6 100%);
                    border-color: #00D4FF;
                    color: #040D18;
                }
                .tf-act-btn.green {
                    background: rgba(74, 222, 128, 0.16);
                    border-color: #4ADE80;
                    color: #4ADE80;
                }
                .tf-act-btn.cyan {
                    background: rgba(56, 189, 248, 0.16);
                    border-color: #38BDF8;
                    color: #38BDF8;
                }
                .tf-act-btn.blocked {
                    background: rgba(148, 163, 184, 0.14);
                    border: 1px dashed #94A3B8;
                    color: #94A3B8;
                }
                .tf-act-btn.red {
                    background: rgba(248, 113, 113, 0.12);
                    border-color: rgba(248, 113, 113, 0.4);
                    color: #FCA5A5;
                }
                .tf-log {
                    background: rgba(11, 18, 32, 0.7);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 8px;
                    padding: 10px 12px;
                    font-size: 0.76rem;
                    color: var(--sp-text-tertiary, #94A3B8);
                }
                .tf-sidepot-grid {
                    display: grid;
                    grid-template-columns: repeat(3, 1fr);
                    gap: 10px;
                    margin-bottom: 14px;
                }
                @media (max-width: 600px) {
                    .tf-sidepot-grid {
                        grid-template-columns: 1fr;
                    }
                }
                .tf-pot-buckets {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 10px;
                    margin-bottom: 14px;
                }
                @media (max-width: 600px) {
                    .tf-pot-buckets {
                        grid-template-columns: 1fr;
                    }
                }
                .tf-bucket {
                    padding: 14px;
                    border-radius: 8px;
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                }
                .tf-bucket.main-active {
                    border-color: #4ADE80;
                    background: rgba(74, 222, 128, 0.08);
                }
                .tf-bucket.side-active {
                    border-color: #38BDF8;
                    background: rgba(56, 189, 248, 0.08);
                }
                .tf-legend {
                    display: grid;
                    grid-template-columns: repeat(4, 1fr);
                    gap: 8px;
                    margin-bottom: 14px;
                }
                @media (max-width: 600px) {
                    .tf-legend {
                        grid-template-columns: repeat(2, 1fr);
                    }
                }
                .tf-legend-item {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    padding: 8px 10px;
                    border-radius: 8px;
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                }
                .tf-options-grid {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 10px;
                    margin-top: 12px;
                }
                @media (max-width: 600px) {
                    .tf-options-grid {
                        grid-template-columns: 1fr;
                    }
                }
                .tf-opt-btn {
                    min-height: 48px;
                    padding: 12px;
                    border-radius: 8px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: var(--sp-text-primary, #F8FAFC);
                    font-size: 0.92rem;
                    font-weight: 800;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    gap: 8px;
                    text-align: center;
                }
                .tf-opt-btn:hover:not(:disabled) {
                    border-color: #00D4FF;
                    background: var(--sp-surface-2, #18233C);
                }
                .tf-opt-btn.correct {
                    border-color: #4ADE80;
                    background: rgba(74, 222, 128, 0.16);
                    color: #4ADE80;
                }
                .tf-opt-btn.wrong {
                    border-color: #F87171;
                    background: rgba(248, 113, 113, 0.16);
                    color: #FCA5A5;
                }
                .tf-stat-pill {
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
                .tf-icon-btn {
                    min-width: 44px;
                    min-height: 44px;
                    border-radius: 8px;
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                    color: var(--sp-text-secondary, #CBD5E1);
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                }
            ` }} />

            <div className="tf-header">
                <div className="tf-title-row">
                    <div className="tf-icon-box" aria-hidden="true">
                        <Play size={20} />
                    </div>
                    <div>
                        <h3 className="tf-title">Table Flow, Side-Pots &amp; Chip Counter</h3>
                        <p className="tf-subtitle">
                            Master Betting Streets, Legal Actions, Side Pots, And Real Casino Chip Math.
                        </p>
                    </div>
                </div>

                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    {activeTab === 'blitz' && (
                        <>
                            <span className="tf-stat-pill">
                                <Trophy size={14} color="#38BDF8" />
                                {blitzScore}/{blitzAnswered} ({blitzAccuracy}%)
                            </span>
                            <span className="tf-stat-pill">
                                <Flame size={14} color="#60A5FA" />
                                {blitzStreak}
                            </span>
                            <span className="tf-stat-pill">
                                <Award size={14} color="#4ADE80" />
                                Best {personalBestStreak}
                            </span>
                        </>
                    )}
                    <button
                        type="button"
                        className="tf-icon-btn"
                        onClick={() => setLocalSound((s) => !s)}
                        aria-label={localSound ? 'Mute sound effects' : 'Enable sound effects'}
                    >
                        {localSound ? <Volume2 size={18} /> : <VolumeX size={18} />}
                    </button>
                </div>
            </div>

            {labCompleted && (
                <div className="tf-complete-banner" role="status">
                    <Award size={18} />
                    Lab Complete! Explore All Three Modes And The All-In Side-Pot Visualizer Anytime.
                </div>
            )}

            <div className="tf-tabs" role="tablist" aria-label="Lab modes">
                <button
                    type="button"
                    role="tab"
                    className="tf-tab-btn"
                    aria-selected={activeTab === 'walkthrough'}
                    onClick={() => handleTabChange('walkthrough')}
                >
                    <Layers size={16} />
                    6-Max Flow &amp; Side Pots
                </button>
                <button
                    type="button"
                    role="tab"
                    className="tf-tab-btn"
                    aria-selected={activeTab === 'chips'}
                    onClick={() => handleTabChange('chips')}
                >
                    <Coins size={16} />
                    Chip-Stack Counter ({Math.min(chipAnswered, CHIP_TARGET)}/{CHIP_TARGET})
                </button>
                <button
                    type="button"
                    role="tab"
                    className="tf-tab-btn"
                    aria-selected={activeTab === 'blitz'}
                    onClick={() => handleTabChange('blitz')}
                >
                    <Zap size={16} />
                    Endless Action-Order Blitz
                </button>
            </div>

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
                    {activeTab === 'walkthrough'
                        ? 'Keys: Enter / Right Arrow Step Walkthrough'
                        : 'Keys: 1-4 Pick Option · Enter / Right Arrow Next'}
                </span>
            </div>

            {activeTab === 'walkthrough' && (
                <div>
                    <div className="tf-sub-pills" role="group" aria-label="Walkthrough section">
                        <button
                            type="button"
                            className="tf-pill"
                            aria-pressed={subMode === 'hand'}
                            onClick={() => {
                                haptic('light');
                                setSubMode('hand');
                            }}
                        >
                            <Play size={14} />
                            6-Max Hand Walkthrough
                        </button>
                        <button
                            type="button"
                            className="tf-pill"
                            aria-pressed={subMode === 'sidepot'}
                            onClick={() => {
                                haptic('light');
                                setSubMode('sidepot');
                            }}
                        >
                            <Sparkles size={14} />
                            All-In Side-Pot Visualizer
                        </button>
                    </div>

                    {subMode === 'hand' ? (
                        <div>
                            <div className="tf-streets" aria-label="Hand street progress">
                                {streetNames.map((name, i) => (
                                    <div
                                        key={name}
                                        className={`tf-street-step ${
                                            i === streetStep ? 'active' : i < streetStep ? 'done' : ''
                                        }`}
                                    >
                                        {name}
                                    </div>
                                ))}
                            </div>

                            <div
                                style={{
                                    borderRadius: 8,
                                    padding: 12,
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
                            <div
                                className="tf-felt"
                                style={{
                                    marginBottom: 0,
                                    position: 'relative',
                                    borderRadius: 8,
                                    border: '3px solid #283654',
                                    background:
                                        arenaTheme?.feltLayers ||
                                        'radial-gradient(ellipse at center, #132C2E 0%, #0D1A29 72%, #06101F 100%)',
                                }}
                            >
                                <div className="tf-table-bar">
                                    <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#E2E8F0' }}>
                                        6-Max · $1/$2 NLH
                                    </span>
                                    <button
                                        type="button"
                                        className="tf-pot-pill"
                                        onClick={toggleStackUnit}
                                        aria-label="Toggle pot and stack display between dollars and Big Blinds"
                                        title="Tap to toggle $ / BB"
                                        style={{ cursor: 'pointer' }}
                                    >
                                        <Coins size={15} />
                                        Pot: {formatStackAmount(pot)} ({stackUnit === 'bb' ? 'BB' : '$'})
                                    </button>
                                    <button
                                        type="button"
                                        className="tf-icon-btn"
                                        onClick={resetWalkthrough}
                                        aria-label="Restart hand walkthrough"
                                        title="Restart Hand"
                                    >
                                        <RotateCcw size={16} />
                                    </button>
                                </div>

                                <div className="tf-seat-strip">
                                    <button
                                        type="button"
                                        className="tf-mini-seat"
                                        onClick={toggleStackUnit}
                                        aria-label="Toggle stack unit between dollars and Big Blinds"
                                        style={{ cursor: 'pointer' }}
                                    >
                                        SB ({formatStackAmount(1)})
                                    </button>
                                    <button
                                        type="button"
                                        className="tf-mini-seat"
                                        onClick={toggleStackUnit}
                                        aria-label="Toggle stack unit between dollars and Big Blinds"
                                        style={{ cursor: 'pointer' }}
                                    >
                                        BB ({formatStackAmount(2)})
                                    </button>
                                    <span className="tf-mini-seat">UTG</span>
                                    <button
                                        type="button"
                                        className="tf-mini-seat villain"
                                        onClick={toggleStackUnit}
                                        aria-label="Toggle Villain stack between dollars and Big Blinds"
                                        style={{ cursor: 'pointer' }}
                                    >
                                        HJ ({formatStackAmount(villainStack)})
                                    </button>
                                    <span className="tf-mini-seat">CO</span>
                                    <button
                                        type="button"
                                        className="tf-mini-seat hero"
                                        onClick={toggleStackUnit}
                                        aria-label="Toggle Hero stack between dollars and Big Blinds"
                                        style={{
                                            cursor: 'pointer',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: 6,
                                        }}
                                    >
                                        <span>YOU · BTN</span>
                                        <span
                                            aria-label="Dealer Button"
                                            style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                width: 20,
                                                height: 20,
                                                borderRadius: 6,
                                                fontSize: 12,
                                                fontWeight: 900,
                                                background: arenaTheme?.dealerButton?.bg || '#38BDF8',
                                                color: arenaTheme?.dealerButton?.color || '#0B1220',
                                            }}
                                        >
                                            D
                                        </span>
                                        <span>({formatStackAmount(heroStack)})</span>
                                    </button>
                                </div>

                                <div className="tf-board-row" aria-label="Community cards">
                                    {[0, 1, 2, 3, 4].map((slot) => {
                                        const code = visibleBoard[slot];
                                        if (!code) {
                                            return (
                                                <div key={slot} className="tf-card-slot">
                                                    {slot < 3 ? 'Flop' : slot === 3 ? 'Turn' : 'River'}
                                                </div>
                                            );
                                        }
                                        const isWinCard =
                                            streetStep === 5 && ['Ks', '8h', '4c'].includes(code);
                                        return (
                                            <Card
                                                key={code}
                                                rank={code[0]}
                                                suit={code[1]}
                                                size="small"
                                                animate="none"
                                                fourColorDeck={prefs.fourColorDeck}
                                                cardBackUrl={arenaTheme?.cardBackUrl}
                                                highlighted={isWinCard}
                                            />
                                        );
                                    })}
                                </div>

                                <div className="tf-hands-split">
                                    <div className={`tf-hand-panel ${streetStep === 5 ? 'winner' : ''}`}>
                                        <div
                                            style={{
                                                fontSize: '0.78rem',
                                                fontWeight: 700,
                                                color: '#00D4FF',
                                                marginBottom: 8,
                                            }}
                                        >
                                            YOU (Button · In Position · {formatStackAmount(heroStack)})
                                        </div>
                                        <div style={{ display: 'flex', justifyContent: 'center', gap: 6 }}>
                                            {streetStep === 0 ? (
                                                <>
                                                    <Card
                                                        faceDown
                                                        size="small"
                                                        animate="none"
                                                        fourColorDeck={prefs.fourColorDeck}
                                                        cardBackUrl={arenaTheme?.cardBackUrl}
                                                    />
                                                    <Card
                                                        faceDown
                                                        size="small"
                                                        animate="none"
                                                        fourColorDeck={prefs.fourColorDeck}
                                                        cardBackUrl={arenaTheme?.cardBackUrl}
                                                    />
                                                </>
                                            ) : (
                                                <>
                                                    <Card
                                                        rank="A"
                                                        suit="s"
                                                        size="small"
                                                        animate="none"
                                                        fourColorDeck={prefs.fourColorDeck}
                                                        cardBackUrl={arenaTheme?.cardBackUrl}
                                                        highlighted={streetStep === 5}
                                                    />
                                                    <Card
                                                        rank="K"
                                                        suit="d"
                                                        size="small"
                                                        animate="none"
                                                        fourColorDeck={prefs.fourColorDeck}
                                                        cardBackUrl={arenaTheme?.cardBackUrl}
                                                        highlighted={streetStep === 5}
                                                    />
                                                </>
                                            )}
                                        </div>
                                    </div>

                                    <div className="tf-hand-panel">
                                        <div
                                            style={{
                                                fontSize: '0.78rem',
                                                fontWeight: 700,
                                                color: '#60A5FA',
                                                marginBottom: 8,
                                            }}
                                        >
                                            VILLAIN (Hijack · Out Of Position · {formatStackAmount(villainStack)})
                                        </div>
                                        <div style={{ display: 'flex', justifyContent: 'center', gap: 6 }}>
                                            {streetStep === 5 ? (
                                                <>
                                                    <Card
                                                        rank="K"
                                                        suit="c"
                                                        size="small"
                                                        animate="none"
                                                        fourColorDeck={prefs.fourColorDeck}
                                                        cardBackUrl={arenaTheme?.cardBackUrl}
                                                        dimmed
                                                    />
                                                    <Card
                                                        rank="Q"
                                                        suit="c"
                                                        size="small"
                                                        animate="none"
                                                        fourColorDeck={prefs.fourColorDeck}
                                                        cardBackUrl={arenaTheme?.cardBackUrl}
                                                        dimmed
                                                    />
                                                </>
                                            ) : (
                                                <>
                                                    <Card
                                                        faceDown
                                                        size="small"
                                                        animate="none"
                                                        fourColorDeck={prefs.fourColorDeck}
                                                        cardBackUrl={arenaTheme?.cardBackUrl}
                                                    />
                                                    <Card
                                                        faceDown
                                                        size="small"
                                                        animate="none"
                                                        fourColorDeck={prefs.fourColorDeck}
                                                        cardBackUrl={arenaTheme?.cardBackUrl}
                                                    />
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                            </div>

                            <div className="tf-note-box">
                                <Info
                                    size={15}
                                    color="#00D4FF"
                                    style={{ verticalAlign: '-2px', marginRight: 6 }}
                                />
                                {walkthroughNote}
                            </div>

                            {disabledTip && (
                                <div className="tf-warn-box" role="alert">
                                    <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                                    <span>{disabledTip}</span>
                                </div>
                            )}

                            <div className="tf-action-bar">
                                {streetStep === 0 && (
                                    <button
                                        type="button"
                                        className="tf-act-btn primary"
                                        onClick={() => handleWalkthroughAction('deal')}
                                    >
                                        Deal Hole Cards
                                        <ChevronRight size={17} />
                                    </button>
                                )}

                                {streetStep === 1 && (
                                    <>
                                        <button
                                            type="button"
                                            className="tf-act-btn red"
                                            onClick={() => handleWalkthroughAction('fold')}
                                        >
                                            Fold
                                        </button>
                                        <button
                                            type="button"
                                            className="tf-act-btn blocked"
                                            onClick={() => handleWalkthroughAction('check_blocked')}
                                        >
                                            <Lock size={14} />
                                            Check (Facing $6)
                                        </button>
                                        <button
                                            type="button"
                                            className="tf-act-btn green"
                                            onClick={() => handleWalkthroughAction('call')}
                                        >
                                            Call $6
                                        </button>
                                        <button
                                            type="button"
                                            className="tf-act-btn cyan"
                                            onClick={() => handleWalkthroughAction('raise')}
                                        >
                                            Raise To $18
                                        </button>
                                    </>
                                )}

                                {streetStep === 2 && (
                                    <>
                                        <button
                                            type="button"
                                            className="tf-act-btn blocked"
                                            onClick={() => handleWalkthroughAction('fold_tip')}
                                        >
                                            <Lock size={14} />
                                            Fold (Why Fold Free?)
                                        </button>
                                        <button
                                            type="button"
                                            className="tf-act-btn green"
                                            onClick={() => handleWalkthroughAction('check')}
                                        >
                                            Check (Free!)
                                        </button>
                                        <button
                                            type="button"
                                            className="tf-act-btn primary"
                                            onClick={() => handleWalkthroughAction('bet')}
                                        >
                                            Bet $12
                                        </button>
                                    </>
                                )}

                                {streetStep === 3 && (
                                    <>
                                        <button
                                            type="button"
                                            className="tf-act-btn red"
                                            onClick={() => handleWalkthroughAction('fold')}
                                        >
                                            Fold
                                        </button>
                                        <button
                                            type="button"
                                            className="tf-act-btn blocked"
                                            onClick={() => handleWalkthroughAction('check_blocked')}
                                        >
                                            <Lock size={14} />
                                            Check (Facing $20)
                                        </button>
                                        <button
                                            type="button"
                                            className="tf-act-btn green"
                                            onClick={() => handleWalkthroughAction('call')}
                                        >
                                            Call $20
                                        </button>
                                        <button
                                            type="button"
                                            className="tf-act-btn cyan"
                                            onClick={() => handleWalkthroughAction('raise')}
                                        >
                                            Raise To $45
                                        </button>
                                    </>
                                )}

                                {streetStep === 4 && (
                                    <>
                                        <button
                                            type="button"
                                            className="tf-act-btn green"
                                            onClick={() => handleWalkthroughAction('check')}
                                        >
                                            Check Behind
                                        </button>
                                        <button
                                            type="button"
                                            className="tf-act-btn primary"
                                            onClick={() => handleWalkthroughAction('bet')}
                                        >
                                            Value Bet $30
                                        </button>
                                    </>
                                )}

                                {streetStep === 5 && (
                                    <button
                                        type="button"
                                        className="tf-act-btn primary"
                                        onClick={resetWalkthrough}
                                    >
                                        <RotateCcw size={16} />
                                        Replay Hand Walkthrough
                                    </button>
                                )}
                            </div>

                            <div className="tf-log">
                                <div style={{ fontWeight: 700, color: '#CBD5E1', marginBottom: 4 }}>
                                    Action History
                                </div>
                                {actionLog.map((entry, idx) => (
                                    <div key={idx} style={{ padding: '2px 0' }}>
                                        • {entry}
                                    </div>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div>
                            <div className="tf-sub-pills" role="group" aria-label="Side pot scenario">
                                {SIDEPOT_SCENARIOS.map((sc, i) => (
                                    <button
                                        key={sc.id}
                                        type="button"
                                        className="tf-pill"
                                        aria-pressed={sidePotIdx === i}
                                        onClick={() => {
                                            haptic('light');
                                            setSidePotIdx(i);
                                            setSidePotStage(0);
                                        }}
                                    >
                                        Scenario {i + 1}
                                    </button>
                                ))}
                            </div>

                            <div className="tf-note-box" style={{ fontWeight: 700, color: '#F1F5F9' }}>
                                {currentSidePot.title}
                            </div>

                            <div className="tf-sidepot-grid">
                                {currentSidePot.players.map((p, idx) => (
                                    <div key={p.name} className="tf-hand-panel">
                                        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#00D4FF' }}>
                                            {p.name}
                                        </div>
                                        <div
                                            style={{
                                                fontSize: '0.88rem',
                                                fontWeight: 800,
                                                color: '#38BDF8',
                                                margin: '4px 0 8px',
                                            }}
                                        >
                                            All-In: ${p.stack}
                                        </div>
                                        <div style={{ display: 'flex', justifyContent: 'center', gap: 5 }}>
                                            {p.hand.map((c) => (
                                                <Card
                                                    key={c}
                                                    rank={c[0]}
                                                    suit={c[1]}
                                                    size="small"
                                                    animate="none"
                                                    fourColorDeck={prefs.fourColorDeck}
                                                    cardBackUrl={arenaTheme?.cardBackUrl}
                                                />
                                            ))}
                                        </div>
                                        <div
                                            style={{
                                                fontSize: '0.75rem',
                                                color: '#CBD5E1',
                                                marginTop: 8,
                                            }}
                                        >
                                            {p.desc}
                                        </div>
                                        {sidePotStage >= 2 && idx === 0 && (
                                            <div
                                                style={{
                                                    marginTop: 6,
                                                    fontSize: '0.75rem',
                                                    color: '#F87171',
                                                    fontWeight: 700,
                                                }}
                                            >
                                                Eligible: Main Pot ONLY
                                            </div>
                                        )}
                                        {sidePotStage >= 2 && idx > 0 && (
                                            <div
                                                style={{
                                                    marginTop: 6,
                                                    fontSize: '0.75rem',
                                                    color: '#4ADE80',
                                                    fontWeight: 700,
                                                }}
                                            >
                                                Eligible: Main + Side Pot
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>

                            <div className="tf-pot-buckets">
                                <div className={`tf-bucket ${sidePotStage >= 1 ? 'main-active' : ''}`}>
                                    <div style={{ fontSize: '0.76rem', color: '#94A3B8', fontWeight: 700 }}>
                                        MAIN POT (Awarded 2nd)
                                    </div>
                                    <div
                                        style={{
                                            fontSize: '1.35rem',
                                            fontWeight: 800,
                                            color: sidePotStage >= 1 ? '#4ADE80' : '#64748B',
                                            margin: '4px 0',
                                        }}
                                    >
                                        {sidePotStage >= 1 ? `$${currentSidePot.mainPot}` : 'Waiting...'}
                                    </div>
                                    <div style={{ fontSize: '0.78rem', color: '#CBD5E1' }}>
                                        {sidePotStage >= 1
                                            ? currentSidePot.mainFormula
                                            : 'Capped at the smallest all-in stack.'}
                                    </div>
                                    {sidePotStage >= 3 && (
                                        <div
                                            style={{
                                                marginTop: 8,
                                                fontSize: '0.82rem',
                                                fontWeight: 700,
                                                color: '#4ADE80',
                                            }}
                                        >
                                            Winner: {currentSidePot.mainWinner}
                                        </div>
                                    )}
                                </div>

                                <div className={`tf-bucket ${sidePotStage >= 2 ? 'side-active' : ''}`}>
                                    <div style={{ fontSize: '0.76rem', color: '#94A3B8', fontWeight: 700 }}>
                                        SIDE POT (Awarded 1st!)
                                    </div>
                                    <div
                                        style={{
                                            fontSize: '1.35rem',
                                            fontWeight: 800,
                                            color: sidePotStage >= 2 ? '#38BDF8' : '#64748B',
                                            margin: '4px 0',
                                        }}
                                    >
                                        {sidePotStage >= 2 ? `$${currentSidePot.sidePot}` : 'Waiting...'}
                                    </div>
                                    <div style={{ fontSize: '0.78rem', color: '#CBD5E1' }}>
                                        {sidePotStage >= 2
                                            ? currentSidePot.sideFormula
                                            : 'Excess chips between deeper stacks only.'}
                                    </div>
                                    {sidePotStage >= 3 && (
                                        <div
                                            style={{
                                                marginTop: 8,
                                                fontSize: '0.82rem',
                                                fontWeight: 700,
                                                color: '#38BDF8',
                                            }}
                                        >
                                            Winner: {currentSidePot.sideWinner}
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="tf-action-bar">
                                {[
                                    { st: 1, label: '1. Build Main Pot' },
                                    { st: 2, label: '2. Build Side Pot' },
                                    { st: 3, label: '3. Award Payouts' },
                                ].map((btn) => (
                                    <button
                                        key={btn.st}
                                        type="button"
                                        className={`tf-act-btn ${
                                            sidePotStage >= btn.st ? 'green' : 'primary'
                                        }`}
                                        onClick={() => {
                                            haptic('light');
                                            playSfx('chipClick');
                                            setSidePotStage(btn.st);
                                        }}
                                    >
                                        {btn.label}
                                    </button>
                                ))}
                            </div>

                            {sidePotStage >= 3 && (
                                <div className="tf-note-box" style={{ borderColor: 'rgba(74, 222, 128, 0.45)' }}>
                                    <CheckCircle2
                                        size={15}
                                        color="#4ADE80"
                                        style={{ verticalAlign: '-2px', marginRight: 6 }}
                                    />
                                    {currentSidePot.takeaway}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            {activeTab === 'chips' && (
                <div>
                    <div className="tf-legend" aria-label="Standard casino chip denominations">
                        {DENOM_META.map((item) => (
                            <div key={item.denom} className="tf-legend-item">
                                <Chip denomination={item.denom} size="small" animate={false} />
                                <div>
                                    <div style={{ fontSize: '0.78rem', fontWeight: 700 }}>{item.name}</div>
                                    <div style={{ fontSize: '0.75rem', color: '#00D4FF', fontWeight: 700 }}>
                                        {item.value}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>

                    <div
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginBottom: 10,
                            fontSize: '0.8rem',
                            color: '#94A3B8',
                        }}
                    >
                        <span>
                            Drill {(chipIdx % CHIP_DRILLS.length) + 1} Of {CHIP_DRILLS.length} ·{' '}
                            <strong style={{ color: '#00D4FF' }}>{currentChipDrill.type}</strong>
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#38BDF8' }}>
                            <Trophy size={14} />
                            Score: {chipScore}/{chipAnswered}
                        </span>
                    </div>

                    <div
                        className="tf-felt"
                        style={{
                            background:
                                arenaTheme?.feltLayers ||
                                'radial-gradient(ellipse at center, #132C2E 0%, #0D1A29 72%, #06101F 100%)',
                        }}
                    >
                        <p
                            style={{
                                margin: '0 0 12px',
                                textAlign: 'center',
                                fontSize: '0.92rem',
                                fontWeight: 600,
                                color: '#F1F5F9',
                                lineHeight: 1.45,
                            }}
                        >
                            {currentChipDrill.prompt}
                        </p>

                        {currentChipDrill.heroPosted && (
                            <div
                                style={{
                                    marginBottom: 12,
                                    padding: '8px 10px',
                                    borderRadius: 8,
                                    background: 'rgba(0, 212, 255, 0.08)',
                                    border: '1px solid rgba(0, 212, 255, 0.28)',
                                    textAlign: 'center',
                                }}
                            >
                                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#00D4FF' }}>
                                    ALREADY IN FRONT OF YOU
                                </div>
                                <VisualChipPile stacks={currentChipDrill.heroPosted} />
                            </div>
                        )}

                        <div
                            style={{
                                padding: '8px 10px',
                                borderRadius: 8,
                                background: 'rgba(17, 26, 46, 0.72)',
                                border: '1px solid #283654',
                                textAlign: 'center',
                            }}
                        >
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#38BDF8' }}>
                                {currentChipDrill.heroPosted ? 'OPPONENT TOTAL BET' : 'CHIPS ON THE FELT'}
                            </div>
                            <VisualChipPile stacks={currentChipDrill.stacks} />
                        </div>
                    </div>

                    <div className="tf-options-grid" role="group" aria-label="Chip count answers">
                        {currentChipDrill.options.map((opt) => {
                            let cls = '';
                            if (chipChoice !== null) {
                                if (opt === currentChipDrill.answer) cls = 'correct';
                                else if (opt === chipChoice) cls = 'wrong';
                            }
                            return (
                                <button
                                    key={opt}
                                    type="button"
                                    className={`tf-opt-btn ${cls}`}
                                    disabled={chipChoice !== null}
                                    onClick={() => handleChipAnswer(opt)}
                                >
                                    {chipChoice !== null && opt === currentChipDrill.answer && (
                                        <CheckCircle2 size={17} />
                                    )}
                                    {chipChoice !== null &&
                                        opt === chipChoice &&
                                        opt !== currentChipDrill.answer && <XCircle size={17} />}
                                    {opt}
                                </button>
                            );
                        })}
                    </div>

                    {chipChoice !== null && (
                        <div
                            className="tf-note-box"
                            style={{
                                marginTop: 12,
                                borderColor:
                                    chipChoice === currentChipDrill.answer
                                        ? 'rgba(74, 222, 128, 0.5)'
                                        : 'rgba(248, 113, 113, 0.5)',
                            }}
                            role="status"
                        >
                            <div
                                style={{
                                    fontWeight: 700,
                                    color:
                                        chipChoice === currentChipDrill.answer ? '#4ADE80' : '#F87171',
                                    marginBottom: 4,
                                }}
                            >
                                {chipChoice === currentChipDrill.answer
                                    ? 'Exact Count!'
                                    : `Correct Answer: ${currentChipDrill.answer}`}
                            </div>
                            <div>{currentChipDrill.explanation}</div>
                            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                                <button
                                    type="button"
                                    className="tf-act-btn primary"
                                    style={{ flex: '0 0 auto' }}
                                    onClick={handleNextChipDrill}
                                >
                                    Next Chip Drill
                                    <ChevronRight size={17} />
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {activeTab === 'blitz' && (
                <div>
                    <div
                        style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            marginBottom: 12,
                        }}
                    >
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                            <span className="tf-stat-pill" style={{ color: '#00D4FF', borderColor: 'rgba(0, 212, 255, 0.4)' }}>
                                <Zap size={14} />
                                Hand {blitzRound} - {blitzQ.category}
                            </span>
                            <span className="tf-stat-pill">{blitzQ.street}</span>
                        </div>
                        <button
                            type="button"
                            className="tf-pill"
                            onClick={handleResetBlitz}
                        >
                            <RotateCcw size={14} />
                            Reset Blitz ({countLabel(blitzAnswered, 'Hand')})
                        </button>
                    </div>

                    <div
                        className="tf-felt"
                        style={{
                            background:
                                arenaTheme?.feltLayers ||
                                'radial-gradient(ellipse at center, #132C2E 0%, #0D1A29 72%, #06101F 100%)',
                        }}
                    >
                        <div className="tf-seat-strip" aria-label="Spot context">
                            {blitzQ.activeSeats.map((tag) => (
                                <span key={tag} className="tf-mini-seat hero">
                                    {tag}
                                </span>
                            ))}
                        </div>
                        <p
                            style={{
                                margin: 0,
                                textAlign: 'center',
                                fontSize: '0.96rem',
                                fontWeight: 700,
                                color: '#F8FAFC',
                                lineHeight: 1.5,
                            }}
                        >
                            {blitzQ.prompt}
                        </p>
                    </div>

                    <div className="tf-options-grid" role="group" aria-label="Action order blitz choices">
                        {blitzQ.options.map((opt) => {
                            let cls = '';
                            if (blitzChoice !== null) {
                                if (opt === blitzQ.answer) cls = 'correct';
                                else if (opt === blitzChoice) cls = 'wrong';
                            }
                            return (
                                <button
                                    key={opt}
                                    type="button"
                                    className={`tf-opt-btn ${cls}`}
                                    disabled={blitzChoice !== null}
                                    onClick={() => handleBlitzAnswer(opt)}
                                >
                                    {blitzChoice !== null && opt === blitzQ.answer && (
                                        <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
                                    )}
                                    {blitzChoice !== null &&
                                        opt === blitzChoice &&
                                        opt !== blitzQ.answer && (
                                            <XCircle size={17} style={{ flexShrink: 0 }} />
                                        )}
                                    <span>{opt}</span>
                                </button>
                            );
                        })}
                    </div>

                    {blitzChoice !== null && (
                        <div
                            className="tf-note-box"
                            style={{
                                marginTop: 12,
                                borderColor:
                                    blitzChoice === blitzQ.answer
                                        ? 'rgba(74, 222, 128, 0.5)'
                                        : 'rgba(248, 113, 113, 0.5)',
                            }}
                            role="status"
                        >
                            <div
                                style={{
                                    fontWeight: 700,
                                    color: blitzChoice === blitzQ.answer ? '#4ADE80' : '#F87171',
                                    marginBottom: 4,
                                }}
                            >
                                {blitzChoice === blitzQ.answer
                                    ? `Exact Rule - ${blitzQ.answer}!`
                                    : `Correct Answer: ${blitzQ.answer}`}
                            </div>
                            <div>{blitzQ.explanation}</div>
                            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                                <button
                                    type="button"
                                    className="tf-act-btn primary"
                                    style={{ flex: '0 0 auto' }}
                                    onClick={handleNextBlitz}
                                >
                                    Next Blitz Spot
                                    <ChevronRight size={17} />
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </section>
    );
}

export default TableFlowSimulatorLab;
