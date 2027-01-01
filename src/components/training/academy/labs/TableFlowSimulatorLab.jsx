import { labBestKey } from '../../../../lib/academy/learnerPractice.mjs';
import { getAuthUser } from '../../../../lib/authUtils';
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
import Chip from '../../Chip';
import { trainingSounds } from '../../../../utils/trainingSounds';
import { useHaptics } from '../../../../hooks/useHaptics';
import { reportAcademyLabRun } from './reportAcademyLabRun';
import { countLabel } from '../../../../lib/format/countLabel.mjs';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';
import { resolveAcademyDeckStyle, useAcademyPrefs } from '../../../../lib/academy/academyPrefs';
import { hasOpenModalDialog } from '../../../../lib/academy/readerShortcuts.mjs';
import SandboxPokerTable, { TableCard } from '../../../sandbox/SandboxPokerTable';

/**
 * TableFlowSimulatorLab - Lab 2: Animated 6-Max Hand Walkthrough & Side-Pot / Chip-Stack Lab
 * Tab A:
 *   1. Step-by-Step 6-Max Hand Walkthrough (Blinds -> Preflop -> Flop -> Turn -> River -> Showdown)
 *      teaching legal actions and WHY Check disappears when facing a bet.
 *   2. Interactive Short-Stack All-In Side-Pot Visualizer showing Main Pot vs Side Pot payout order.
 * Tab B:
 *   Visual Chip-Stack & Pot Counter using Chip.tsx (White 1, Red 5, Green 25, Black 100 Chips)
 *   for counting stacks, "how much more to call?", half-pot bets, and min-raise math.
 */

const SIDEPOT_SCENARIOS = [
    {
        id: 'classic-3way',
        board: ['2h', '4s', '7c', '9h', 'Jd'],
        title: 'Classic Short-Stack All-In (30 / 100 / 100 Chips)',
        players: [
            { name: 'Seat 1 (Short Stack)', stack: 30, hand: ['Ah', 'Ad'], desc: 'Pocket Aces (Best Hand)' },
            { name: 'Seat 2 (All-In)', stack: 100, hand: ['Ks', 'Kc'], desc: 'Pocket Kings (2nd Best)' },
            { name: 'Seat 3 (Big Stack)', stack: 100, hand: ['Qd', 'Qh'], desc: 'Pocket Queens (3rd Best)' },
        ],
        mainPot: 90,
        mainFormula: '30 × 3 players = 90 Chips',
        sidePot: 140,
        sideFormula: '(100 − 30) × 2 players = 140 Chips',
        sideWinner: 'Seat 2 (Pocket Kings)',
        mainWinner: 'Seat 1 (Pocket Aces)',
        takeaway:
            'Seat 1 can only win up to 30 Chips from each opponent (90-Chip Main Pot). The extra 70 chips from each of seats 2 and 3 form a 140-Chip Side Pot that Seat 1 is ineligible to win. Dealers award the Side Pot first (Seat 2 beats Seat 3), then the Main Pot (Seat 1 beats all).',
    },
    {
        id: 'squeeze-3way',
        board: ['Jc', '8c', '2c', 'Ad', '5h'],
        title: 'Short Stack Triples, Side Pot Still Bigger (20 / 75 / 75 Chips)',
        players: [
            { name: 'Seat 1 (Short Stack)', stack: 20, hand: ['Ac', 'Kc'], desc: 'Ace-High Flush (Best Hand)' },
            { name: 'Seat 2 (All-In)', stack: 75, hand: ['Js', 'Jd'], desc: 'Set of Jacks (2nd Best)' },
            { name: 'Seat 3 (Caller)', stack: 75, hand: ['As', 'Qh'], desc: 'Top Pair Aces (3rd Best)' },
        ],
        mainPot: 60,
        mainFormula: '20 × 3 players = 60 Chips',
        sidePot: 110,
        sideFormula: '(75 − 20) × 2 players = 110 Chips',
        sideWinner: 'Seat 2 (Set of Jacks)',
        mainWinner: 'Seat 1 (Ace-High Flush)',
        takeaway:
            'Even though Seat 1 holds the best hand overall, their stack capped the Main Pot at 60 Chips. Seat 2 collects the 110-chip side pot after contributing 75 chips to the hand, a net gain of 35 chips.',
    },
    {
        id: 'bigstack-scoop',
        board: ['Ad', '7h', '4s', '2c', '9h'],
        title: 'Deep Stack Scoops Both Pots (40 / 120 / 120 Chips)',
        players: [
            { name: 'Seat 1 (Short Stack)', stack: 40, hand: ['Ts', 'Th'], desc: 'Pair of Tens (3rd Best)' },
            { name: 'Seat 2 (All-In)', stack: 120, hand: ['Ah', 'Ks'], desc: 'Top Pair Aces (2nd Best)' },
            { name: 'Seat 3 (Big Stack)', stack: 120, hand: ['7c', '7d'], desc: 'Set of Sevens (Best Hand!)' },
        ],
        mainPot: 120,
        mainFormula: '40 × 3 players = 120 Chips',
        sidePot: 160,
        sideFormula: '(120 − 40) × 2 players = 160 Chips',
        sideWinner: 'Seat 3 (Set of Sevens)',
        mainWinner: 'Seat 3 (Set of Sevens)',
        takeaway:
            'When a deeper stack holds the best hand of all three players, they scoop BOTH the 160-Chip Side Pot and the 120-Chip Main Pot (280 Chips total), eliminating Seat 1 and Seat 2.',
    },
];

