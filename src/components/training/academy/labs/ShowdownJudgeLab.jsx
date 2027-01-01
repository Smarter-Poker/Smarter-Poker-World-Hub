import { labBestKey } from '../../../../lib/academy/learnerPractice.mjs';
import { getAuthUser } from '../../../../lib/authUtils';
import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
    Trophy,
    CheckCircle2,
    XCircle,
    RotateCcw,
    ChevronRight,
    Flame,
    Scale,
    Award,
    Sparkles,
    Volume2,
    VolumeX,
    Info,
    Layers,
    Infinity as InfinityIcon,
    Share2,
    Check,
} from 'lucide-react';
import AcademyHandDiagram from '../AcademyHandDiagram';
import Card from '../AcademyLessonCard';
import { trainingSounds } from '../../../../utils/trainingSounds';
import { useHaptics } from '../../../../hooks/useHaptics';
import { copyLabText } from './labClipboard.mjs';
import { countLabel } from '../../../../lib/format/countLabel.mjs';
import { reportAcademyLabRun } from './reportAcademyLabRun';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';
import { resolveAcademyDeckStyle, useAcademyPrefs } from '../../../../lib/academy/academyPrefs';

/**
 * ShowdownJudgeLab - Lab 1: Showdown Judge Arena
 * 25 handcrafted visual Texas Hold'em showdown puzzles covering all 10 hand rankings,
 * kickers, counterfeited two-pair, playing the board, wheel vs broadway, flush vs straight,
 * full-house trips tiebreakers, suit-equality, and the Odd-Chip Rule on split pots.
 */