const CHIP_DRILLS = [
    {
        id: 'count-1',
        type: 'Count the Stack',
        prompt: 'Count this bet made of Green (25), Red (5), and White (1) chips. What is the total?',
        stacks: [
            { denom: 25, count: 2 },
            { denom: 5, count: 3 },
            { denom: 1, count: 4 },
        ],
        options: ['59 Chips', '64 Chips', '69 Chips', '74 Chips'],
        answer: '69 Chips',
        explanation: '2 × 25 (50) + 3 × 5 (15) + 4 × 1 (4) = 69 Chips.',
    },
    {
        id: 'call-1',
        type: 'How Much More to Call?',
        prompt: 'You posted the 2-Chip Big Blind (already in front of you). The Hijack raises to 15 Chips. How much MORE must you put in to call?',
        heroPosted: [{ denom: 1, count: 2 }],
        stacks: [
            { denom: 5, count: 3 },
        ],
        options: ['12 Chips', '13 Chips', '15 Chips', '17 Chips'],
        answer: '13 Chips',
        explanation: 'Your 2-Chip Big Blind is already part of your bet. To match 15 Chips total, you only add 15 − 2 = 13 Chips more.',
    },
    {
        id: 'half-pot-1',
        type: 'Half-Pot Bet Sizing',
        prompt: 'Count the current pot below. How much is an exact 50% (half-pot) bet?',
        stacks: [
            { denom: 25, count: 2 },
            { denom: 5, count: 4 },
        ],
        options: ['25 Chips', '30 Chips', '35 Chips', '40 Chips'],
        answer: '35 Chips',
        explanation: 'Pot = 2 × 25 (50) + 4 × 5 (20) = 70 Chips. Half of 70 is 35 Chips.',
    },
    {
        id: 'count-2',
        type: 'Count the Stack',
        prompt: 'A player pushes forward this stack with a Black (100) chip on bottom. What is the bet size?',
        stacks: [
            { denom: 100, count: 1 },
            { denom: 25, count: 3 },
            { denom: 5, count: 2 },
            { denom: 1, count: 3 },
        ],
        options: ['178 Chips', '183 Chips', '188 Chips', '193 Chips'],
        answer: '188 Chips',
        explanation: '1 × 100 (100) + 3 × 25 (75) + 2 × 5 (10) + 3 × 1 (3) = 188 Chips.',
    },
    {
        id: 'call-2',
        type: 'How Much More to Call?',
        prompt: 'You bet 10 Chips on the flop (already on the felt). Your opponent raises to 35 Chips. How much MORE do you add to call?',
        heroPosted: [{ denom: 5, count: 2 }],
        stacks: [
            { denom: 25, count: 1 },
            { denom: 5, count: 2 },
        ],
        options: ['20 Chips', '25 Chips', '30 Chips', '35 Chips'],
        answer: '25 Chips',
        explanation: 'Your 10-Chip flop bet already counts toward the 35-Chip total. You only need to put in 35 − 10 = 25 Chips more.',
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
        options: ['65 Chips', '70 Chips', '75 Chips', '80 Chips'],
        answer: '70 Chips',
        explanation: 'Pot = 100 + 25 + (3 × 5 = 15) = 140 Chips. Half of 140 is 70 Chips.',
    },
    {
        id: 'min-raise-1',
        type: 'Minimum Legal Re-Raise',
        prompt: 'Villain bets 10 Chips. Another player raises to 30 Chips (a 20-Chip raise increment). What is the minimum total for a full reraise?',
        stacks: [
            { denom: 25, count: 1 },
            { denom: 5, count: 1 },
        ],
        options: ['40 Chips', '50 Chips', '60 Chips', '45 Chips'],
        answer: '50 Chips',
        explanation: 'A full reraise must match at least the size of the previous raise increment (30 − 10 = 20 Chips). So 30 + 20 = 50 Chips minimum total.',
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
        options: ['265 Chips', '270 Chips', '275 Chips', '280 Chips'],
        answer: '275 Chips',
        explanation: '2 × 100 (200) + 2 × 25 (50) + 4 × 5 (20) + 5 × 1 (5) = 275 Chips.',
    },
];