const PUZZLES = [
    {
        id: 'royal-vs-sf',
        category: 'rankings',
        tag: 'Royal Flush vs Straight Flush',
        pot: 120,
        buttonPlayer: 'A',
        playerA: { label: 'Player A', seat: 'BTN', cards: ['As', '2c'], handName: 'Royal Flush (Spades)' },
        playerB: { label: 'Player B', seat: 'BB', cards: ['9s', '8c'], handName: 'King-High Straight Flush' },
        board: ['Ks', 'Qs', 'Js', 'Ts', '4h'],
        winner: 'A',
        winningCards: ['As', 'Ks', 'Qs', 'Js', 'Ts'],
        explanation:
            'Both players use four spades on the board to make a Straight Flush, but Player A holds the Ace of Spades for the unbeatable Royal Flush (A-K-Q-J-T of spades), beating Player B\'s King-high Straight Flush (K-Q-J-T-9).',
    },
    {
        id: 'sf-vs-quads',
        category: 'rankings',
        tag: 'Straight Flush vs Four of a Kind',
        pot: 240,
        buttonPlayer: 'B',
        playerA: { label: 'Player A', seat: 'SB', cards: ['Th', '6h'], handName: 'Ten-High Straight Flush' },
        playerB: { label: 'Player B', seat: 'BTN', cards: ['7s', 'As'], handName: 'Four of a Kind (Sevens)' },
        board: ['9h', '8h', '7h', '7c', '7d'],
        winner: 'A',
        winningCards: ['Th', '9h', '8h', '7h', '6h'],
        explanation:
            'Four of a Kind is a monster hand, but a Straight Flush sits above Quads on the hand-ranking ladder. Player A combines T-6 of hearts with 9-8-7 of hearts for a Ten-high Straight Flush.',
    },
    {
        id: 'quads-kicker',
        category: 'edge',
        tag: 'Quads Kicker Battle',
        pot: 180,
        buttonPlayer: 'A',
        playerA: { label: 'Player A', seat: 'BTN', cards: ['Ad', '3c'], handName: 'Four Queens, Ace Kicker' },
        playerB: { label: 'Player B', seat: 'BB', cards: ['Ks', 'Kh'], handName: 'Four Queens, King Kicker' },
        board: ['Qs', 'Qh', 'Qd', 'Qc', '4s'],
        winner: 'A',
        winningCards: ['Qs', 'Qh', 'Qd', 'Qc', 'Ad'],
        explanation:
            'A poker hand ALWAYS consists of exactly 5 cards. With four Queens on the board, only ONE kicker card can play. Pocket Kings cannot form a "six-card full house" - Player A\'s single Ace kicker beats Player B\'s King kicker.',
    },
    {
        id: 'fh-higher-trips',
        category: 'rankings',
        tag: 'Full House Tiebreaker',
        pot: 150,
        buttonPlayer: 'B',
        playerA: { label: 'Player A', seat: 'CO', cards: ['Jd', '3c'], handName: 'Full House (Jacks full of Eights)' },
        playerB: { label: 'Player B', seat: 'BTN', cards: ['8s', 'Ah'], handName: 'Full House (Eights full of Jacks)' },
        board: ['Js', 'Jh', '8d', '8c', '2s'],
        winner: 'A',
        winningCards: ['Js', 'Jh', 'Jd', '8d', '8c'],
        explanation:
            'When two players both make a Full House, the THREE-OF-A-KIND portion decides the winner first. Jacks full of Eights (J-J-J-8-8) beats Eights full of Jacks (8-8-8-J-J). The Ace in Player B\'s hand does not play.',
    },
    {
        id: 'fh-vs-flush',
        category: 'rankings',
        tag: 'Full House vs Ace-High Flush',
        pot: 200,
        buttonPlayer: 'A',
        playerA: { label: 'Player A', seat: 'BTN', cards: ['9s', '5d'], handName: 'Full House (Nines full of Fives)' },
        playerB: { label: 'Player B', seat: 'SB', cards: ['Ac', 'Qc'], handName: 'Ace-High Flush (Clubs)' },
        board: ['Kc', '9c', '9d', '5c', '2s'],
        winner: 'A',
        winningCards: ['9s', '9c', '9d', '5d', '5c'],
        explanation:
            'A Full House always outranks a Flush, even the Ace-high Nut Flush. Whenever the board pairs, flush holders must watch out for Full Houses.',
    },
    {
        id: 'flush-vs-straight',
        category: 'rankings',
        tag: 'Flush vs Straight',
        pot: 90,
        buttonPlayer: 'B',
        playerA: { label: 'Player A', seat: 'BB', cards: ['6d', '3d'], handName: 'Jack-High Flush (Diamonds)' },
        playerB: { label: 'Player B', seat: 'BTN', cards: ['Ts', '6h'], handName: 'Jack-High Straight' },
        board: ['Jd', '9d', '8c', '7d', '2s'],
        winner: 'A',
        winningCards: ['Jd', '9d', '7d', '6d', '3d'],
        explanation:
            'Even a low-card Flush beats ANY Straight. Five cards of the same suit (Flush) are rarer than five sequential cards of mixed suits (Straight).',
    },
    {
        id: 'flush-high-card',
        category: 'edge',
        tag: 'One-Card Flush vs Two-Card Flush',
        pot: 110,
        buttonPlayer: 'A',
        playerA: { label: 'Player A', seat: 'BTN', cards: ['Kh', '4d'], handName: 'Ace-King High Flush' },
        playerB: { label: 'Player B', seat: 'SB', cards: ['Qh', 'Th'], handName: 'Ace-Queen High Flush' },
        board: ['Ah', 'Jh', '7h', '3h', '2c'],
        winner: 'A',
        winningCards: ['Ah', 'Kh', 'Jh', '7h', '3h'],
        explanation:
            'In Texas Hold\'em you may use 0, 1, or 2 hole cards. Holding two hearts does NOT automatically beat holding one heart - compare the 5-card flushes from highest to lowest: A-K-J-7-3 beats A-Q-J-T-7.',
    },
    {
        id: 'wheel-vs-six-high',
        category: 'edge',
        tag: 'Wheel Straight vs Six-High Straight',
        pot: 80,
        buttonPlayer: 'B',
        playerA: { label: 'Player A', seat: 'SB', cards: ['Ad', '2h'], handName: 'Five-High "Wheel" Straight (A-2-3-4-5)' },
        playerB: { label: 'Player B', seat: 'BTN', cards: ['6c', '2s'], handName: 'Six-High Straight (2-3-4-5-6)' },
        board: ['5s', '4d', '3c', '9h', 'Ks'],
        winner: 'B',
        winningCards: ['6c', '5s', '4d', '3c', '2s'],
        explanation:
            'An Ace can play low to form the "Wheel" straight (A-2-3-4-5), which is the LOWEST possible straight (5-high). Player B\'s 6-high straight (2-3-4-5-6) beats it.',
    },
    {
        id: 'wheel-vs-trips',
        category: 'rankings',
        tag: 'Wheel Straight vs Three of a Kind',
        pot: 75,
        buttonPlayer: 'A',
        playerA: { label: 'Player A', seat: 'BTN', cards: ['As', '2c'], handName: 'Five-High "Wheel" Straight (A-2-3-4-5)' },
        playerB: { label: 'Player B', seat: 'BB', cards: ['3h', 'Qd'], handName: 'Three of a Kind (Threes)' },
        board: ['5c', '4h', '3d', 'Kc', '3s'],
        winner: 'A',
        winningCards: ['5c', '4h', '3d', '2c', 'As'],
        explanation:
            'Don\'t forget the Ace plays low! Player A\'s A-2 completes the A-2-3-4-5 Wheel Straight, which outranks Player B\'s Three of a Kind (Threes).',
    },
    {
        id: 'broadway-vs-set',
        category: 'rankings',
        tag: 'Broadway Straight vs Set of Aces',
        pot: 160,
        buttonPlayer: 'B',
        playerA: { label: 'Player A', seat: 'CO', cards: ['Ac', 'Th'], handName: 'Ace-High "Broadway" Straight' },
        playerB: { label: 'Player B', seat: 'BTN', cards: ['As', 'Ah'], handName: 'Three of a Kind (Aces)' },
        board: ['Kd', 'Qc', 'Js', '8h', 'Ad'],
        winner: 'A',
        winningCards: ['Ac', 'Kd', 'Qc', 'Js', 'Th'],
        explanation:
            'T-J-Q-K-A is the highest possible straight, nicknamed "Broadway." Any Straight outranks Three of a Kind, even a top set of Aces.',
    },
    {
        id: 'trips-kicker',
        category: 'edge',
        tag: 'Trips Kicker Battle',
        pot: 65,
        buttonPlayer: 'A',
        playerA: { label: 'Player A', seat: 'BTN', cards: ['9c', 'As'], handName: 'Three Nines, Ace-Five Kickers' },
        playerB: { label: 'Player B', seat: 'BB', cards: ['9h', 'Kc'], handName: 'Three Nines, King-Five Kickers' },
        board: ['9s', '9d', '5c', '3h', '2d'],
        winner: 'A',
        winningCards: ['9s', '9d', '9c', 'As', '5c'],
        explanation:
            'Both players hold Three Nines, so the 4th card (first kicker) breaks the tie. Player A\'s Ace beats Player B\'s King.',
    },
    {
        id: 'counterfeited-two-pair',
        category: 'edge',
        tag: 'Counterfeited Two Pair (Q2 on KK772)',
        pot: 85,
        buttonPlayer: 'B',
        playerA: { label: 'Player A', seat: 'SB', cards: ['Qc', '2d'], handName: 'Two Pair (Kings & Sevens, Q Kicker)' },
        playerB: { label: 'Player B', seat: 'BTN', cards: ['Ad', '3c'], handName: 'Two Pair (Kings & Sevens, A Kicker)' },
        board: ['Ks', 'Kh', '7d', '7c', '2s'],
        winner: 'B',
        winningCards: ['Ks', 'Kh', '7d', '7c', 'Ad'],
        explanation:
            'Classic trap! You can NEVER have "Three Pair." Player A\'s pair of 2s is completely counterfeited by the higher Kings and Sevens on the board. Both players play KK-77, and Player B\'s Ace kicker beats Player A\'s Queen.',
    },
    {
        id: 'counterfeited-pocket-pair',
        category: 'edge',
        tag: 'Counterfeited Pocket Pair',
        pot: 95,
        buttonPlayer: 'A',
        playerA: { label: 'Player A', seat: 'BTN', cards: ['6h', '6d'], handName: 'Two Pair (Jacks & Nines, 6 Kicker)' },
        playerB: { label: 'Player B', seat: 'BB', cards: ['Ac', '2h'], handName: 'Two Pair (Jacks & Nines, A Kicker)' },
        board: ['Js', 'Jh', '9d', '9c', '4s'],
        winner: 'B',
        winningCards: ['Js', 'Jh', '9d', '9c', 'Ac'],
        explanation:
            'Because the board already contains two higher pairs (Jacks and Nines), Player A\'s pocket Sixes are counterfeited - only one 6 can be used as a 5th-card kicker, losing to Player B\'s Ace.',
    },
    {
        id: 'set-vs-two-pair',
        category: 'rankings',
        tag: 'Set vs Top Two Pair',
        pot: 140,
        buttonPlayer: 'B',
        playerA: { label: 'Player A', seat: 'CO', cards: ['Ah', 'Js'], handName: 'Two Pair (Aces & Jacks)' },
        playerB: { label: 'Player B', seat: 'BTN', cards: ['7h', '7d'], handName: 'Three of a Kind (Set of Sevens)' },
        board: ['Ac', 'Jd', '7s', '4h', '2c'],
        winner: 'B',
        winningCards: ['7h', '7d', '7s', 'Ac', 'Jd'],
        explanation:
            'A "Set" (pocket pair matching one board card) makes Three of a Kind, which always beats Two Pair - even Top Two Pair (Aces and Jacks).',
    },
    {
        id: 'two-pair-top-pair',
        category: 'rankings',
        tag: 'Two Pair - Highest Pair Wins',
        pot: 60,
        buttonPlayer: 'A',
        playerA: { label: 'Player A', seat: 'BTN', cards: ['Qh', '3s'], handName: 'Two Pair (Queens & Threes)' },
        playerB: { label: 'Player B', seat: 'SB', cards: ['8s', '5s'], handName: 'Two Pair (Eights & Fives)' },
        board: ['Qs', '8d', '5c', '3h', '2d'],
        winner: 'A',
        winningCards: ['Qs', 'Qh', '3s', '3h', '8d'],
        explanation:
            'When comparing Two Pair vs Two Pair, compare the TOP pair first. Queens and Threes beat Eights and Fives because Queens outrank Eights.',
    },
    {
        id: 'one-pair-kicker',
        category: 'rankings',
        tag: 'One Pair Kicker Battle',
        pot: 50,
        buttonPlayer: 'B',
        playerA: { label: 'Player A', seat: 'BB', cards: ['Ah', 'Kd'], handName: 'Pair of Aces, King Kicker' },
        playerB: { label: 'Player B', seat: 'BTN', cards: ['Ac', 'Qs'], handName: 'Pair of Aces, Queen Kicker' },
        board: ['As', '8d', '6c', '3h', '2s'],
        winner: 'A',
        winningCards: ['As', 'Ah', 'Kd', '8d', '6c'],
        explanation:
            'Both players pair the Ace on the board. The best 5-card hand compares kickers in descending order: A-A-K-8-6 beats A-A-Q-8-6.',
    },
    {
        id: 'shared-kicker-chop',
        category: 'split',
        tag: 'Board Kickers Force a Chop!',
        pot: 25,
        buttonPlayer: 'A',
        oddChipWinner: 'B',
        playerA: { label: 'Player A', seat: 'BTN', cards: ['Ah', '7d'], handName: 'Pair of Aces (K-Q-9 Kickers)' },
        playerB: { label: 'Player B', seat: 'SB', cards: ['Ac', '5s'], handName: 'Pair of Aces (K-Q-9 Kickers)' },
        board: ['As', 'Kd', 'Qc', '9h', '4s'],
        winner: 'SPLIT',
        winningCards: ['As', 'Ah', 'Ac', 'Kd', 'Qc', '9h'],
        explanation:
            'Neither Player A\'s 7 nor Player B\'s 5 makes the top 5 cards! Both players have A-A-K-Q-9 using the three high board kickers, resulting in an exact Split Pot.',
        oddChipExplanation:
            'Under the Odd-Chip Rule, any indivisible extra chip goes to the player closest to the LEFT of the Dealer Button (the Small Blind, Player B). Player B receives 13 Chips and Player A receives 12 Chips.',
    },
    {
        id: 'play-the-board',
        category: 'split',
        tag: 'Playing the Board + Odd-Chip Rule',
        pot: 45,
        buttonPlayer: 'B',
        oddChipWinner: 'A',
        playerA: { label: 'Player A', seat: 'SB', cards: ['7c', '2d'], handName: 'Broadway Straight (Board)' },
        playerB: { label: 'Player B', seat: 'BTN', cards: ['8s', '8c'], handName: 'Broadway Straight (Board)' },
        board: ['As', 'Kd', 'Qc', 'Jh', 'Ts'],
        winner: 'SPLIT',
        winningCards: ['As', 'Kd', 'Qc', 'Jh', 'Ts'],
        explanation:
            'Both players "play the board" - using zero hole cards because the five community cards form an Ace-high Broadway Straight that neither player can improve.',
        oddChipExplanation:
            'With a 45-Chip pot (22 Chips each + 1 odd chip), Player A sits in the Small Blind (first seat clockwise/left of the Dealer Button) and takes the odd chip: 23 Chips to Player A, 22 Chips to Player B.',
    },
    {
        id: 'suits-never-break-ties',
        category: 'split',
        tag: 'Do Suits Break Ties?',
        pot: 31,
        buttonPlayer: 'A',
        oddChipWinner: 'B',
        playerA: { label: 'Player A', seat: 'BTN', cards: ['As', 'Ks'], handName: 'Ace-King High (Spades)' },
        playerB: { label: 'Player B', seat: 'BB', cards: ['Ac', 'Kd'], handName: 'Ace-King High (Clubs/Diamonds)' },
        board: ['9s', '7d', '5c', '3h', '2s'],
        winner: 'SPLIT',
        winningCards: ['As', 'Ks', 'Ac', 'Kd', '9s', '7d', '5c'],
        explanation:
            'Suits NEVER break ties in Texas Hold\'em! Spades do NOT outrank clubs or diamonds. Both players make the exact same Ace-King-9-7-5 High Card hand and split the pot.',
        oddChipExplanation:
            'The pot is 31 Chips (15 Chips each + 1 odd chip). Player B (BB) sits first to the left of the Dealer Button (Player A), so Player B gets 16 Chips and Player A gets 15 Chips.',
    },
    {
        id: 'high-card-fifth-kicker',
        category: 'rankings',
        tag: 'High Card - Fourth Card Decides It',
        pot: 40,
        buttonPlayer: 'A',
        playerA: { label: 'Player A', seat: 'BTN', cards: ['Ah', '9c'], handName: 'Ace-High (A-K-J-9-8)' },
        playerB: { label: 'Player B', seat: 'SB', cards: ['Ad', '7s'], handName: 'Ace-High (A-K-J-8-7)' },
        board: ['Ks', 'Jd', '8c', '5h', '2s'],
        winner: 'A',
        winningCards: ['Ah', 'Ks', 'Jd', '9c', '8c'],
        explanation:
            'Nobody made a pair, so all 5 cards count! Comparing from top to bottom: A-K-J tie, then Player A\'s 9 beats Player B\'s 8 as the 4th card (A-K-J-9-8 vs A-K-J-8-7).',
    },
    {
        id: 'board-flush-split',
        category: 'split',
        tag: 'Board Flush Chop (Tiny Diamond Trap)',
        pot: 55,
        buttonPlayer: 'B',
        oddChipWinner: 'A',
        playerA: { label: 'Player A', seat: 'SB', cards: ['2d', 'Qs'], handName: 'Ace-High Flush (Plays Board)' },
        playerB: { label: 'Player B', seat: 'BTN', cards: ['Ac', 'Kc'], handName: 'Ace-High Flush (Plays Board)' },
        board: ['Ad', 'Kd', '9d', '6d', '3d'],
        winner: 'SPLIT',
        winningCards: ['Ad', 'Kd', '9d', '6d', '3d'],
        explanation:
            'The board holds five diamonds (A-K-9-6-3). Player A\'s 2♦ is LOWER than every diamond on the board, so it cannot improve the 5-card flush! Both players play the board and chop.',
        oddChipExplanation:
            'For the 55-Chip pot (27 Chips each + 1 odd chip), Player A sits in the Small Blind (immediately left of the Button) and receives the extra 1 Chip (28 vs 27 Chips).',
    },
    {
        id: 'board-flush-upgrade',
        category: 'edge',
        tag: 'Upgrading a Board Flush',
        pot: 130,
        buttonPlayer: 'A',
        playerA: { label: 'Player A', seat: 'BTN', cards: ['As', 'Ah'], handName: 'King-High Flush (Board: K-T-8-5-2)' },
        playerB: { label: 'Player B', seat: 'BB', cards: ['7c', '3d'], handName: 'King-High Flush (Upgraded: K-T-8-7-5)' },
        board: ['Kc', 'Tc', '8c', '5c', '2c'],
        winner: 'B',
        winningCards: ['Kc', 'Tc', '8c', '7c', '5c'],
        explanation:
            'Pocket Aces do not beat a Flush, so Player A plays the King-high board flush (K-T-8-5-2). Player B\'s 7♣ replaces the 2♣ on the board to make K-T-8-7-5 - beating Player A\'s K-T-8-5-2!',
    },
    {
        id: 'fh-board-chop',
        category: 'split',
        tag: 'Full House on Board - Does Ace Play?',
        pot: 37,
        buttonPlayer: 'A',
        oddChipWinner: 'B',
        playerA: { label: 'Player A', seat: 'BTN', cards: ['Ad', '4h'], handName: 'Tens full of Sixes (Board)' },
        playerB: { label: 'Player B', seat: 'SB', cards: ['9c', '8d'], handName: 'Tens full of Sixes (Board)' },
        board: ['Ts', 'Th', 'Td', '6c', '6s'],
        winner: 'SPLIT',
        winningCards: ['Ts', 'Th', 'Td', '6c', '6s'],
        explanation:
            'The board makes tens full of sixes. Neither player can add a kicker. A ten or two sixes in hand would make quads. A pocket pair above sixes would also improve on the board.',
        oddChipExplanation:
            'The 37-Chip pot splits 18 Chips each with 1 odd chip. Player B (SB) is first to the left of the Dealer Button (Player A), so Player B wins 19 Chips and Player A wins 18 Chips.',
    },
    {
        id: 'two-pair-second-pair-tiebreaker',
        category: 'edge',
        tag: 'Two Pair Tiebreaker - Second Pair Decides',
        pot: 115,
        buttonPlayer: 'B',
        playerA: { label: 'Player A', seat: 'SB', cards: ['Kh', '9d'], handName: 'Two Pair (Kings & Nines, Queen Kicker)' },
        playerB: { label: 'Player B', seat: 'BTN', cards: ['Kd', 'Ts'], handName: 'Two Pair (Kings & Tens, Queen Kicker)' },
        board: ['Ks', 'Tc', '9s', 'Qc', '3h'],
        winner: 'B',
        winningCards: ['Ks', 'Kd', 'Ts', 'Tc', 'Qc'],
        explanation:
            'Both players share the exact same top pair (Kings), so the SECOND pair decides the showdown. Player B\'s Kings and Tens outrank Player A\'s Kings and Nines.',
    },
    {
        id: 'steel-wheel-vs-nut-flush',
        category: 'rankings',
        tag: 'Steel Wheel Straight Flush vs Ace-High Flush',
        pot: 210,
        buttonPlayer: 'A',
        playerA: { label: 'Player A', seat: 'BTN', cards: ['5d', '2d'], handName: 'Five-High "Steel Wheel" Straight Flush' },
        playerB: { label: 'Player B', seat: 'BB', cards: ['Kd', 'Jd'], handName: 'Ace-High Flush (Diamonds)' },
        board: ['Ad', '4d', '3d', '9c', '8s'],
        winner: 'A',
        winningCards: ['5d', '4d', '3d', '2d', 'Ad'],
        explanation:
            'An Ace plays low in a Straight Flush too! Player A combines 5d-2d with Ad-4d-3d on board for a Five-High "Steel Wheel" Straight Flush, crushing Player B\'s Ace-King High Flush.',
    },
];