const DENOM_META = [
    { denom: 1, name: 'White', value: '1 Chip' },
    { denom: 5, name: 'Red', value: '5 Chips' },
    { denom: 25, name: 'Green', value: '25 Chips' },
    { denom: 100, name: 'Black', value: '100 Chips' },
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
    return shuffleList(pool).map((v) => `${v} Chips`);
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
                    prompt: 'Six Players Are Dealt Cards. Five Players Call The Big Blind. Who Has The Option To Check Or Raise?',
                    options,
                    answer,
                    explanation:
                        'The callers matched the big blind. The big blind has the option to check and close the round or raise and continue the betting.',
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
                    'At this table without a straddle, the player immediately left of the big blind acts first preflop. That seat is under the gun.',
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
                : `On The ${street}, Four Seats Remain Active: ${sortedSeats.join(', ')}. Who Acts Last On The First Pass Around The Table?`,
            options,
            answer,
            explanation: askFirst
                ? `Postflop order runs clockwise from the Dealer Button (${chain}). ${answer} sits earliest clockwise from D and must act first on the ${street}.`
                : `Postflop order runs clockwise from the Dealer Button (${chain}). ${answer} acts last on the first pass. A bet or raise can send the action back around.`,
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
                explanation: `At this full six-handed table, the blinds sit immediately clockwise from the Dealer Button: 1 seat left is Small Blind (Seat ${sbSeat}) and 2 seats left is Big Blind (Seat ${bbSeat}).`,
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
            activeSeats: [`${sb}/${bb} Chips`, seatName, `Open ${openTotal} Chips`],
            prompt: `Blinds Are ${sb}/${bb} Chips. You Already Posted The ${posted}-Chip ${seatName}. Hijack Opens To ${openTotal} Chips. How Much MORE Do You Add To Call?`,
            options,
            answer: `${toCall} Chips`,
            explanation: `Your live ${posted}-Chip ${seatName} already counts toward the ${openTotal}-Chip bet, so you only add ${openTotal} - ${posted} = ${toCall} Chips more to call.`,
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
                activeSeats: [`Blinds ${sb}/${bb} Chips`, `Open ${openAmt} Chips`],
                prompt: `At ${sb}/${bb} Chips NLH, Cutoff Raises To ${openAmt} Chips (A ${raiseInc}-Chip Raise Over The ${bb}-Chip Big Blind). What Is The Minimum Total For A Full 3-Bet?`,
                options,
                answer: `${min3Bet} Chips`,
                explanation: `A full reraise must match at least the prior raise increment (${openAmt} - ${bb} = ${raiseInc} Chips). Adding ${raiseInc} onto ${openAmt} makes ${min3Bet} Chips the minimum full three-bet.`,
            };
        }

        const street = ['Flop', 'Turn', 'River'][Math.floor(Math.random() * 3)];
        const baseBets = [10, 15, 20, 25, 30, 40];
        const initialBet = baseBets[Math.floor(Math.random() * baseBets.length)];
        // This spot is a full raise. A smaller all-in would not reopen the action.
        const increments = [15, 20, 25, 30, 40, 50].filter(amount => amount >= initialBet);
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
            activeSeats: [`Bet ${initialBet} Chips`, `Raise To ${raiseTotal} Chips`],
            prompt: `On The ${street}, Villain Bets ${initialBet} Chips And Another Player Raises To ${raiseTotal} Chips. What Is The Minimum Total For A Full Reraise?`,
            options,
            answer: `${minReraise} Chips`,
            explanation: `The previous raise increment was ${raiseTotal} - ${initialBet} = ${raiseInc} Chips. Your minimum full reraise must add at least ${raiseInc} on top of ${raiseTotal}, totaling ${minReraise} Chips.`,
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
            activeSeats: [aggressor, caller, `River Bet ${betSize} Chips`],
            prompt: `${aggressor} Bets ${betSize} Chips On The River And ${caller} Calls. Both Have Chips Left. Under TDA Rules, Who Shows First If Nobody Volunteers?`,
            options,
            answer,
            explanation: `At this non-all-in showdown, the last river bettor or raiser shows first if nobody volunteers. Because ${aggressor} bet and ${caller} called, ${aggressor} tables first.`,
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
            prompt: `${firstSeat} And ${secondSeat} Both Check The River. Under TDA Rules, Who Shows First If Nobody Volunteers?`,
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
    const answer = `The ${sidePot}-Chip Side Pot (Awarded 1st)`;
    const options = shuffleList([
        answer,
        `The ${mainPot}-Chip Main Pot (Awarded 1st)`,
        'Both Pots Are Split Equally Before Turning Cards',
        'Excess Chips Above The Short Stack Are Refunded',
    ]);
    return {
        id: `tf-blitz-sd-side-${roundNum}-${s1}-${s2}`,
        category: 'Showdown Order',
        street: 'Showdown',
        activeSeats: [`All-In ${s1} Chips`, `All-In ${s2} Chips`, `All-In ${s2} Chips`],
        prompt: `Three Players Are All-In For ${s1}, ${s2}, And ${s2} Chips. Which Pot Does The Dealer Award FIRST At Showdown?`,
        options,
        answer,
        explanation: `In this exercise, the dealer resolves the outermost Side Pot FIRST (${sidePot} Chips between the two ${s2}-Chip stacks), then awards the ${mainPot}-Chip Main Pot to the best hand among all three players.`,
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
                        {group.count} × {group.denom} {group.denom === 1 ? 'Chip' : 'Chips'}
                    </span>
                </div>
            ))}
        </div>
    );
}