const parseCardCode = (code) => ({
    rank: code[0],
    suit: code[1],
});

// ============================================================================
// EXACT 7-CARD TEXAS HOLD'EM HAND EVALUATOR & 52-CARD LIVE DECK DEALER
// ============================================================================

const DECK_RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
const DECK_SUITS = ['s', 'h', 'd', 'c'];

const RANK_VAL = {
    '2': 2,
    '3': 3,
    '4': 4,
    '5': 5,
    '6': 6,
    '7': 7,
    '8': 8,
    '9': 9,
    T: 10,
    J: 11,
    Q: 12,
    K: 13,
    A: 14,
};

const VAL_NAME = {
    2: 'Two',
    3: 'Three',
    4: 'Four',
    5: 'Five',
    6: 'Six',
    7: 'Seven',
    8: 'Eight',
    9: 'Nine',
    10: 'Ten',
    11: 'Jack',
    12: 'Queen',
    13: 'King',
    14: 'Ace',
};

const VAL_PLURAL = {
    2: 'Twos',
    3: 'Threes',
    4: 'Fours',
    5: 'Fives',
    6: 'Sixes',
    7: 'Sevens',
    8: 'Eights',
    9: 'Nines',
    10: 'Tens',
    11: 'Jacks',
    12: 'Queens',
    13: 'Kings',
    14: 'Aces',
};

function compareScoreVectors(a, b) {
    const len = Math.max(a.length, b.length);
    for (let i = 0; i < len; i += 1) {
        const diff = (a[i] || 0) - (b[i] || 0);
        if (diff !== 0) return diff;
    }
    return 0;
}

function getStraightHighFromFive(uniqueDescVals) {
    if (uniqueDescVals.length !== 5) return 0;
    if (uniqueDescVals[0] - uniqueDescVals[4] === 4) {
        return uniqueDescVals[0];
    }
    if (
        uniqueDescVals[0] === 14 &&
        uniqueDescVals[1] === 5 &&
        uniqueDescVals[2] === 4 &&
        uniqueDescVals[3] === 3 &&
        uniqueDescVals[4] === 2
    ) {
        return 5;
    }
    return 0;
}

function evaluateFiveCardCodes(codes) {
    const vals = codes.map((c) => RANK_VAL[c[0]]).sort((a, b) => b - a);
    const suits = codes.map((c) => c[1]);
    const isFlush = suits.every((s) => s === suits[0]);

    const counts = {};
    for (let i = 0; i < vals.length; i += 1) {
        counts[vals[i]] = (counts[vals[i]] || 0) + 1;
    }
    const groups = Object.entries(counts)
        .map(([v, cnt]) => ({ val: Number(v), cnt }))
        .sort((a, b) => (b.cnt !== a.cnt ? b.cnt - a.cnt : b.val - a.val));

    const uniqueDesc = Array.from(new Set(vals)).sort((a, b) => b - a);
    const straightHigh = getStraightHighFromFive(uniqueDesc);

    if (isFlush && straightHigh > 0) {
        if (straightHigh === 14) {
            return {
                category: 9,
                score: [9, 14],
                name: 'Royal Flush',
                cards: codes,
            };
        }
        return {
            category: 8,
            score: [8, straightHigh],
            name:
                straightHigh === 5
                    ? 'Five-High Wheel Straight Flush'
                    : `${VAL_NAME[straightHigh]}-High Straight Flush`,
            cards: codes,
        };
    }

    if (groups[0].cnt === 4) {
        return {
            category: 7,
            score: [7, groups[0].val, groups[1].val],
            name: `Four Of A Kind (${VAL_PLURAL[groups[0].val]}, ${VAL_NAME[groups[1].val]} Kicker)`,
            cards: codes,
        };
    }

    if (groups[0].cnt === 3 && groups[1].cnt === 2) {
        return {
            category: 6,
            score: [6, groups[0].val, groups[1].val],
            name: `Full House (${VAL_PLURAL[groups[0].val]} Full Of ${VAL_PLURAL[groups[1].val]})`,
            cards: codes,
        };
    }

    if (isFlush) {
        return {
            category: 5,
            score: [5, ...vals],
            name: `${VAL_NAME[vals[0]]}-High Flush (${vals.map(value => VAL_NAME[value]).join('-')})`,
            cards: codes,
        };
    }

    if (straightHigh > 0) {
        return {
            category: 4,
            score: [4, straightHigh],
            name:
                straightHigh === 5
                    ? 'Five-High Wheel Straight (A-2-3-4-5)'
                    : `${VAL_NAME[straightHigh]}-High Straight`,
            cards: codes,
        };
    }

    if (groups[0].cnt === 3) {
        const k1 = groups[1].val;
        const k2 = groups[2].val;
        return {
            category: 3,
            score: [3, groups[0].val, k1, k2],
            name: `Three Of A Kind (${VAL_PLURAL[groups[0].val]}, ${VAL_NAME[k1]}-${VAL_NAME[k2]} Kickers)`,
            cards: codes,
        };
    }

    if (groups[0].cnt === 2 && groups[1].cnt === 2) {
        return {
            category: 2,
            score: [2, groups[0].val, groups[1].val, groups[2].val],
            name: `Two Pair (${VAL_PLURAL[groups[0].val]} & ${VAL_PLURAL[groups[1].val]}, ${VAL_NAME[groups[2].val]} Kicker)`,
            cards: codes,
        };
    }

    if (groups[0].cnt === 2) {
        const k1 = groups[1].val;
        const k2 = groups[2].val;
        const k3 = groups[3].val;
        return {
            category: 1,
            score: [1, groups[0].val, k1, k2, k3],
            name: `Pair Of ${VAL_PLURAL[groups[0].val]} (${VAL_NAME[k1]}-${VAL_NAME[k2]}-${VAL_NAME[k3]} Kickers)`,
            cards: codes,
        };
    }

    return {
        category: 0,
        score: [0, ...vals],
        name: `${VAL_NAME[vals[0]]}-High (${vals.map(value => VAL_NAME[value]).join('-')})`,
        cards: codes,
    };
}

function evaluateBestSevenCardHand(holeCodes, boardCodes) {
    const seven = [...holeCodes, ...boardCodes];
    let best = null;
    for (let a = 0; a < 3; a += 1) {
        for (let b = a + 1; b < 4; b += 1) {
            for (let c = b + 1; c < 5; c += 1) {
                for (let d = c + 1; d < 6; d += 1) {
                    for (let e = d + 1; e < 7; e += 1) {
                        const evalFive = evaluateFiveCardCodes([
                            seven[a],
                            seven[b],
                            seven[c],
                            seven[d],
                            seven[e],
                        ]);
                        if (!best || compareScoreVectors(evalFive.score, best.score) > 0) {
                            best = evalFive;
                        }
                    }
                }
            }
        }
    }
    return best;
}