export function TableFlowSimulatorLab({ onComplete, soundEnabled = true, scoreOwner = null }) {
    const haptic = useHaptics();
    const arenaTheme = useClubArenaTableTheme();
    const [prefs] = useAcademyPrefs();
    const resolvedDeckStyle = resolveAcademyDeckStyle(prefs);
    const [stackUnit, setStackUnit] = useState('chips');
    const toggleStackUnit = useCallback(() => {
        haptic('light');
        setStackUnit((u) => (u === 'chips' ? 'bb' : 'chips'));
    }, [haptic]);
    const [activeTab, setActiveTab] = useState('walkthrough'); // 'walkthrough' | 'chips' | 'blitz'
    const [subMode, setSubMode] = useState('hand'); // 'hand' | 'sidepot'
    const [localSound, setLocalSound] = useState(soundEnabled);
    const completedRef = useRef(false);
    const walkthroughPersistedRef = useRef(false);
    const walkthroughDecisions = useRef({ correct: 0, total: 0, streak: 0, best: 0 });
    const chipPersistedRef = useRef(false);
    const runStartRef = useRef(Date.now());
    const [labCompleted, setLabCompleted] = useState(false);

    // --- Tab A1: 6-Max Hand Walkthrough state ---
    // Steps: 0=Blinds, 1=Preflop, 2=Flop, 3=Turn, 4=River, 5=Showdown
    const [streetStep, setStreetStep] = useState(0);
    const [pot, setPot] = useState(3); // 1 chip SB + 2 chips BB
    const [heroStack, setHeroStack] = useState(200);
    const [villainStack, setVillainStack] = useState(200);
    const [walkthroughNote, setWalkthroughNote] = useState(
        'Before the deal, the small blind puts in 1 chip and the big blind puts in 2. Those 3 chips form the pot.'
    );
    const [disabledTip, setDisabledTip] = useState('');
    const [actionLog, setActionLog] = useState(['Blinds posted: SB 1 chip, BB 2 chips (3-chip pot)']);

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
            const saved = Number(localStorage.getItem(labBestKey(PERSONAL_BEST_STORAGE_KEY, scoreOwner)) || 0);
            if (Number.isFinite(saved) && saved > 0) {
                setPersonalBestStreak(saved);
            }
        } catch (_) {
            // ignore storage errors
        }
    }, []);

    const persistLabRun = useCallback((mode, correctCount, totalCount, bestStreak, completed = false) => {
        const durationSec = Math.max(0, Math.round((Date.now() - runStartRef.current) / 1000));
        return reportAcademyLabRun(onComplete, {
            labId: 'table-flow', mode, correctCount, totalCount, bestStreak, durationSec, completed,
        });
    }, [onComplete]);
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
                trainingSounds.play(name);
            } catch (_) {
                // ignore
            }
        },
        [localSound]
    );

    const markComplete = useCallback(
        () => {
            if (!completedRef.current) {
                completedRef.current = true;
                setLabCompleted(true);
                playSfx('mastery');
            }
        },
        [playSfx]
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
        walkthroughDecisions.current = { correct: 0, total: 0, streak: 0, best: 0 };
        walkthroughPersistedRef.current = false;
        completedRef.current = false;
        setLabCompleted(false);
        haptic('light');
        setStreetStep(0);
        setPot(3);
        setHeroStack(200);
        setVillainStack(200);
        setDisabledTip('');
        setWalkthroughNote(
            'Before the deal, the small blind puts in 1 chip and the big blind puts in 2. Those 3 chips form the pot.'
        );
        setActionLog(['Blinds posted: SB 1 chip, BB 2 chips (3-chip pot)']);
    };

    const handleWalkthroughAction = (action) => {
        // Folding is legal. The fold tip only explains how to continue this exercise.
        if (streetStep > 0 && streetStep < 5 && action !== 'fold' && action !== 'fold_tip') {
            const stats = walkthroughDecisions.current;
            const legal = action !== 'check_blocked';
            stats.total += 1;
            if (legal) stats.correct += 1;
            stats.streak = legal ? stats.streak + 1 : 0;
            stats.best = Math.max(stats.best, stats.streak);
        }
        setDisabledTip('');

        if (streetStep === 0 && action === 'deal') {
            haptic('light');
            playSfx('deal');
            setStreetStep(1);
            setPot(9); // 3 chips blinds + 6 chips HJ open
            setVillainStack(194);
            setWalkthroughNote(
                'The player in the hijack seat raised to 6 chips. You have an ace and a king on the button. It costs 6 to call.'
            );
            setActionLog((log) => [...log, 'Preflop: UTG folds · HJ raises to 6 chips · CO folds']);
            return;
        }

        if (streetStep === 1) {
            if (action === 'check_blocked') {
                haptic('medium');
                playSfx('incorrect');
                setDisabledTip(
                    'You can check only when there is no bet to match. Here you can fold, call 6 chips, or raise.'
                );
                return;
            }
            if (action === 'fold') {
                haptic('medium');
                setDisabledTip(
                    'Folding would end your hand. To see the flop in this walkthrough, call 6 chips or raise to 18.'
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
                    'Hero (BTN) calls 6 chips · SB & BB fold -> Flop (pot of 15 chips)',
                ]);
            } else {
                // Raise to 18 chips, HJ calls 12 chips more
                setHeroStack((s) => s - 18);
                setVillainStack((s) => s - 12);
                setPot((p) => p + 30);
                setActionLog((log) => [
                    ...log,
                    'Hero (BTN) 3-bets to 18 chips · SB & BB fold · HJ calls -> Flop (pot of 39 chips)',
                ]);
            }
            setStreetStep(2);
            setWalkthroughNote(
                'Three shared cards make up the flop. Your king matches the king on the board. Your opponent checks, so checking or betting is your choice.'
            );
            return;
        }

        if (streetStep === 2) {
            if (action === 'fold_tip') {
                haptic('medium');
                setDisabledTip(
                    'Checking costs nothing. Both players will have checked, so the next card will be dealt.'
                );
                return;
            }
            haptic('success');
            playSfx('chipClick');
            if (action === 'bet') {
                setHeroStack((s) => s - 12);
                setVillainStack((s) => s - 12);
                setPot((p) => p + 24);
                setActionLog((log) => [...log, 'Flop: HJ checks · Hero bets 12 chips · HJ calls']);
            } else {
                setActionLog((log) => [...log, 'Flop: HJ checks · Hero checks back']);
            }
            setStreetStep(3);
            // Turn: HJ leads 20 chips!
            setVillainStack((s) => s - 20);
            setPot((p) => p + 20);
            setWalkthroughNote(
                'The fourth shared card is the turn. Your opponent bets 20 chips. You now face a bet again.'
            );
            setActionLog((log) => [...log, 'Turn (4♣): HJ bets 20 chips']);
            return;
        }

        if (streetStep === 3) {
            if (action === 'check_blocked') {
                haptic('medium');
                playSfx('incorrect');
                setDisabledTip(
                    'With 20 chips to match, you can fold, call, or raise. Checking is available only when there is no bet.'
                );
                return;
            }
            if (action === 'fold') {
                haptic('medium');
                setDisabledTip(
                    'Folding ends your hand. To continue the walkthrough with top pair and an ace kicker, call 20 or raise to 45 chips.'
                );
                return;
            }
            haptic('success');
            playSfx('chipClick');
            if (action === 'call') {
                setHeroStack((s) => s - 20);
                setPot((p) => p + 20);
                setActionLog((log) => [...log, 'Hero calls 20 chips -> River']);
            } else {
                setHeroStack((s) => s - 45);
                setVillainStack((s) => s - 25);
                setPot((p) => p + 70);
                setActionLog((log) => [...log, 'Hero raises to 45 chips · HJ calls -> River']);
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
                    'Hero value-bets 30 chips · HJ calls with K♣ Q♣ -> Showdown!',
                ]);
            } else {
                setActionLog((log) => [...log, 'Hero checks back -> Showdown!']);
            }
            setHeroStack((s) => s + finalPot);
            setStreetStep(5);
            setWalkthroughNote(
                'Both players have a pair of kings. Your next highest card is an ace. Your opponent has a queen. The ace breaks the tie, so you win the pot.'
            );
            markComplete();
            if (!walkthroughPersistedRef.current) {
                walkthroughPersistedRef.current = true;
                const { correct, total, best } = walkthroughDecisions.current;
                persistLabRun('walkthrough', correct, total, best, true);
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
            markComplete();
            if (!chipPersistedRef.current) {
                chipPersistedRef.current = true;
                persistLabRun('chip_counter', nextScore, nextAnswered, nextBest, true);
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
                    if ((getAuthUser()?.id || null) === scoreOwner) {
                      localStorage.setItem(labBestKey(PERSONAL_BEST_STORAGE_KEY, scoreOwner), String(nextBest));
                    }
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
            persistLabRun('endless_action_order_blitz', nextScore, nextAnswered, nextBest, nextAnswered === BLITZ_MIN_PERSIST);
        }

        if (nextAnswered >= BLITZ_MIN_PERSIST) {
            markComplete();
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
        completedRef.current = false;
        setLabCompleted(false);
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
        if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
        if (hasOpenModalDialog()) return;
        if (e.key === 'Enter' && e.target?.closest?.('a, button, summary')) return;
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

    const walkAmount = (chips) => stackUnit === 'bb' ? chips / 2 : chips;
    const walkSeats = ['SB', 'BB', 'UTG', 'HJ', 'CO'].map((position) => ({
        position,
        stack: walkAmount(position === 'HJ' ? villainStack : position === 'SB' ? 199 : position === 'BB' ? 198 : 200),
        folded: streetStep > 0 && position !== 'HJ' && (streetStep > 1 || ['UTG', 'CO'].includes(position)),
        archetype: { name: position === 'HJ' ? 'Opponent' : 'Player' },
    }));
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
                    font-size: var(--academy-copy, 1.125rem);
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
                    font-size: var(--academy-detail, 1rem);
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
                    font-size: var(--academy-detail, 1rem);
                    font-weight: 600;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                }
                .tf-pill[aria-pressed="true"] {
                    background: rgba(125, 211, 252, 0.14);
                    border-color: #7DD3FC;
                    color: #7DD3FC;
                }
                .tf-complete-banner {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    padding: 10px 14px;
                    margin-bottom: 14px;
                    border-radius: 8px;
                    background: rgba(125, 211, 252, 0.12);
                    border: 1px solid rgba(125, 211, 252, 0.4);
                    color: #7DD3FC;
                    font-size: var(--academy-detail, 1rem);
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
                    font-size: var(--academy-detail, 1rem);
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
                    background: rgba(125, 211, 252, 0.12);
                    border-color: rgba(125, 211, 252, 0.4);
                    color: #7DD3FC;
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
                    font-size: .9375rem;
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
                .tf-hand-panel {
                    background: rgba(17, 26, 46, 0.86);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 8px;
                    padding: 10px;
                    text-align: center;
                }
                .tf-hand-panel.winner {
                    border-color: #7DD3FC;
                    box-shadow: 0 0 16px rgba(125, 211, 252, 0.2);
                }
                .tf-note-box {
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 8px;
                    padding: 12px 14px;
                    margin-bottom: 12px;
                    font-size: var(--academy-copy, 1.125rem);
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
                    font-size: var(--academy-copy, 1.125rem);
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
                    font-size: var(--academy-detail, 1rem);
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
                    background: rgba(125, 211, 252, 0.16);
                    border-color: #7DD3FC;
                    color: #7DD3FC;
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
                    font-size: var(--academy-detail, 1rem);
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
                    border-color: #7DD3FC;
                    background: rgba(125, 211, 252, 0.08);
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
                    font-size: var(--academy-copy, 1.125rem);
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
                    border-color: #7DD3FC;
                    background: rgba(125, 211, 252, 0.16);
                    color: #7DD3FC;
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
                    font-size: var(--academy-detail, 1rem);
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
                @media (prefers-reduced-motion: reduce) {
                    .tf-lab *, .tf-lab *::before, .tf-lab *::after {
                        transition: none !important;
                        animation: none !important;
                    }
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
                                <Award size={14} color="#7DD3FC" />
                                {scoreOwner ? 'Personal Best' : 'Device Best'} {personalBestStreak}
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
                        fontSize: 'var(--academy-detail, 1rem)',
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

                            <SandboxPokerTable
                                readOnly
                                simpleMode
                                heroPosition="BTN"
                                heroCards={streetStep === 0 ? [] : ['As', 'Kd']}
                                communityCards={visibleBoard}
                                deckStyle={resolvedDeckStyle}
                                tableSkinId={arenaTheme?.tableId}
                                roomBgId={arenaTheme?.backgroundId}
                                cardBackId={arenaTheme?.cardsId}
                                dealerButtonId={arenaTheme?.buttonId}
                                heroStack={walkAmount(heroStack)}
                                villains={walkSeats}
                                street={streetNames[streetStep]}
                                stakesDisplay={stackUnit}
                                pot={walkAmount(pot)}
                                activeActorKey={streetStep > 0 && streetStep < 5 ? 'hero' : null}
                                villainHoleCards={streetStep === 5 ? { villain_3: ['Kc', 'Qc'] } : null}
                                streetBets={streetStep === 0 ? { villain_0: walkAmount(1), villain_1: walkAmount(2) } : streetStep === 1 ? { villain_3: walkAmount(6) } : streetStep === 3 ? { villain_3: walkAmount(20) } : null}
                            />
                            <div className="tf-table-bar">
                                <button type="button" className="sd-button" onClick={toggleStackUnit}>Show {stackUnit === 'bb' ? 'Chips' : 'Big Blinds'}</button>
                                <button type="button" className="sd-button" onClick={resetWalkthrough}><RotateCcw size={16} /> Restart Hand</button>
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
                                            Check (Facing 6 Chips)
                                        </button>
                                        <button
                                            type="button"
                                            className="tf-act-btn green"
                                            onClick={() => handleWalkthroughAction('call')}
                                        >
                                            Call 6 Chips
                                        </button>
                                        <button
                                            type="button"
                                            className="tf-act-btn cyan"
                                            onClick={() => handleWalkthroughAction('raise')}
                                        >
                                            Raise To 18 Chips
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
                                            Bet 12 Chips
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
                                            Check (Facing 20 Chips)
                                        </button>
                                        <button
                                            type="button"
                                            className="tf-act-btn green"
                                            onClick={() => handleWalkthroughAction('call')}
                                        >
                                            Call 20 Chips
                                        </button>
                                        <button
                                            type="button"
                                            className="tf-act-btn cyan"
                                            onClick={() => handleWalkthroughAction('raise')}
                                        >
                                            Raise To 45 Chips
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
                                            Value Bet 30 Chips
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

                            <div className="tf-note-box">
                                <strong>Shared Board</strong>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
                                    {currentSidePot.board.map(card => (
                                        <TableCard key={card} card={card} deckStyle={resolvedDeckStyle} />
                                    ))}
                                </div>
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
                                            All-In: {p.stack} Chips
                                        </div>
                                        <div style={{ display: 'flex', justifyContent: 'center', gap: 5 }}>
                                            {p.hand.map((c) => (
                                                <TableCard key={c} card={c} deckStyle={resolvedDeckStyle} />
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
                                                    color: '#7DD3FC',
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
                                            color: sidePotStage >= 1 ? '#7DD3FC' : '#64748B',
                                            margin: '4px 0',
                                        }}
                                    >
                                        {sidePotStage >= 1 ? `${currentSidePot.mainPot} Chips` : 'Waiting...'}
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
                                                color: '#7DD3FC',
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
                                        {sidePotStage >= 2 ? `${currentSidePot.sidePot} Chips` : 'Waiting...'}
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
                                <div className="tf-note-box" style={{ borderColor: 'rgba(125, 211, 252, 0.45)' }}>
                                    <CheckCircle2
                                        size={15}
                                        color="#7DD3FC"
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
                    <div className="tf-legend" aria-label="Chip values for this exercise">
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
                                        ? 'rgba(125, 211, 252, 0.5)'
                                        : 'rgba(248, 113, 113, 0.5)',
                            }}
                            role="status"
                        >
                            <div
                                style={{
                                    fontWeight: 700,
                                    color:
                                        chipChoice === currentChipDrill.answer ? '#7DD3FC' : '#F87171',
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
                                        ? 'rgba(125, 211, 252, 0.5)'
                                        : 'rgba(248, 113, 113, 0.5)',
                            }}
                            role="status"
                        >
                            <div
                                style={{
                                    fontWeight: 700,
                                    color: blitzChoice === blitzQ.answer ? '#7DD3FC' : '#F87171',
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