function createMulberry32(seed) {
    let t = seed >>> 0;
    return () => {
        t += 0x6d2b79f5;
        let r = Math.imul(t ^ (t >>> 15), 1 | t);
        r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
        return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
}

function dealLiveShowdownHand(rngFn, handNumber) {
    const deck = [];
    for (let r = 0; r < DECK_RANKS.length; r += 1) {
        for (let s = 0; s < DECK_SUITS.length; s += 1) {
            deck.push(`${DECK_RANKS[r]}${DECK_SUITS[s]}`);
        }
    }
    // Fisher-Yates partial shuffle for 9 unique cards
    for (let i = deck.length - 1; i >= deck.length - 9; i -= 1) {
        const j = Math.floor(rngFn() * (i + 1));
        const tmp = deck[i];
        deck[i] = deck[j];
        deck[j] = tmp;
    }
    const dealt = deck.slice(deck.length - 9);
    const heroCards = [dealt[0], dealt[1]];
    const villainCards = [dealt[2], dealt[3]];
    const board = dealt.slice(4, 9);

    const heroEval = evaluateBestSevenCardHand(heroCards, board);
    const villainEval = evaluateBestSevenCardHand(villainCards, board);
    const cmp = compareScoreVectors(heroEval.score, villainEval.score);

    const winner = cmp > 0 ? 'hero' : cmp < 0 ? 'villain' : 'split';
    const pot = (Math.floor(rngFn() * 18) + 4) * 10;
    const heroIsBtn = rngFn() >= 0.5;

    let explanation = '';
    if (winner === 'hero') {
        explanation = `Hero wins the ${pot}-Chip pot! Hero's best 5-card hand is ${heroEval.name}, beating Villain's ${villainEval.name}.`;
    } else if (winner === 'villain') {
        explanation = `Villain wins the ${pot}-Chip pot! Villain's best 5-card hand is ${villainEval.name}, beating Hero's ${heroEval.name}.`;
    } else {
        explanation = `Both players have ${heroEval.name}. Their best five cards tie in rank, so each gets ${pot / 2} chips.`;
    }

    const winningCards =
        winner === 'hero'
            ? heroEval.cards
            : winner === 'villain'
            ? villainEval.cards
            : Array.from(new Set([...heroEval.cards, ...villainEval.cards]));

    return {
        id: `live-${handNumber}-${dealt.join('')}`,
        tag: `Live 52-Card Deal #${handNumber}`,
        pot,
        buttonPlayer: heroIsBtn ? 'hero' : 'villain',
        playerA: {
            label: 'Hero',
            seat: heroIsBtn ? 'BTN' : 'BB',
            cards: heroCards,
            handName: heroEval.name,
        },
        playerB: {
            label: 'Villain',
            seat: heroIsBtn ? 'BB' : 'BTN',
            cards: villainCards,
            handName: villainEval.name,
        },
        board,
        winner,
        winningCards,
        explanation,
    };
}

const PERSONAL_BEST_STORAGE_KEY = 'sp-academy-showdown-endless-best';

const FILTER_OPTIONS = [
    { id: 'all', label: 'All 25 Hands' },
    { id: 'rankings', label: 'Hand Rankings' },
    { id: 'edge', label: 'Kicker & Traps' },
    { id: 'split', label: 'Split & Odd-Chip' },
];

const ROUND_TARGET = 5;

export function ShowdownJudgeLab({ onComplete, soundEnabled = true, scoreOwner = null }) {
    const haptic = useHaptics();
    const arenaTheme = useClubArenaTableTheme();
    const [prefs] = useAcademyPrefs();
    const resolvedDeckStyle = resolveAcademyDeckStyle(prefs);
    const [labMode, setLabMode] = useState('curated'); // 'curated' | 'endless'
    const [filter, setFilter] = useState('all');
    const [index, setIndex] = useState(0);
    const [choice, setChoice] = useState(null);
    const [oddChipChoice, setOddChipChoice] = useState(null);
    const [score, setScore] = useState(0);
    const [answered, setAnswered] = useState(0);
    const [streak, setStreak] = useState(0);
    const [bestStreak, setBestStreak] = useState(0);
    const [localSound, setLocalSound] = useState(soundEnabled);
    const completedRef = useRef(false);

    // Endless Live Deck state
    const rngRef = useRef(createMulberry32(Math.floor(Date.now() % 1000000) || 424242));
    const [duelSeed, setDuelSeed] = useState(() => Math.floor(100000 + Math.random() * 899999));
    const [endlessHandNum, setEndlessHandNum] = useState(1);
    const [liveHand, setLiveHand] = useState(() => dealLiveShowdownHand(rngRef.current, 1));
    const [endlessChoice, setEndlessChoice] = useState(null);
    const [endlessScore, setEndlessScore] = useState(0);
    const [endlessAnswered, setEndlessAnswered] = useState(0);
    const [endlessStreak, setEndlessStreak] = useState(0);
    const [endlessBestStreak, setEndlessBestStreak] = useState(0);
    const [personalBestStreak, setPersonalBestStreak] = useState(0);
    const [duelCopied, setDuelCopied] = useState(false);
    const lastPersistedEndlessRef = useRef(0);

    useEffect(() => {
        setLocalSound(soundEnabled);
    }, [soundEnabled]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        try {
            const savedBest = Number(localStorage.getItem(labBestKey(PERSONAL_BEST_STORAGE_KEY, scoreOwner)) || 0);
            if (Number.isFinite(savedBest) && savedBest > 0) {
                setPersonalBestStreak(savedBest);
            }
            const params = new URLSearchParams(window.location.search);
            if (params.get('challenge') === 'showdown' && params.get('seed')) {
                const parsedSeed = Number(params.get('seed')) || 424242;
                setDuelSeed(parsedSeed);
                rngRef.current = createMulberry32(parsedSeed);
                setLabMode('endless');
                setEndlessHandNum(1);
                setLiveHand(dealLiveShowdownHand(rngRef.current, 1));
                setEndlessChoice(null);
            }
        } catch (_) {
            // Ignore storage/URL errors
        }
    }, []);

    const persistCuratedRunAndComplete = useCallback((correctCount, totalCount, bestStreak) =>
      reportAcademyLabRun(onComplete, {
        labId: 'showdown-judge', mode: 'curated', correctCount, totalCount, bestStreak, completed: true,
      }), [onComplete]);

    const persistEndlessRun = useCallback((correctCount, totalCount, bestStreak, completed = false) => {
      if (totalCount < 5 || totalCount === lastPersistedEndlessRef.current) return;
      lastPersistedEndlessRef.current = totalCount;
      return reportAcademyLabRun(onComplete, {
        labId: 'showdown-judge', mode: 'endless_live_deck', correctCount, totalCount, bestStreak, metadata: { duelSeed }, completed,
      });
    }, [onComplete, duelSeed]);

    const filteredPuzzles = useMemo(() => {
        if (filter === 'all') return PUZZLES;
        return PUZZLES.filter((p) => p.category === filter);
    }, [filter]);

    const curatedPuzzle = filteredPuzzles[index % filteredPuzzles.length];
    const isEndless = labMode === 'endless';
    const puzzle = isEndless ? liveHand : curatedPuzzle;
    const activeChoice = isEndless ? endlessChoice : choice;
    const activeScore = isEndless ? endlessScore : score;
    const activeAnswered = isEndless ? endlessAnswered : answered;
    const activeStreak = isEndless ? endlessStreak : streak;
    const activeBestStreak = isEndless ? endlessBestStreak : bestStreak;

    const playSfx = useCallback(
        (name) => {
            if (!localSound) return;
            try {
                trainingSounds.play(name);
            } catch (_) {
                // Ignore audio errors when context is blocked
            }
        },
        [localSound]
    );

    const handleFilterChange = (nextFilter) => {
        haptic('light');
        setFilter(nextFilter);
        setIndex(0);
        setChoice(null);
        setOddChipChoice(null);
    };

    const handleSelectWinner = (selected) => {
        if (activeChoice !== null) return;
        const isCorrect = selected === puzzle.winner;

        if (isEndless) {
            setEndlessChoice(selected);
            const nextAnswered = endlessAnswered + 1;
            const nextScore = isCorrect ? endlessScore + 1 : endlessScore;
            setEndlessAnswered(nextAnswered);
            setEndlessScore(nextScore);

            let nextBest = endlessBestStreak;
            if (isCorrect) {
                const nextStreak = endlessStreak + 1;
                setEndlessStreak(nextStreak);
                nextBest = Math.max(endlessBestStreak, nextStreak);
                setEndlessBestStreak(nextBest);
                if (nextBest > personalBestStreak) {
                    setPersonalBestStreak(nextBest);
                    try {
                        if ((getAuthUser()?.id || null) === scoreOwner) {
                          localStorage.setItem(labBestKey(PERSONAL_BEST_STORAGE_KEY, scoreOwner), String(nextBest));
                        }
                    } catch (_) {}
                }
                haptic('success');
                playSfx(nextStreak >= 3 ? 'streak' : 'correct');
            } else {
                setEndlessStreak(0);
                haptic('medium');
                playSfx('incorrect');
            }

            if (nextAnswered >= ROUND_TARGET && !completedRef.current) {
                completedRef.current = true;
                playSfx('mastery');
                persistEndlessRun(nextScore, nextAnswered, nextBest, true);
            } else if (nextAnswered >= ROUND_TARGET && nextAnswered % 5 === 0) {
                persistEndlessRun(nextScore, nextAnswered, nextBest);
            }
            return;
        }

        setChoice(selected);
        const nextAnswered = answered + 1;
        const nextScore = isCorrect ? score + 1 : score;
        const nextStreak = isCorrect ? streak + 1 : 0;
        const nextBest = Math.max(bestStreak, nextStreak);
        setAnswered(nextAnswered);
        setScore(nextScore);
        setStreak(nextStreak);
        setBestStreak(nextBest);

        if (isCorrect) {
            haptic('success');
            playSfx(nextStreak >= 3 ? 'streak' : 'correct');
        } else {
            haptic('medium');
            playSfx('incorrect');
        }

        if (nextAnswered >= ROUND_TARGET && !completedRef.current) {
            completedRef.current = true;
            playSfx('mastery');
            persistCuratedRunAndComplete(nextScore, nextAnswered, nextBest);
        }
    };

    const handleOddChipSelect = (playerKey) => {
        if (oddChipChoice !== null) return;
        setOddChipChoice(playerKey);
        const isCorrect = playerKey === puzzle.oddChipWinner;
        if (isCorrect) {
            haptic('success');
            playSfx('correct');
        } else {
            haptic('medium');
            playSfx('incorrect');
        }
    };

    const handleNext = () => {
        haptic('light');
        playSfx('deal');
        if (isEndless) {
            const nextNum = endlessHandNum + 1;
            setEndlessHandNum(nextNum);
            setEndlessChoice(null);
            setLiveHand(dealLiveShowdownHand(rngRef.current, nextNum));
            return;
        }
        setChoice(null);
        setOddChipChoice(null);
        setIndex((prev) => (prev + 1) % filteredPuzzles.length);
    };

    const handleReset = () => {
        haptic('light');
        if (isEndless) {
            if (endlessAnswered >= 5) {
                persistEndlessRun(endlessScore, endlessAnswered, endlessBestStreak);
            }
            const freshSeed = Math.floor(100000 + Math.random() * 899999);
            setDuelSeed(freshSeed);
            rngRef.current = createMulberry32(freshSeed);
            lastPersistedEndlessRef.current = 0;
            completedRef.current = false;
            setEndlessHandNum(1);
            setLiveHand(dealLiveShowdownHand(rngRef.current, 1));
            setEndlessChoice(null);
            setEndlessScore(0);
            setEndlessAnswered(0);
            setEndlessStreak(0);
            setEndlessBestStreak(0);
            return;
        }
        completedRef.current = false;
        setIndex(0);
        setChoice(null);
        setOddChipChoice(null);
        setScore(0);
        setAnswered(0);
        setStreak(0);
        setBestStreak(0);
    };

    const [manualLink, setManualLink] = useState('');
    const handleCopyDuelLink = async () => {
        haptic('light');
        const nextSeed = duelSeed || Math.floor(100000 + Math.random() * 899999);
        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://smarter.poker';
        const url = `${origin}/hub/training/academy?challenge=showdown&seed=${nextSeed}`;
        const copied = await copyLabText(url);
        setManualLink(copied ? '' : url);
        setDuelCopied(copied);
        setTimeout(() => setDuelCopied(false), 3000);
    };

    const isRevealed = activeChoice !== null;
    const isCorrectAnswer = activeChoice === puzzle.winner;
    const needsOddChipFollowUp =
        !isEndless && isRevealed && puzzle.winner === 'SPLIT' && Boolean(puzzle.oddChipWinner);
    const winningSet = useMemo(() => new Set(puzzle.winningCards), [puzzle]);
    const accuracy = activeAnswered > 0 ? Math.round((activeScore / activeAnswered) * 100) : 0;

    const isSplitWinner = puzzle.winner === 'SPLIT' || puzzle.winner === 'split';

    const keyHandlerRef = useRef(null);
    keyHandlerRef.current = (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (
            e.target &&
            (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable)
        ) {
            return;
        }
        if (!isRevealed) {
            if (e.key === '1') {
                e.preventDefault();
                handleSelectWinner(isEndless ? 'hero' : 'A');
            } else if (e.key === '2') {
                e.preventDefault();
                handleSelectWinner(isEndless ? 'villain' : 'B');
            } else if (e.key === '3') {
                e.preventDefault();
                handleSelectWinner(isEndless ? 'split' : 'SPLIT');
            }
        } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
            e.preventDefault();
            handleNext();
        }
    };

    useEffect(() => {
        const onKeyDown = (e) => keyHandlerRef.current?.(e);
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    const isCardHighlighted = (code, owner) => {
        if (!isRevealed) return false;
        if (isSplitWinner) {
            return winningSet.has(code);
        }
        if (owner === 'board') return winningSet.has(code);
        return owner === puzzle.winner && winningSet.has(code);
    };

    const isCardDimmed = (code, owner) => {
        if (!isRevealed) return false;
        if (isSplitWinner) {
            return !winningSet.has(code);
        }
        if (owner !== 'board' && owner !== puzzle.winner) return true;
        return !winningSet.has(code);
    };

    return (
        <section className="sj-lab" aria-label="Showdown Judge Arena">
            <style dangerouslySetInnerHTML={{ __html: `
                .sj-lab {
                    box-sizing: border-box;
                    width: 100%;
                    max-width: 100%;
                    overflow-x: hidden;
                    background: var(--sp-bg, #0B1220);
                    color: var(--sp-text-primary, #F1F5F9);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 8px;
                    padding: 16px;
                    font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                }
                .sj-lab *, .sj-lab *::before, .sj-lab *::after {
                    box-sizing: border-box;
                }
                .sj-lab button:focus-visible {
                    outline: 3px solid var(--sp-accent-cyan, #00D4FF);
                    outline-offset: 2px;
                }
                .sj-header {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                    gap: 12px;
                    margin-bottom: 14px;
                }
                .sj-title-group {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                }
                .sj-icon-badge {
                    width: 40px;
                    height: 40px;
                    border-radius: 8px;
                    background: rgba(0, 212, 255, 0.14);
                    border: 1px solid rgba(0, 212, 255, 0.35);
                    color: var(--sp-accent-cyan, #00D4FF);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .sj-title {
                    margin: 0;
                    font-size: 1.05rem;
                    font-weight: 700;
                    letter-spacing: -0.01em;
                }
                .sj-subtitle {
                    margin: 2px 0 0;
                    font-size: var(--academy-copy, 1.125rem);
                    color: var(--sp-text-tertiary, #94A3B8);
                }
                .sj-stats-bar {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    gap: 8px;
                }
                .sj-stat-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    padding: 6px 10px;
                    border-radius: 6px;
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                    font-size: var(--academy-detail, 1rem);
                    font-weight: 600;
                    color: var(--sp-text-secondary, #CBD5E1);
                }
                .sj-icon-btn {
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
                    transition: background 0.15s ease, border-color 0.15s ease;
                }
                .sj-icon-btn:hover {
                    background: var(--sp-surface-2, #18233C);
                    border-color: var(--sp-accent-cyan, #00D4FF);
                    color: var(--sp-text-primary, #F1F5F9);
                }
                .sj-filters {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 8px;
                    margin-bottom: 14px;
                }
                .sj-filter-btn {
                    min-height: 44px;
                    padding: 8px 14px;
                    border-radius: 8px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: var(--sp-text-secondary, #CBD5E1);
                    font-size: var(--academy-detail, 1rem);
                    font-weight: 600;
                    cursor: pointer;
                    transition: all 0.15s ease;
                }
                .sj-filter-btn[aria-pressed="true"] {
                    background: rgba(0, 212, 255, 0.15);
                    border-color: var(--sp-accent-cyan, #00D4FF);
                    color: var(--sp-accent-cyan, #00D4FF);
                }
                .sj-progress-wrap {
                    margin-bottom: 14px;
                }
                .sj-progress-meta {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    font-size: var(--academy-detail, 1rem);
                    color: var(--sp-text-tertiary, #94A3B8);
                    margin-bottom: 6px;
                }
                .sj-progress-track {
                    height: 6px;
                    border-radius: 4px;
                    background: var(--sp-surface-2, #18233C);
                    overflow: hidden;
                }
                .sj-progress-fill {
                    height: 100%;
                    border-radius: 4px;
                    background: linear-gradient(90deg, #00D4FF, #38BDF8);
                    transition: width 0.25s ease;
                }
                .sj-complete-banner {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                    gap: 10px;
                    padding: 12px 14px;
                    margin-bottom: 14px;
                    border-radius: 8px;
                    background: rgba(125, 211, 252, 0.12);
                    border: 1px solid rgba(125, 211, 252, 0.4);
                    color: #7DD3FC;
                    font-size: var(--academy-detail, 1rem);
                    font-weight: 600;
                }
                .sj-felt {
                    background: radial-gradient(ellipse at center, #132A2E 0%, #0D1928 70%, #0A111D 100%);
                    border: 1px solid rgba(0, 212, 255, 0.24);
                    border-radius: 8px;
                    padding: 16px 12px;
                    margin-bottom: 14px;
                }
                .sj-felt-top {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                    gap: 8px;
                    margin-bottom: 14px;
                }
                .sj-tag {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    padding: 4px 10px;
                    border-radius: 6px;
                    background: rgba(0, 212, 255, 0.14);
                    border: 1px solid rgba(0, 212, 255, 0.35);
                    color: var(--sp-accent-cyan, #00D4FF);
                    font-size: var(--academy-detail, 1rem);
                    font-weight: 700;
                }
                .sj-pot-badge {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    padding: 4px 12px;
                    border-radius: 6px;
                    background: rgba(56, 189, 248, 0.14);
                    border: 1px solid rgba(56, 189, 248, 0.4);
                    color: #38BDF8;
                    font-size: var(--academy-detail, 1rem);
                    font-weight: 700;
                }
                .sj-board-section {
                    text-align: center;
                    margin-bottom: 18px;
                }
                .sj-section-label {
                    font-size: var(--academy-detail, 1rem);
                    text-transform: uppercase;
                    letter-spacing: 0.08em;
                    color: var(--sp-text-tertiary, #94A3B8);
                    margin-bottom: 8px;
                    font-weight: 700;
                }
                .sj-cards-row {
                    display: flex;
                    flex-wrap: wrap;
                    justify-content: center;
                    gap: 6px;
                }
                .sj-players-grid {
                    display: grid;
                    grid-template-columns: 1fr;
                    gap: 12px;
                }
                @media (min-width: 600px) {
                    .sj-players-grid {
                        grid-template-columns: 1fr 1fr;
                    }
                }
                .sj-player-box {
                    background: rgba(17, 26, 46, 0.82);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 8px;
                    padding: 12px;
                    text-align: center;
                    transition: border-color 0.2s ease, box-shadow 0.2s ease;
                }
                .sj-player-box.is-winner {
                    border-color: #7DD3FC;
                    box-shadow: 0 0 18px rgba(125, 211, 252, 0.2);
                }
                .sj-player-box.is-split {
                    border-color: #38BDF8;
                    box-shadow: 0 0 16px rgba(56, 189, 248, 0.16);
                }
                .sj-player-head {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 8px;
                    margin-bottom: 10px;
                }
                .sj-player-name {
                    font-size: var(--academy-detail, 1rem);
                    font-weight: 700;
                    color: var(--sp-text-primary, #F1F5F9);
                }
                .sj-seat-pills {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                }
                .sj-seat-chip {
                    font-size: .9375rem;
                    font-weight: 700;
                    padding: 2px 8px;
                    border-radius: 6px;
                    background: var(--sp-surface-2, #18233C);
                    border: 1px solid var(--sp-border, #283654);
                    color: var(--sp-text-secondary, #CBD5E1);
                }
                .sj-dealer-puck {
                    width: 22px;
                    height: 22px;
                    border-radius: 50%;
                    background: #38BDF8;
                    color: #0B1220;
                    font-size: .9375rem;
                    font-weight: 800;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    box-shadow: 0 0 8px rgba(56, 189, 248, 0.45);
                }
                .sj-hand-name {
                    margin-top: 10px;
                    font-size: var(--academy-copy, 1.125rem);
                    font-weight: 600;
                    color: var(--sp-accent-cyan, #00D4FF);
                    min-height: 20px;
                }
                .sj-actions {
                    display: grid;
                    grid-template-columns: 1fr;
                    gap: 10px;
                    margin-bottom: 14px;
                }
                @media (min-width: 520px) {
                    .sj-actions {
                        grid-template-columns: repeat(3, 1fr);
                    }
                }
                .sj-choice-btn {
                    min-height: 48px;
                    padding: 12px 14px;
                    border-radius: 8px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: var(--sp-text-primary, #F1F5F9);
                    font-size: var(--academy-copy, 1.125rem);
                    font-weight: 700;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    gap: 8px;
                    transition: all 0.15s ease;
                }
                .sj-choice-btn:hover:not(:disabled) {
                    border-color: var(--sp-accent-cyan, #00D4FF);
                    background: var(--sp-surface-2, #18233C);
                    transform: translateY(-1px);
                }
                .sj-choice-btn:disabled {
                    cursor: default;
                }
                .sj-choice-btn.correct {
                    background: rgba(125, 211, 252, 0.16);
                    border-color: #7DD3FC;
                    color: #7DD3FC;
                }
                .sj-choice-btn.wrong {
                    background: rgba(248, 113, 113, 0.16);
                    border-color: #F87171;
                    color: #F87171;
                }
                .sj-feedback {
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 8px;
                    padding: 14px;
                }
                .sj-feedback.ok {
                    border-color: rgba(125, 211, 252, 0.5);
                }
                .sj-feedback.bad {
                    border-color: rgba(248, 113, 113, 0.5);
                }
                .sj-feedback-head {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    font-size: var(--academy-copy, 1.125rem);
                    font-weight: 700;
                    margin-bottom: 8px;
                }
                .sj-feedback-body {
                    margin: 0;
                    font-size: var(--academy-copy, 1.125rem);
                    line-height: 1.55;
                    color: var(--sp-text-secondary, #CBD5E1);
                }
                .sj-oddchip-box {
                    margin-top: 12px;
                    padding: 12px;
                    border-radius: 8px;
                    background: rgba(56, 189, 248, 0.08);
                    border: 1px solid rgba(56, 189, 248, 0.35);
                }
                .sj-oddchip-title {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    font-size: var(--academy-detail, 1rem);
                    font-weight: 700;
                    color: #38BDF8;
                    margin: 0 0 8px;
                }
                .sj-oddchip-btns {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 8px;
                    margin-top: 8px;
                }
                .sj-footer-row {
                    display: flex;
                    justify-content: flex-end;
                    margin-top: 14px;
                }
                .sj-next-btn {
                    min-height: 46px;
                    padding: 10px 18px;
                    border-radius: 8px;
                    border: none;
                    background: linear-gradient(135deg, #00D4FF 0%, #0EA5E9 100%);
                    color: #07101D;
                    font-size: var(--academy-copy, 1.125rem);
                    font-weight: 800;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                }
                .sj-next-btn:hover {
                    filter: brightness(1.08);
                }
                .sj-mode-toggle {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: 8px;
                    margin-bottom: 12px;
                    padding: 4px;
                    border-radius: 8px;
                    background: #06101F;
                    border: 1px solid #283654;
                }
                .sj-mode-btn {
                    min-height: 44px;
                    padding: 8px 12px;
                    border-radius: 6px;
                    border: 1px solid transparent;
                    background: transparent;
                    color: #94A3B8;
                    font-size: 13px;
                    font-weight: 700;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    gap: 7px;
                    transition: all 0.15s ease;
                }
                .sj-mode-btn[aria-pressed="true"] {
                    background: rgba(0, 212, 255, 0.15);
                    border-color: #00D4FF;
                    color: #00D4FF;
                }
                .sj-duel-btn {
                    min-height: 44px;
                    padding: 8px 12px;
                    border-radius: 6px;
                    border: 1px solid rgba(56, 189, 248, 0.45);
                    background: rgba(56, 189, 248, 0.12);
                    color: #BAE6FD;
                    font-size: 12.5px;
                    font-weight: 700;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                }
                .sj-duel-btn.copied {
                    border-color: #7DD3FC;
                    background: rgba(125, 211, 252, 0.16);
                    color: #BAE6FD;
                }
                @media (prefers-reduced-motion: reduce) {
                    .sj-lab *, .sj-lab *::before, .sj-lab *::after {
                        transition: none !important;
                        animation: none !important;
                    }
                    .sj-choice-btn:hover:not(:disabled) {
                        transform: none !important;
                    }
                }
            ` }} />

            <div className="sj-header">
                <div className="sj-title-group">
                    <div className="sj-icon-badge" aria-hidden="true">
                        <Scale size={20} />
                    </div>
                    <div>
                        <h3 className="sj-title">Showdown Judge Arena</h3>
                        <p className="sj-subtitle">
                            Read The Best 5-Card Texas Hold'Em Hand And Call The Winner.
                        </p>
                    </div>
                </div>

                <div className="sj-stats-bar">
                    <span className="sj-stat-pill">
                        <Trophy size={14} color="#38BDF8" />
                        {activeScore}/{activeAnswered} ({accuracy}%)
                    </span>
                    <span className="sj-stat-pill">
                        <Flame size={14} color="#60A5FA" />
                        Streak {activeStreak}
                    </span>
                    {isEndless && personalBestStreak > 0 && (
                        <span className="sj-stat-pill">
                            <Award size={14} color="#7DD3FC" />
                            {scoreOwner ? 'Personal Best' : 'Device Best'} {personalBestStreak}
                        </span>
                    )}
                    <button
                        type="button"
                        className={`sj-duel-btn ${duelCopied ? 'copied' : ''}`}
                        onClick={handleCopyDuelLink}
                    >
                        {duelCopied ? <Check size={14} /> : <Share2 size={14} />}
                        <span aria-live="polite">{duelCopied ? 'Duel Link Copied!' : 'Challenge A Friend (5-Hand Duel)'}</span>
                    </button>
                {manualLink && (
                    <label role="status">
                        Copy This Challenge Link Manually
                        <input readOnly value={manualLink} onFocus={event => event.target.select()} />
                    </label>
                )}
                    <button
                        type="button"
                        className="sj-icon-btn"
                        onClick={() => setLocalSound((s) => !s)}
                        aria-label={localSound ? 'Mute sound effects' : 'Enable sound effects'}
                        title={localSound ? 'Sound On' : 'Sound Off'}
                    >
                        {localSound ? <Volume2 size={18} /> : <VolumeX size={18} />}
                    </button>
                    <button
                        type="button"
                        className="sj-icon-btn"
                        onClick={handleReset}
                        aria-label="Reset session"
                        title="Reset session"
                    >
                        <RotateCcw size={18} />
                    </button>
                </div>
            </div>

            <div className="sj-mode-toggle" role="group" aria-label="Showdown Judge Lab Mode">
                <button
                    type="button"
                    className="sj-mode-btn"
                    aria-pressed={!isEndless}
                    onClick={() => {
                        haptic('light');
                        setLabMode('curated');
                    }}
                >
                    <Layers size={15} />
                    <span>Curated Drills</span>
                </button>
                <button
                    type="button"
                    className="sj-mode-btn"
                    aria-pressed={isEndless}
                    onClick={() => {
                        haptic('light');
                        setLabMode('endless');
                    }}
                >
                    <InfinityIcon size={15} />
                    <span>Endless Live Deck</span>
                </button>
            </div>

            {!isEndless && (
                <div className="sj-filters" role="group" aria-label="Puzzle category filter">
                    {FILTER_OPTIONS.map((opt) => (
                        <button
                            key={opt.id}
                            type="button"
                            className="sj-filter-btn"
                            aria-pressed={filter === opt.id}
                            onClick={() => handleFilterChange(opt.id)}
                        >
                            {opt.label}
                        </button>
                    ))}
                </div>
            )}

            <div className="sj-progress-wrap">
                <div className="sj-progress-meta">
                    <span>
                        {isEndless
                            ? `Live Deal #${endlessHandNum} · 52-Card Deck Evaluator`
                            : `Hand ${(index % filteredPuzzles.length) + 1} Of ${filteredPuzzles.length}`}
                    </span>
                    <span>
                        {isEndless
                            ? `Milestone: ${countLabel(endlessAnswered, 'Hand')} · Best Streak: ${Math.max(activeBestStreak, personalBestStreak)}`
                            : `Round Goal: ${Math.min(answered, ROUND_TARGET)}/${countLabel(ROUND_TARGET, 'Hand')}${
                                  bestStreak > 1 ? ` · Best Streak: ${bestStreak}` : ''
                              }`}
                    </span>
                </div>
                <div className="sj-progress-track">
                    <div
                        className="sj-progress-fill"
                        style={{
                            width: `${Math.min(
                                100,
                                ((isEndless ? endlessAnswered % 5 || (endlessAnswered >= 5 ? 5 : 0) : answered) /
                                    ROUND_TARGET) *
                                    100
                            )}%`,
                        }}
                    />
                </div>
            </div>

            {activeAnswered >= ROUND_TARGET && (
                <div className="sj-complete-banner" role="status">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <Award size={18} />
                        {isEndless
                            ? `Five Hands Played · Sign In To Save Live Deck Results.`
                            : `5-Hand Showdown Round Complete! Keep Judging All ${countLabel(PUZZLES.length, 'Hand')} To Sharpen Your Eye.`}
                    </span>
                </div>
            )}

            <div
                className="sj-felt"
                style={{
                    background:
                        '#081829',
                }}
            >
                <div className="sj-felt-top">
                    <span className="sj-tag">
                        <Layers size={13} />
                        {isRevealed ? puzzle.tag : isEndless ? `Live 52-Card Deal #${endlessHandNum}` : 'Evaluate Best 5-Card Hand'}
                    </span>
                    <span className="sj-pot-badge">Pot: {puzzle.pot} Chips</span>
                </div>

                <AcademyHandDiagram hero={puzzle.playerA.cards} board={puzzle.board} opponentCards={puzzle.playerB.cards}
                    heroPosition={puzzle.playerA.seat} opponents={[puzzle.playerB.seat]}
                    fourColorDeck={prefs.fourColorDeck} colorBlindDeck={prefs.colorBlindDeck} deckStyle={resolvedDeckStyle} theme={arenaTheme} />
                <p>{puzzle.playerA.label} Is At The Bottom. {puzzle.playerB.label} Is Opposite.</p>
                {isRevealed && <details open>
                    <summary>Compare The Winning Five Cards</summary>
                <div className="sj-board-section">
                    <div className="sj-section-label">Community Board (5 Cards)</div>
                    <div className="sj-cards-row">
                        {puzzle.board.map((code) => {
                            const { rank, suit } = parseCardCode(code);
                            return (
                                <Card
                                    key={`${puzzle.id}-b-${code}`}
                                    rank={rank}
                                    suit={suit}
                                    size="small"
                                    animate="none"
                                    fourColorDeck={prefs.fourColorDeck}
                                    colorBlindDeck={prefs.colorBlindDeck}
                                    deckStyle={resolvedDeckStyle}
                                    cardBackUrl={arenaTheme?.cardBackUrl}
                                    highlighted={isCardHighlighted(code, 'board')}
                                    dimmed={isCardDimmed(code, 'board')}
                                />
                            );
                        })}
                    </div>
                </div>

                <div className="sj-players-grid">
                    {(isEndless ? ['hero', 'villain'] : ['A', 'B']).map((key, slotIdx) => {
                        const player = slotIdx === 0 ? puzzle.playerA : puzzle.playerB;
                        const isBtn = puzzle.buttonPlayer === key;
                        const isWin = isRevealed && puzzle.winner === key;
                        const isSplit = isRevealed && isSplitWinner;

                        return (
                            <div
                                key={key}
                                className={`sj-player-box ${isWin ? 'is-winner' : ''} ${isSplit ? 'is-split' : ''}`}
                            >
                                <div className="sj-player-head">
                                    <span className="sj-player-name">{player.label}</span>
                                    <div className="sj-seat-pills">
                                        <span className="sj-seat-chip">{player.seat}</span>
                                        {isBtn && (
                                            <span
                                                className="sj-dealer-puck"
                                                title="Dealer Button"
                                                aria-label="Dealer Button"
                                                style={{
                                                    background: arenaTheme?.dealerButton?.bg || '#38BDF8',
                                                    color: arenaTheme?.dealerButton?.color || '#0B1220',
                                                }}
                                            >
                                                D
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="sj-cards-row">
                                    {player.cards.map((code) => {
                                        const { rank, suit } = parseCardCode(code);
                                        return (
                                            <Card
                                                key={`${puzzle.id}-${key}-${code}`}
                                                rank={rank}
                                                suit={suit}
                                                size="medium"
                                                animate="none"
                                                fourColorDeck={prefs.fourColorDeck}
                                                colorBlindDeck={prefs.colorBlindDeck}
                                                deckStyle={resolvedDeckStyle}
                                                cardBackUrl={arenaTheme?.cardBackUrl}
                                                highlighted={isCardHighlighted(code, key)}
                                                dimmed={isCardDimmed(code, key)}
                                            />
                                        );
                                    })}
                                </div>

                                <div className="sj-hand-name">
                                    {isRevealed ? player.handName : 'Compare With The 5 Board Cards'}
                                </div>
                            </div>
                        );
                    })}
                </div>
                </details>}
            </div>

            <div className="sj-actions" role="group" aria-label="Choose showdown winner">
                {(isEndless
                    ? [
                          { id: 'hero', label: 'Hero Wins', keyHint: '1' },
                          { id: 'split', label: 'Split Pot', keyHint: '3' },
                          { id: 'villain', label: 'Villain Wins', keyHint: '2' },
                      ]
                    : [
                          { id: 'A', label: 'Player A Wins', keyHint: '1' },
                          { id: 'SPLIT', label: 'Split Pot', keyHint: '3' },
                          { id: 'B', label: 'Player B Wins', keyHint: '2' },
                      ]
                ).map((opt) => {
                    let statusClass = '';
                    if (isRevealed) {
                        if (opt.id === puzzle.winner) statusClass = 'correct';
                        else if (opt.id === activeChoice) statusClass = 'wrong';
                    }
                    return (
                        <button
                            key={opt.id}
                            type="button"
                            className={`sj-choice-btn ${statusClass}`}
                            disabled={isRevealed}
                            onClick={() => handleSelectWinner(opt.id)}
                        >
                            {isRevealed && opt.id === puzzle.winner && <CheckCircle2 size={17} />}
                            {isRevealed && opt.id === activeChoice && opt.id !== puzzle.winner && (
                                <XCircle size={17} />
                            )}
                            <span style={{ color: '#94A3B8', fontSize: 'var(--academy-detail, 1rem)', fontWeight: 800 }}>
                                [{opt.keyHint}]
                            </span>
                            {opt.label}
                        </button>
                    );
                })}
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
                    {isEndless
                        ? 'Keys: 1 Hero Wins · 2 Opponent Wins · 3 Split Pot · Enter / Right Arrow Next'
                        : 'Keys: 1 Player A · 2 Player B · 3 Split Pot · Enter / Right Arrow Next'}
                </span>
            </div>

            {isRevealed && (
                <div className={`sj-feedback ${isCorrectAnswer ? 'ok' : 'bad'}`} role="status">
                    <div
                        className="sj-feedback-head"
                        style={{ color: isCorrectAnswer ? '#7DD3FC' : '#F87171' }}
                    >
                        {isCorrectAnswer ? <CheckCircle2 size={19} /> : <XCircle size={19} />}
                        <span>
                            {isCorrectAnswer
                                ? 'Correct Ruling!'
                                : `Official Ruling: ${
                                      isSplitWinner
                                          ? 'Split Pot (Chop)'
                                          : isEndless
                                          ? puzzle.winner === 'hero'
                                              ? 'Hero Wins'
                                              : 'Villain Wins'
                                          : `Player ${puzzle.winner} Wins`
                                  }`}
                        </span>
                    </div>
                    <p className="sj-feedback-body">{puzzle.explanation}</p>

                    {needsOddChipFollowUp && (
                        <div className="sj-oddchip-box">
                            <p className="sj-oddchip-title">
                                <Sparkles size={15} />
                                Odd-Chip Bonus! The Pot Is {puzzle.pot} Chips - Who Gets The Extra 1 Chip?
                            </p>
                            <p className="sj-feedback-body" style={{ fontSize: '0.8rem' }}>
                                Among The Tied Winners, The First Seat Clockwise From The Button Gets The Odd Chip.
                            </p>
                            <div className="sj-oddchip-btns">
                                {(['A', 'B']).map((key) => {
                                    const p = key === 'A' ? puzzle.playerA : puzzle.playerB;
                                    const chosen = oddChipChoice === key;
                                    const correct = key === puzzle.oddChipWinner;
                                    let cls = '';
                                    if (oddChipChoice !== null) {
                                        if (correct) cls = 'correct';
                                        else if (chosen) cls = 'wrong';
                                    }
                                    return (
                                        <button
                                            key={key}
                                            type="button"
                                            className={`sj-choice-btn ${cls}`}
                                            disabled={oddChipChoice !== null}
                                            onClick={() => handleOddChipSelect(key)}
                                        >
                                            {p.label} ({p.seat})
                                        </button>
                                    );
                                })}
                            </div>
                            {oddChipChoice !== null && (
                                <p
                                    className="sj-feedback-body"
                                    style={{
                                        marginTop: 10,
                                        color: oddChipChoice === puzzle.oddChipWinner ? '#7DD3FC' : '#38BDF8',
                                    }}
                                >
                                    <Info size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                                    {puzzle.oddChipExplanation}
                                </p>
                            )}
                        </div>
                    )}

                    <div className="sj-footer-row">
                        <button type="button" className="sj-next-btn" onClick={handleNext}>
                            {isEndless ? 'Deal Next Live Hand' : 'Next Showdown'}
                            <ChevronRight size={18} />
                        </button>
                    </div>
                </div>
            )}
        </section>
    );
}

export default ShowdownJudgeLab;
