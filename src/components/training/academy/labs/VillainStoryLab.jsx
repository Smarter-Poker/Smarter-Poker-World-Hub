/**
 * VillainStoryLab.jsx
 * ===========================================================================
 * Interactive 3-Street Hand-Reading Lab:
 * "Does Villain Story Make Sense? 3-Street Range-Narrowing Lab"
 *
 * Teaches beginners how to connect Preflop -> Flop -> Turn -> River into one
 * coherent story using a live Villain Range Funnel Bar on the 1:1 Club Arena
 * felt. Covers 8 authored poker-accurate spots with zero duplicate cards across
 * hero and community board, 3 crisp verdicts, keyboard shortcuts (1-3,
 * Enter / ArrowRight), sound cues, awaited lab-run persistence, and funnel
 * telemetry.
 * ===========================================================================
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  Flame,
  Layers,
  RotateCcw,
  Search,
  Trophy,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import Card from '../../Card';
import InlineLingoHighlighter from '../InlineLingoHighlighter';
import { authedFetch, getAccessToken } from '../../../../lib/authUtils';
import { trainingSounds } from '../../../../utils/trainingSounds';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';
import { useAcademyPrefs } from '../../../../lib/academy/academyPrefs';
import { recordAcademyFunnelEvent } from '../../../../lib/academy/academyTelemetry';
import {
  ARENA_BACKGROUND_REPEAT,
  ARENA_BACKGROUND_SIZE,
  ARENA_BACKDROP_COLOR,
} from '../../../../lib/clubArenaTheme';

export const STORY_VERDICT_OPTIONS = Object.freeze([
  {
    id: 'value_heavy',
    label: 'Value-Heavy Story (Fold)',
    shortHint: 'Every street aligns with strong value and very few natural bluffs.',
  },
  {
    id: 'hero_call',
    label: 'Story Does Not Add Up (Hero Call)',
    shortHint: 'Villain capped strong value earlier and reps an inconsistent river bomb.',
  },
  {
    id: 'value_raise',
    label: 'Capped Story (Value Bet / Raise)',
    shortHint: 'Passive checks capped Villain at medium showdown hands you crush.',
  },
]);

// 8 AUTHORED 3-STREET HAND-READING SPOTS (ZERO DUPLICATE CARDS PER SPOT)
export const VILLAIN_STORY_SPOTS = Object.freeze([
  {
    id: 'story-missed-draw-river-overbet',
    tag: 'Missed Flush Draw Overbet',
    title: 'Passive Check-Call Line Turns Into 2x River Bomb',
    stakes: '6-Max 100 BB · Pot 14 BB Going To River',
    heroPos: 'BTN',
    villainPos: 'BB',
    hero: [
      { rank: 'A', suit: 'd' },
      { rank: 'K', suit: 'c' },
    ],
    board: [
      { rank: 'A', suit: 'h' },
      { rank: '9', suit: 's' },
      { rank: '4', suit: 's' },
      { rank: '2', suit: 'c' },
      { rank: '7', suit: 'd' },
    ],
    streets: [
      {
        key: 'preflop',
        label: 'Preflop',
        boardCount: 0,
        potText: '5.5 BB',
        actionText: 'Hero opens BTN 2.5 BB with Ad Kc. Villain calls in the BB (no 3-bet).',
        funnelWidthPct: 86,
        funnelLabel: 'Preflop: Wide BB Defense (~38% Range)',
        rangeBuckets: ['Pocket Pairs 22-TT', 'Suited Broadways', 'Weak Ax & 9x', 'Suited Connectors'],
      },
      {
        key: 'flop',
        label: 'Flop',
        boardCount: 3,
        potText: '9.5 BB',
        actionText: 'Flop Ah 9s 4s: Villain checks, Hero c-bets 33% pot, Villain calls smoothly.',
        funnelWidthPct: 54,
        funnelLabel: 'Flop Call: Pairs, Spade Draws & Wheel Gutshots',
        rangeBuckets: ['Weak Ax (AJ-A5)', '9x & 4x Pairs', 'Spade Flush Draws', '5-3 / 6-5 Gutshots'],
      },
      {
        key: 'turn',
        label: 'Turn',
        boardCount: 4,
        potText: '9.5 BB',
        actionText: 'Turn 2c (brick): Villain checks again. Hero checks back to control the pot.',
        funnelWidthPct: 40,
        funnelLabel: 'Turn Check: Capped Pairs & Unimproved Draws',
        rangeBuckets: ['Medium Ax & 9x', 'Unimproved Spade Draws', 'Missed Gutshots'],
      },
      {
        key: 'river',
        label: 'River',
        boardCount: 5,
        potText: '28.5 BB (Facing 19 BB)',
        actionText: 'River 7d (clean brick): Villain suddenly fires a massive 2x Pot Overbet!',
        funnelWidthPct: 16,
        funnelLabel: 'River 2x Overbet: Polarized Busted Draws vs Rare Traps',
        rangeBuckets: ['Busted Spade Flush Draws', 'Missed 6-5 / 5-3 Bluffs', 'Rare Slowplayed 44/99'],
      },
    ],
    correctId: 'hero_call',
    explanation:
      'Villain never 3-bet preflop (removing AA and AK) and played passively on both the flop and turn despite a wet two-spade board where sets usually raise for value. On the clean 2c 7d brick runout, every spade flush draw and straight draw missed. Best of all, your Ad Kc holds zero spades, so you unblock all of Villain busted spade bluffs. Call down confidently!',
    keyTell: 'Unblocking missed flush draws against a passive line that suddenly overbets a brick river screams Hero Call.',
  },
  {
    id: 'story-utg-triple-barrel-dry',
    tag: 'Tight UTG Triple Barrel',
    title: 'Early-Position Opener Fires All Three Streets On Dry Board',
    stakes: '6-Max 100 BB · Facing 80% Pot River Barrel',
    heroPos: 'BB',
    villainPos: 'UTG',
    hero: [
      { rank: 'Q', suit: 'd' },
      { rank: 'J', suit: 'd' },
    ],
    board: [
      { rank: 'Q', suit: 'h' },
      { rank: '7', suit: 'c' },
      { rank: '2', suit: 's' },
      { rank: 'K', suit: 'd' },
      { rank: '4', suit: 'h' },
    ],
    streets: [
      {
        key: 'preflop',
        label: 'Preflop',
        boardCount: 0,
        potText: '6.5 BB',
        actionText: 'Villain opens UTG to 3 BB. Folds to Hero in the BB, who defends Qd Jd.',
        funnelWidthPct: 60,
        funnelLabel: 'Preflop: Tight UTG Open (~15% Range)',
        rangeBuckets: ['AA-77', 'AK, AQ, AJ, KQ', 'Suited Broadways'],
      },
      {
        key: 'flop',
        label: 'Flop',
        boardCount: 3,
        potText: '13 BB',
        actionText: 'Flop Qh 7c 2s (dry rainbow): Villain c-bets 50% pot, Hero calls with Top Pair.',
        funnelWidthPct: 44,
        funnelLabel: 'Flop C-Bet: Strong Overpairs, Top Pairs & Few Backdoors',
        rangeBuckets: ['AA, KK, QQ, 77', 'AQ, KQ', 'AK / AJ Backdoors'],
      },
      {
        key: 'turn',
        label: 'Turn',
        boardCount: 4,
        potText: '32.5 BB',
        actionText: 'Turn Kd: Villain immediately fires a heavy 75% pot second barrel. Hero calls.',
        funnelWidthPct: 24,
        funnelLabel: 'Turn Barrel: King Smashes UTG Value Range',
        rangeBuckets: ['AK, KQ, KK', 'AA, QQ, 77', 'Almost Zero Natural Draws'],
      },
      {
        key: 'river',
        label: 'River',
        boardCount: 5,
        potText: '58.5 BB (Facing 26 BB)',
        actionText: 'River 4h (brick): Villain stays relentless with an 80% pot third barrel.',
        funnelWidthPct: 12,
        funnelLabel: 'River Triple Barrel: Pure Value-Heavy UTG Story',
        rangeBuckets: ['AK, KQ Two Pair', 'AA, KK, QQ, 77', 'Almost No Plausible Bluffs'],
      },
    ],
    correctId: 'value_heavy',
    explanation:
      'On a rainbow Qh 7c 2s Kd 4h runout, there are zero missed flush draws and almost no natural straight draws in a tight UTG opening range. When the Kd hits the turn, Villain range explodes with AK, KQ, and KK alongside AA and QQ. Firing three clean value streets from UTG tells a rock-solid value story. Fold your second-pair bluff catcher.',
    keyTell: 'Respect triple barrels from tight early-position ranges on dry boards where natural draws do not exist.',
  },
  {
    id: 'story-capped-turn-checkback',
    tag: 'Capped Turn Check-Back',
    title: 'Cutoff C-Bets Flop Then Checks Back Safe Turn',
    stakes: '6-Max 100 BB · Pot 10 BB On River',
    heroPos: 'BB',
    villainPos: 'CO',
    hero: [
      { rank: 'K', suit: 'c' },
      { rank: 'Q', suit: 'd' },
    ],
    board: [
      { rank: 'K', suit: 'h' },
      { rank: '8', suit: 'd' },
      { rank: '3', suit: 'c' },
      { rank: '5', suit: 's' },
      { rank: '2', suit: 'h' },
    ],
    streets: [
      {
        key: 'preflop',
        label: 'Preflop',
        boardCount: 0,
        potText: '5.5 BB',
        actionText: 'Villain opens CO to 2.5 BB. Hero defends BB with Kc Qd.',
        funnelWidthPct: 76,
        funnelLabel: 'Preflop: Standard CO Open (~27% Range)',
        rangeBuckets: ['Pairs 22-AA', 'All Broadways', 'Suited Aces & Connectors'],
      },
      {
        key: 'flop',
        label: 'Flop',
        boardCount: 3,
        potText: '9.5 BB',
        actionText: 'Flop Kh 8d 3c (dry): Hero checks, Villain c-bets small (33% pot), Hero calls.',
        funnelWidthPct: 58,
        funnelLabel: 'Flop Small C-Bet: High-Frequency Range Bet',
        rangeBuckets: ['Strong Kx & Sets', 'Medium Pairs 99-QQ', '8x & Low Pairs', 'Overcard Air'],
      },
      {
        key: 'turn',
        label: 'Turn',
        boardCount: 4,
        potText: '9.5 BB',
        actionText: 'Turn 5s (brick): Hero checks, and Villain checks back quickly in position.',
        funnelWidthPct: 32,
        funnelLabel: 'Turn Check-Back: Capped Range (No Monster Value)',
        rangeBuckets: ['Weak Kx (KJ, KT, K9)', 'Medium Pairs 99-JJ', '8x Bluff Catchers'],
      },
      {
        key: 'river',
        label: 'River',
        boardCount: 5,
        potText: '9.5 BB (Action On Hero)',
        actionText: 'River 2h (brick): Action is on Hero first to act after Villain capped their hand.',
        funnelWidthPct: 24,
        funnelLabel: 'River Spot: Attack Villain Capped Medium Pairs',
        rangeBuckets: ['Weak Kx That Must Call', '8x & 99-JJ Showdown Hands', 'Very Few AA/AK/Sets'],
      },
    ],
    correctId: 'value_raise',
    explanation:
      'When Villain checks back a dry 5s turn in position, their range becomes heavily capped: monsters like AA, AK, KK, 88, and 33 almost always keep betting to build a pot. Their check-back bucket is packed with weaker Kings (KJ, KT, K9), 8x, and pocket pairs 99 through JJ. Do not check passively here; lead out with a crisp river value bet to get paid by worse pairs!',
    keyTell: 'When an aggressive opponent checks back a dry turn, their range is capped and ripe for a thin river value bet.',
  },
  {
    id: 'story-turn-checkraise-paired-board',
    tag: 'Turn Check-Raise + River Jam',
    title: 'Passive Big Blind Erupts When Middle Card Pairs',
    stakes: '6-Max 100 BB · Facing All-In River Shove',
    heroPos: 'CO',
    villainPos: 'BB',
    hero: [
      { rank: 'A', suit: 'h' },
      { rank: 'Q', suit: 's' },
    ],
    board: [
      { rank: 'A', suit: 's' },
      { rank: '8', suit: 'd' },
      { rank: '5', suit: 'c' },
      { rank: '8', suit: 'c' },
      { rank: '3', suit: 'h' },
    ],
    streets: [
      {
        key: 'preflop',
        label: 'Preflop',
        boardCount: 0,
        potText: '5.5 BB',
        actionText: 'Hero opens CO 2.5 BB with Ah Qs. Villain defends the Big Blind.',
        funnelWidthPct: 84,
        funnelLabel: 'Preflop: Wide BB Defense (~36% Range)',
        rangeBuckets: ['All Suited 8x & 5x', 'Offsuit A8, K8, 98', 'Small Pairs 22-88', 'Weak Ax'],
      },
      {
        key: 'flop',
        label: 'Flop',
        boardCount: 3,
        potText: '9.5 BB',
        actionText: 'Flop As 8d 5c: Villain checks, Hero c-bets 33% pot, Villain calls calmly.',
        funnelWidthPct: 54,
        funnelLabel: 'Flop Call: Ax, 8x Middle Pairs, 5x & 76s',
        rangeBuckets: ['Weak Ax', '8x Middle Pairs', '55 / 5x Pairs', '76s Gutshots'],
      },
      {
        key: 'turn',
        label: 'Turn',
        boardCount: 4,
        potText: '47.5 BB',
        actionText: 'Turn 8c (middle card pairs): Hero bets 66% pot; Villain check-raises 3x! Hero calls.',
        funnelWidthPct: 18,
        funnelLabel: 'Turn 3x Check-Raise: Polarized Trips & Full Houses',
        rangeBuckets: ['8x Trips (A8, K8, 98, 87)', '55 Full House', 'Very Rare 76c'],
      },
      {
        key: 'river',
        label: 'River',
        boardCount: 5,
        potText: '100 BB (Facing All-In)',
        actionText: 'River 3h (brick): Villain instantly shoves remaining stack all-in for 1.1x pot.',
        funnelWidthPct: 10,
        funnelLabel: 'River Jam: Overwhelmingly 8x Trips & Full Houses',
        rangeBuckets: ['Trips 8x (Many Combos)', '55 Full House', 'Almost Zero Turn X/R Bluffs'],
      },
    ],
    correctId: 'value_heavy',
    explanation:
      'A passive BB defender who flat-calls an Ace-high flop and suddenly explodes with a 3x turn check-raise the exact moment the middle card pairs (8c) is telling the truest value story in poker. Big Blind ranges hold tons of 8x combos (A8, K8, Q8s, J8s, T8s, 98, 87s, 86s) plus 55. Top Pair Good Kicker is crushed here; make the disciplined fold.',
    keyTell: 'A turn check-raise on a middle-card pairing card followed by a river jam is massively under-bluffed. Fold one pair.',
  },
  {
    id: 'story-sb-flat-brick-river-donk',
    tag: 'Inconsistent River Donk Overbet',
    title: 'Small Blind Flats Preflop Then Overbets Complete Brick',
    stakes: '6-Max 100 BB · Facing 1.6x Pot River Bet',
    heroPos: 'BTN',
    villainPos: 'SB',
    hero: [
      { rank: 'Q', suit: 'd' },
      { rank: 'Q', suit: 'c' },
    ],
    board: [
      { rank: 'J', suit: 's' },
      { rank: '7', suit: 'h' },
      { rank: '3', suit: 'h' },
      { rank: '2', suit: 'c' },
      { rank: '2', suit: 's' },
    ],
    streets: [
      {
        key: 'preflop',
        label: 'Preflop',
        boardCount: 0,
        potText: '6 BB',
        actionText: 'Hero opens BTN 2.5 BB with Qd Qc. Villain calls in SB (capped, no 3-bet).',
        funnelWidthPct: 68,
        funnelLabel: 'Preflop: Capped SB Flat (~20% Range)',
        rangeBuckets: ['Pocket Pairs 33-TT', 'Suited Broadways', 'Suited Connectors', 'No AA / KK'],
      },
      {
        key: 'flop',
        label: 'Flop',
        boardCount: 3,
        potText: '12 BB',
        actionText: 'Flop Js 7h 3h: Villain checks, Hero bets 50% pot, Villain calls.',
        funnelWidthPct: 46,
        funnelLabel: 'Flop Call: Jx, 7x, Heart Flush Draws & Floats',
        rangeBuckets: ['Top Pair Jx (KJ, QJ, JT)', 'Heart Flush Draws', '88-TT & 7x'],
      },
      {
        key: 'turn',
        label: 'Turn',
        boardCount: 4,
        potText: '12 BB',
        actionText: 'Turn 2c (brick): Villain checks again. Hero checks back to trap and control.',
        funnelWidthPct: 36,
        funnelLabel: 'Turn Check: One-Pair Hands & Unimproved Hearts',
        rangeBuckets: ['One-Pair Jx & 7x', 'Missed Heart Draws', 'Overcard Floats'],
      },
      {
        key: 'river',
        label: 'River',
        boardCount: 5,
        potText: '31 BB (Facing 19 BB)',
        actionText: 'River 2s (pairs the 2; zero flushes or straights possible): Villain bombs 1.6x pot!',
        funnelWidthPct: 14,
        funnelLabel: 'River Overbet: Busted Heart Draws Trying To Steal',
        rangeBuckets: ['Missed Heart Flush Draws (AhKh-6h5h)', 'Random Air Floats', 'Almost Zero 2x Combos'],
      },
    ],
    correctId: 'hero_call',
    explanation:
      'Trace Villain story: they flatted SB preflop (removing AA, KK, and almost all JJ), checked both flop and turn on a wet two-heart board (sets 77 and 33 almost never check twice), and almost never flat SB with weak 2x hands (especially with two Deuces already on the board!). Meanwhile zero flushes and zero straights are possible on Js 7h 3h 2c 2s, and every heart draw bricked. Holding Qd Qc with zero hearts makes this a pure Hero Call!',
    keyTell: 'Count the value combos Villain can actually hold before folding an overpair on a zero-straight, zero-flush brick river.',
  },
  {
    id: 'story-double-check-call-capped-bb',
    tag: 'Double Check-Call Capped Line',
    title: 'Big Blind Check-Calls Twice Then Checks Brick River',
    stakes: '6-Max 100 BB · Pot 28 BB On River',
    heroPos: 'BTN',
    villainPos: 'BB',
    hero: [
      { rank: 'A', suit: 'c' },
      { rank: 'J', suit: 'c' },
    ],
    board: [
      { rank: 'J', suit: 's' },
      { rank: '6', suit: 'd' },
      { rank: '2', suit: 'c' },
      { rank: '9', suit: 's' },
      { rank: '4', suit: 'd' },
    ],
    streets: [
      {
        key: 'preflop',
        label: 'Preflop',
        boardCount: 0,
        potText: '5.5 BB',
        actionText: 'Hero opens BTN 2.5 BB with Ac Jc. Villain calls in the Big Blind.',
        funnelWidthPct: 84,
        funnelLabel: 'Preflop: Wide BB Defense (~38% Range)',
        rangeBuckets: ['All Jx, 9x, 6x Hands', 'Small & Medium Pairs', 'Suited Connectors'],
      },
      {
        key: 'flop',
        label: 'Flop',
        boardCount: 3,
        potText: '11 BB',
        actionText: 'Flop Js 6d 2c: Villain checks, Hero bets 50% pot, Villain calls.',
        funnelWidthPct: 50,
        funnelLabel: 'Flop Call: Jx, 6x, Pocket Pairs & Backdoors',
        rangeBuckets: ['Jx (QJ, JT, J8, J7)', '6x & 77-88', 'Overcard Floats'],
      },
      {
        key: 'turn',
        label: 'Turn',
        boardCount: 4,
        potText: '28 BB',
        actionText: 'Turn 9s (adds backdoor spades): Villain checks, Hero bets 66% pot, Villain calls without raising.',
        funnelWidthPct: 28,
        funnelLabel: 'Turn Call (No Raise): Heavily Capped One-Pair Range',
        rangeBuckets: ['Worse Jx (QJ, JT, J8)', '9x Pairs (T9, 98)', 'Spade Draws & 77-88'],
      },
      {
        key: 'river',
        label: 'River',
        boardCount: 5,
        potText: '28 BB (Action On Hero)',
        actionText: 'River 4d (total brick, zero flushes or straights): Villain checks a third time!',
        funnelWidthPct: 18,
        funnelLabel: 'River Check: Capped Bluff-Catchers Ready To Pay Value',
        rangeBuckets: ['Worse Jx (KJ, QJ, JT, J8)', 'Sticky 9x & 77-88', 'Rarely Sets Or Two Pair'],
      },
    ],
    correctId: 'value_raise',
    explanation:
      'On Js 6d 2c 9s 4d, no flush and no straight can even exist! Villain checked and called both flop and turn without ever check-raising a set or two pair (J9, 66, 22). Their triple-check line caps them squarely at worse one-pair hands like QJ, JT, J8, T9, and 98. Checking back Top Pair Top Kicker here leaves huge value on the table; fire a confident 55% to 65% river Value Bet!',
    keyTell: 'Do not miss thin third-street value bets when Villain checks three times on a brick runout.',
  },
  {
    id: 'story-btn-flush-completes-turn-river',
    tag: 'Flush Turn + Value River Sizing',
    title: 'Button Calls Flop Then Fires Big On Club Turn And Brick River',
    stakes: '6-Max 100 BB · Facing 75% Pot River Bet',
    heroPos: 'CO',
    villainPos: 'BTN',
    hero: [
      { rank: 'K', suit: 'h' },
      { rank: 'Q', suit: 'd' },
    ],
    board: [
      { rank: 'K', suit: 'c' },
      { rank: '8', suit: 'h' },
      { rank: '4', suit: 'c' },
      { rank: 'T', suit: 'c' },
      { rank: '2', suit: 'd' },
    ],
    streets: [
      {
        key: 'preflop',
        label: 'Preflop',
        boardCount: 0,
        potText: '6.5 BB',
        actionText: 'Hero opens CO 2.5 BB with Kh Qd. Villain flat-calls on the Button.',
        funnelWidthPct: 72,
        funnelLabel: 'Preflop: BTN Flat Range (Loaded With Suited Clubs)',
        rangeBuckets: ['Suited Aces (AcXc)', 'Suited Connectors & Gappers', 'Pocket Pairs 22-TT', 'Broadways'],
      },
      {
        key: 'flop',
        label: 'Flop',
        boardCount: 3,
        potText: '13 BB',
        actionText: 'Flop Kc 8h 4c: Hero c-bets 50% pot, Villain smoothly calls in position.',
        funnelWidthPct: 48,
        funnelLabel: 'Flop Call: Club Flush Draws, Kx, 8x & Sets',
        rangeBuckets: ['Club Flush Draws', 'Medium Kx (KJ, KT)', 'Sets 88 & 44', 'QJs / J9s Backdoors'],
      },
      {
        key: 'turn',
        label: 'Turn',
        boardCount: 4,
        potText: '30 BB',
        actionText: 'Turn Tc (3rd club completes flushes): Hero checks; Villain fires 66% pot. Hero calls.',
        funnelWidthPct: 26,
        funnelLabel: 'Turn Bet: Flushes, KT Two Pair & Sets Step Forward',
        rangeBuckets: ['Made Club Flushes', 'KT Two Pair', 'Sets 88 & 44', 'Single Ac Blocker Semi-Bluffs'],
      },
      {
        key: 'river',
        label: 'River',
        boardCount: 5,
        potText: '52.5 BB (Facing 22.5 BB)',
        actionText: 'River 2d (brick): Hero checks; Villain fires a crisp 75% pot river value bet.',
        funnelWidthPct: 14,
        funnelLabel: 'River 75% Bet: Classic Value-Heavy Flush / Two-Pair Story',
        rangeBuckets: ['Made Club Flushes (Many Combos)', 'KT Two Pair', 'Sets 88 / 44'],
      },
    ],
    correctId: 'value_heavy',
    explanation:
      'Button flatting ranges are packed with suited club combinations (AcXc, QcJc, Jc9c, 9c7c, 7c6c, 6c5c) plus KT, 88, and 44. You hold zero clubs (unblocking every single flush) and hold Qd (blocking QJ missed straight bluffs!). When Villain calls the flop, bets big as soon as the third club arrives on the turn, and fires a textbook 75% value size on the river, their story is overwhelmingly value-heavy. Fold Top Pair.',
    keyTell: 'Holding zero cards of the flush suit while blocking missed straight draws makes folding one pair to a 2-street flush story easy.',
  },
  {
    id: 'story-co-brick-allin-zero-straights',
    tag: 'Zero-Straight Zero-Flush Brick Jam',
    title: 'Cutoff Flats Twice Then Shoves 2.2x Pot On Total Brick River',
    stakes: '6-Max 100 BB · Facing 2.2x Pot River Jam',
    heroPos: 'HJ',
    villainPos: 'CO',
    hero: [
      { rank: 'A', suit: 'd' },
      { rank: 'A', suit: 's' },
    ],
    board: [
      { rank: 'Q', suit: 'h' },
      { rank: '8', suit: 'c' },
      { rank: '3', suit: 'c' },
      { rank: '2', suit: 'd' },
      { rank: '7', suit: 's' },
    ],
    streets: [
      {
        key: 'preflop',
        label: 'Preflop',
        boardCount: 0,
        potText: '6.5 BB',
        actionText: 'Hero opens HJ 2.5 BB with Ad As. Villain flat-calls in the Cutoff (no 3-bet).',
        funnelWidthPct: 70,
        funnelLabel: 'Preflop: CO Flat Range (Suited Clubs & Mid Pairs)',
        rangeBuckets: ['Pairs 22-JJ', 'Suited Broadways (KQc-JTc)', 'Suited Connectors (76c-54c)'],
      },
      {
        key: 'flop',
        label: 'Flop',
        boardCount: 3,
        potText: '13 BB',
        actionText: 'Flop Qh 8c 3c: Hero c-bets 50% pot, Villain calls in position.',
        funnelWidthPct: 52,
        funnelLabel: 'Flop Call: Qx, Club Flush Draws & 8x',
        rangeBuckets: ['Club Flush Draws (KcJc-5c4c)', 'Top Pair Qx', '8x & 99-JJ'],
      },
      {
        key: 'turn',
        label: 'Turn',
        boardCount: 4,
        potText: '26 BB',
        actionText: 'Turn 2d (brick): Hero bets 50% pot, Villain calls smoothly without raising.',
        funnelWidthPct: 32,
        funnelLabel: 'Turn Call: One-Pair Qx & Unimproved Club Draws',
        rangeBuckets: ['Club Flush Draws', 'One-Pair Qx', '8x Bluff Catchers'],
      },
      {
        key: 'river',
        label: 'River',
        boardCount: 5,
        potText: '83 BB (Facing 57 BB Jam)',
        actionText: 'River 7s (total brick: zero flushes and zero straights possible): Hero checks to induce; Villain shoves 2.2x pot!',
        funnelWidthPct: 12,
        funnelLabel: 'River 2.2x Jam: Polarized Busted Club Draws vs Thin Traps',
        rangeBuckets: ['Missed Club Draws (KcJc, KcTc, JcTc, Tc9c, 6c5c)', 'Rare Slowplayed 88/33'],
      },
    ],
    correctId: 'hero_call',
    explanation:
      'Read the board texture carefully: on Qh 8c 3c 2d 7s, ZERO flushes and ZERO straights can exist! Villain flatted preflop (removing QQ almost always) and refused to raise flop or turn on a club-draw board where sets 88 and 33 normally charge draws. Shoving 2.2x pot after Hero checks the 7s brick screams desperate busted club flush draws, and your Ad As holds zero clubs to block them. Snap Hero Call!',
    keyTell: 'When zero flushes and zero straights complete and your hand unblocks every busted flush draw, snap-call overbet river jams.',
  },
]);

export default function VillainStoryLab({
  onComplete,
  soundEnabled = true,
}) {
  const arenaTheme = useClubArenaTableTheme('NLH');
  const [prefs] = useAcademyPrefs();
  const [localSound, setLocalSound] = useState(soundEnabled);

  const [spotIdx, setSpotIdx] = useState(0);
  const [activeStreetIdx, setActiveStreetIdx] = useState(3);
  const [choiceId, setChoiceId] = useState(null);
  const [score, setScore] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [finished, setFinished] = useState(false);

  const persistedRef = useRef(false);
  const runStartRef = useRef(Date.now());

  useEffect(() => {
    setLocalSound(soundEnabled);
  }, [soundEnabled]);

  const playSfx = useCallback(
    (name) => {
      if (!localSound) return;
      try {
        trainingSounds.play(name);
      } catch {
        // Ignore audio errors
      }
    },
    [localSound]
  );

  const persistLabRun = useCallback(
    async (correctCount, totalCount, bestStreakVal) => {
      const accuracyPct = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
      const durationSec = Math.max(1, Math.round((Date.now() - runStartRef.current) / 1000));

      recordAcademyFunnelEvent({
        eventType: 'lab_complete',
        labId: 'villain-story',
        result: `story_reading_${accuracyPct}pct`,
        durationSec,
      });

      try {
        if (getAccessToken()) {
          await authedFetch('/api/training/academy/lab-run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              labId: 'villain-story',
              mode: 'story_reading',
              correctCount,
              totalCount,
              accuracyPct,
              bestStreak: bestStreakVal,
              durationSec,
            }),
          });
        }
      } catch {
        // Preserve completion callback on network failure
      } finally {
        onComplete?.({
          labId: 'villain-story',
          mode: 'story_reading',
          correctCount,
          totalCount,
          accuracyPct,
        });
      }
    },
    [onComplete]
  );

  const spot = VILLAIN_STORY_SPOTS[spotIdx];
  const currentStreet = spot.streets[activeStreetIdx] || spot.streets[3];
  const dealtBoardCount = currentStreet.boardCount;

  const handlePickVerdict = (optId) => {
    if (choiceId !== null || finished) return;
    setActiveStreetIdx(3);
    setChoiceId(optId);
    const isRight = optId === spot.correctId;
    const nextAnswered = answered + 1;
    const nextScore = isRight ? score + 1 : score;
    const nextStreak = isRight ? streak + 1 : 0;
    const nextBest = Math.max(bestStreak, nextStreak);

    setAnswered(nextAnswered);
    setScore(nextScore);
    setStreak(nextStreak);
    setBestStreak(nextBest);
    playSfx(isRight ? 'correct' : 'incorrect');

    if (nextAnswered >= VILLAIN_STORY_SPOTS.length && !persistedRef.current) {
      persistedRef.current = true;
      persistLabRun(nextScore, nextAnswered, nextBest);
    }
  };

  const handleNextSpot = () => {
    if (spotIdx + 1 < VILLAIN_STORY_SPOTS.length) {
      setSpotIdx((i) => i + 1);
      setActiveStreetIdx(3);
      setChoiceId(null);
    } else {
      setFinished(true);
    }
  };

  const handleRestart = () => {
    setSpotIdx(0);
    setActiveStreetIdx(3);
    setChoiceId(null);
    setScore(0);
    setAnswered(0);
    setStreak(0);
    setBestStreak(0);
    setFinished(false);
    persistedRef.current = false;
    runStartRef.current = Date.now();
  };

  // Keyboard shortcuts: 1-3 pick verdict, Enter / ArrowRight next spot
  const keyHandlerRef = useRef(null);
  keyHandlerRef.current = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (
      e.target &&
      (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable)
    ) {
      return;
    }
    if (finished) return;
    const idxMap = { '1': 0, '2': 1, '3': 2 };
    if (choiceId === null) {
      if (e.key in idxMap && STORY_VERDICT_OPTIONS[idxMap[e.key]]) {
        e.preventDefault();
        handlePickVerdict(STORY_VERDICT_OPTIONS[idxMap[e.key]].id);
      }
    } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
      e.preventDefault();
      handleNextSpot();
    }
  };

  useEffect(() => {
    const onKeyDown = (e) => keyHandlerRef.current?.(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const accuracyPct = answered > 0 ? Math.round((score / answered) * 100) : 0;

  return (
    <section
      aria-label="Does Villain Story Make Sense 3-Street Hand-Reading Lab"
      style={{
        width: '100%',
        maxWidth: 920,
        margin: '0 auto',
        padding: 16,
        borderRadius: 8,
        backgroundColor: ARENA_BACKDROP_COLOR,
        backgroundImage:
          arenaTheme?.backgroundLayers ||
          'linear-gradient(180deg, #101828 0%, #0b1424 45%, #060a12 100%)',
        backgroundSize: arenaTheme?.backgroundLayers ? ARENA_BACKGROUND_SIZE : 'cover',
        backgroundRepeat: arenaTheme?.backgroundLayers ? ARENA_BACKGROUND_REPEAT : 'no-repeat',
        border: '1px solid rgba(56, 189, 248, 0.32)',
        color: '#F8FAFC',
        fontFamily: 'Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          background: 'rgba(11, 18, 32, 0.92)',
          border: '1px solid #283654',
          borderRadius: 8,
          padding: 16,
          display: 'grid',
          gap: 14,
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              aria-hidden="true"
              style={{
                width: 40,
                height: 40,
                borderRadius: 8,
                background: 'rgba(0, 212, 255, 0.14)',
                border: '1px solid rgba(0, 212, 255, 0.4)',
                color: '#00D4FF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Search size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#F8FAFC' }}>
                Does Villain Story Make Sense? 3-Street Range-Narrowing Lab
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: 12.5, color: '#94A3B8' }}>
                Connect Preflop, Flop, Turn, And River To Catch Busted Draws, Respect Value Stories, And Punish Capped Ranges.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 10px',
                borderRadius: 6,
                background: '#111A2E',
                border: '1px solid #283654',
                fontSize: 12,
                fontWeight: 700,
                color: '#CBD5E1',
              }}
            >
              <Trophy size={14} color="#38BDF8" aria-hidden="true" />
              {score}/{answered} ({accuracyPct}%)
            </span>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 10px',
                borderRadius: 6,
                background: '#111A2E',
                border: '1px solid #283654',
                fontSize: 12,
                fontWeight: 700,
                color: '#CBD5E1',
              }}
            >
              <Flame size={14} color="#60A5FA" aria-hidden="true" />
              Streak {streak}
            </span>
            <button
              type="button"
              onClick={() => setLocalSound((s) => !s)}
              aria-label={localSound ? 'Mute sound' : 'Unmute sound'}
              style={{
                minWidth: 44,
                minHeight: 44,
                borderRadius: 8,
                border: '1px solid #283654',
                background: '#111A2E',
                color: '#CBD5E1',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {localSound ? <Volume2 size={17} /> : <VolumeX size={17} />}
            </button>
          </div>
        </div>

        {!finished ? (
          <div style={{ display: 'grid', gap: 14 }}>
            {/* Top Context Banner */}
            <div
              style={{
                padding: '10px 14px',
                borderRadius: 8,
                background: 'rgba(0, 212, 255, 0.1)',
                border: '1px solid rgba(0, 212, 255, 0.35)',
                fontSize: 13,
                color: '#E0F2FE',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <span>
                <strong style={{ color: '#00D4FF' }}>Spot {spotIdx + 1} Of {VILLAIN_STORY_SPOTS.length}: </strong>
                {spot.title} ({spot.stakes})
              </span>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  padding: '3px 8px',
                  borderRadius: 4,
                  background: '#06101F',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  color: '#38BDF8',
                }}
              >
                Hero {spot.heroPos} Vs Villain {spot.villainPos}
              </span>
            </div>

            {/* 1:1 Club Arena Felt Stage */}
            <div
              style={{
                padding: '18px 14px',
                borderRadius: 8,
                border: '2px solid #283654',
                background:
                  arenaTheme?.feltLayers ||
                  'radial-gradient(ellipse at center, #132A2E 0%, #0D1928 70%, #0A111D 100%)',
                display: 'grid',
                gap: 14,
              }}
            >
              {/* Street Stepper Header */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    padding: '4px 10px',
                    borderRadius: 6,
                    background: 'rgba(6, 16, 31, 0.84)',
                    border: '1px solid rgba(0, 212, 255, 0.45)',
                    color: '#00D4FF',
                    textTransform: 'uppercase',
                  }}
                >
                  {spot.tag}
                </span>

                <div
                  role="group"
                  aria-label="Inspect Street By Street"
                  style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}
                >
                  <button
                    type="button"
                    onClick={() => setActiveStreetIdx((idx) => Math.max(0, idx - 1))}
                    disabled={activeStreetIdx === 0}
                    aria-label="Previous Street"
                    style={{
                      minHeight: 34,
                      minWidth: 34,
                      borderRadius: 6,
                      border: '1px solid rgba(148, 163, 184, 0.32)',
                      background: 'rgba(6, 16, 31, 0.86)',
                      color: activeStreetIdx === 0 ? '#64748B' : '#E2E8F0',
                      cursor: activeStreetIdx === 0 ? 'not-allowed' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <ChevronLeft size={15} aria-hidden="true" />
                  </button>
                  {spot.streets.map((st, sIdx) => {
                    const isCurrent = sIdx === activeStreetIdx;
                    return (
                      <button
                        key={st.key}
                        type="button"
                        aria-pressed={isCurrent}
                        onClick={() => setActiveStreetIdx(sIdx)}
                        style={{
                          minHeight: 34,
                          padding: '0 10px',
                          borderRadius: 6,
                          border: isCurrent
                            ? '1px solid #00D4FF'
                            : '1px solid rgba(148, 163, 184, 0.28)',
                          background: isCurrent ? 'rgba(0, 212, 255, 0.22)' : 'rgba(6, 16, 31, 0.84)',
                          color: isCurrent ? '#FFFFFF' : '#CBD5E1',
                          fontSize: 12,
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setActiveStreetIdx((idx) => Math.min(3, idx + 1))}
                    disabled={activeStreetIdx === 3}
                    aria-label="Next Street"
                    style={{
                      minHeight: 34,
                      minWidth: 34,
                      borderRadius: 6,
                      border: '1px solid rgba(148, 163, 184, 0.32)',
                      background: 'rgba(6, 16, 31, 0.86)',
                      color: activeStreetIdx === 3 ? '#64748B' : '#E2E8F0',
                      cursor: activeStreetIdx === 3 ? 'not-allowed' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Community Board + Hero Cards */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 12,
                  alignItems: 'center',
                }}
              >
                <div style={{ textAlign: 'center' }}>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 800,
                      color: '#E2E8F0',
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      marginBottom: 8,
                    }}
                  >
                    Board ({currentStreet.label} · Pot {currentStreet.potText})
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
                    {spot.board.map((c, bIdx) => {
                      const isFaceUp = bIdx < dealtBoardCount;
                      return (
                        <Card
                          key={`${spot.id}-b-${c.rank}${c.suit}`}
                          rank={c.rank}
                          suit={c.suit}
                          faceDown={!isFaceUp}
                          size="small"
                          animate="none"
                          fourColorDeck={prefs.fourColorDeck}
                          cardBackUrl={arenaTheme?.cardBackUrl}
                        />
                      );
                    })}
                  </div>
                </div>

                <div
                  style={{
                    textAlign: 'center',
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'rgba(6, 16, 31, 0.8)',
                    border: '1px solid rgba(56, 189, 248, 0.34)',
                  }}
                >
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 800,
                      color: '#00D4FF',
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      marginBottom: 8,
                    }}
                  >
                    Your Hand ({spot.heroPos})
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
                    {spot.hero.map((c) => (
                      <Card
                        key={`${spot.id}-h-${c.rank}${c.suit}`}
                        rank={c.rank}
                        suit={c.suit}
                        size="medium"
                        animate="none"
                        fourColorDeck={prefs.fourColorDeck}
                        cardBackUrl={arenaTheme?.cardBackUrl}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Active Street Action Highlight */}
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'rgba(6, 16, 31, 0.88)',
                  border: '1px solid rgba(0, 212, 255, 0.32)',
                  fontSize: 13.5,
                  color: '#F8FAFC',
                  lineHeight: 1.5,
                }}
              >
                <strong style={{ color: '#00D4FF' }}>{currentStreet.label} Action: </strong>
                <InlineLingoHighlighter text={currentStreet.actionText} maxHighlights={3} />
              </div>
            </div>

            {/* Live Villain Range Funnel Bar (Preflop -> Flop -> Turn -> River) */}
            <div
              style={{
                padding: 14,
                borderRadius: 8,
                background: '#06101F',
                border: '1px solid rgba(56, 189, 248, 0.32)',
                display: 'grid',
                gap: 10,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  <Layers size={15} color="#00D4FF" aria-hidden="true" />
                  <strong style={{ fontSize: 13.5, color: '#00D4FF', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Live Villain Range Funnel ({spot.villainPos})
                  </strong>
                </div>
                <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
                  Tap Any Street Row To Replay Board &amp; Narrowing
                </span>
              </div>

              <div style={{ display: 'grid', gap: 8 }}>
                {spot.streets.map((st, sIdx) => {
                  const isActive = sIdx === activeStreetIdx;
                  const isRevealed = sIdx <= activeStreetIdx;
                  return (
                    <button
                      key={`funnel-${st.key}`}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setActiveStreetIdx(sIdx)}
                      style={{
                        textAlign: 'left',
                        padding: '10px 12px',
                        borderRadius: 6,
                        border: isActive
                          ? '1px solid #00D4FF'
                          : isRevealed
                            ? '1px solid rgba(56, 189, 248, 0.25)'
                            : '1px solid rgba(148, 163, 184, 0.16)',
                        background: isActive ? 'rgba(0, 212, 255, 0.12)' : '#0B1220',
                        opacity: isRevealed ? 1 : 0.62,
                        cursor: 'pointer',
                        display: 'grid',
                        gap: 6,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <strong style={{ fontSize: 12.5, color: isActive ? '#FFFFFF' : '#E2E8F0' }}>
                          {st.funnelLabel}
                        </strong>
                        <span style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8' }}>
                          Pot: {st.potText}
                        </span>
                      </div>

                      {/* Funnel Narrowing Bar */}
                      <div
                        aria-hidden="true"
                        style={{
                          width: '100%',
                          height: 8,
                          borderRadius: 4,
                          background: '#040D18',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${st.funnelWidthPct}%`,
                            height: '100%',
                            borderRadius: 4,
                            background: isActive
                              ? 'linear-gradient(90deg, #00D4FF 0%, #4ADE80 100%)'
                              : 'rgba(56, 189, 248, 0.55)',
                            transition: 'width 0.25s ease',
                          }}
                        />
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {st.rangeBuckets.map((bucket) => (
                          <span
                            key={bucket}
                            style={{
                              padding: '2px 7px',
                              borderRadius: 4,
                              background: '#040D18',
                              border: '1px solid rgba(148, 163, 184, 0.22)',
                              color: '#CBD5E1',
                              fontSize: 12,
                              fontWeight: 600,
                            }}
                          >
                            {bucket}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3 Verdict Buttons */}
            <div style={{ display: 'grid', gap: 10 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: '#F8FAFC' }}>
                Final River Verdict: Does Villain 3-Street Story Hold Up?
              </div>

              <div
                role="group"
                aria-label="Villain Story Verdict Choices"
                style={{ display: 'grid', gap: 10 }}
              >
                {STORY_VERDICT_OPTIONS.map((opt, idx) => {
                  const picked = choiceId === opt.id;
                  const right = opt.id === spot.correctId;
                  let border = '1px solid #283654';
                  let bg = '#111A2E';
                  if (choiceId !== null) {
                    if (right) {
                      border = '1px solid #4ADE80';
                      bg = 'rgba(74, 222, 128, 0.16)';
                    } else if (picked) {
                      border = '1px solid #F87171';
                      bg = 'rgba(248, 113, 113, 0.16)';
                    }
                  }
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={choiceId !== null}
                      onClick={() => handlePickVerdict(opt.id)}
                      style={{
                        minHeight: 54,
                        padding: '12px 14px',
                        borderRadius: 8,
                        border,
                        background: bg,
                        color: '#F8FAFC',
                        textAlign: 'left',
                        cursor: choiceId !== null ? 'default' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'grid', gap: 2 }}>
                        <span style={{ fontSize: 14, fontWeight: 800 }}>
                          <span style={{ color: '#94A3B8', fontSize: 12, marginRight: 8 }}>[{idx + 1}]</span>
                          {opt.label}
                        </span>
                        <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 500 }}>
                          {opt.shortHint}
                        </span>
                      </div>
                      {choiceId !== null && right && (
                        <CheckCircle2 size={18} color="#4ADE80" style={{ flexShrink: 0 }} aria-hidden="true" />
                      )}
                      {choiceId !== null && picked && !right && (
                        <XCircle size={18} color="#F87171" style={{ flexShrink: 0 }} aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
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
                  Keys: 1-3 Pick Verdict · Enter / Right Arrow Next Spot
                </span>
              </div>
            </div>

            {/* Post-Answer Breakdown */}
            {choiceId !== null && (
              <div
                role="status"
                aria-live="polite"
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background:
                    choiceId === spot.correctId
                      ? 'rgba(74, 222, 128, 0.12)'
                      : 'rgba(248, 113, 113, 0.12)',
                  border:
                    choiceId === spot.correctId
                      ? '1px solid rgba(74, 222, 128, 0.45)'
                      : '1px solid rgba(248, 113, 113, 0.45)',
                  display: 'grid',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {choiceId === spot.correctId ? (
                    <CheckCircle2 size={18} color="#4ADE80" aria-hidden="true" />
                  ) : (
                    <XCircle size={18} color="#F87171" aria-hidden="true" />
                  )}
                  <strong
                    style={{
                      fontSize: 14,
                      color: choiceId === spot.correctId ? '#86EFAC' : '#FCA5A5',
                    }}
                  >
                    {choiceId === spot.correctId
                      ? 'Sharp Hand Read! You Caught The Exact 3-Street Story.'
                      : `Correct Verdict: ${STORY_VERDICT_OPTIONS.find((o) => o.id === spot.correctId)?.label}`}
                  </strong>
                </div>

                <div style={{ fontSize: 13.5, color: '#E2E8F0', lineHeight: 1.55 }}>
                  <InlineLingoHighlighter text={spot.explanation} maxHighlights={4} />
                </div>

                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    background: '#06101F',
                    border: '1px solid rgba(0, 212, 255, 0.3)',
                    fontSize: 12.5,
                    color: '#BAE6FD',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <Eye size={14} color="#00D4FF" style={{ flexShrink: 0 }} aria-hidden="true" />
                  <span>
                    <strong style={{ color: '#00D4FF' }}>Hand-Reading Rule: </strong>
                    {spot.keyTell}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    onClick={handleNextSpot}
                    style={{
                      minHeight: 44,
                      padding: '0 18px',
                      borderRadius: 6,
                      border: 'none',
                      background: '#00D4FF',
                      color: '#06101F',
                      fontSize: 14,
                      fontWeight: 900,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <span>
                      {spotIdx + 1 < VILLAIN_STORY_SPOTS.length
                        ? `Next 3-Street Spot (${spotIdx + 2}/${VILLAIN_STORY_SPOTS.length})`
                        : 'Finish Hand-Reading Lab'}
                    </span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Completion Summary */
          <div
            style={{
              padding: 20,
              borderRadius: 8,
              background: '#06101F',
              border: '1px solid rgba(74, 222, 128, 0.45)',
              display: 'grid',
              gap: 14,
              textAlign: 'center',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <Award size={36} color="#4ADE80" aria-hidden="true" />
            </div>
            <h4 style={{ margin: 0, fontSize: 19, fontWeight: 900, color: '#F8FAFC' }}>
              3-Street Hand-Reading Lab Complete!
            </h4>
            <p style={{ margin: 0, fontSize: 14, color: '#CBD5E1', lineHeight: 1.55 }}>
              You Scored <strong style={{ color: '#4ADE80' }}>{score} / {VILLAIN_STORY_SPOTS.length} ({accuracyPct}%)</strong> With A Best Streak Of <strong style={{ color: '#00D4FF' }}>{bestStreak}</strong>.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 10 }}>
              <button
                type="button"
                onClick={handleRestart}
                style={{
                  minHeight: 44,
                  padding: '0 16px',
                  borderRadius: 6,
                  border: '1px solid rgba(0, 212, 255, 0.45)',
                  background: 'rgba(0, 212, 255, 0.16)',
                  color: '#E0F2FE',
                  fontSize: 13.5,
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>Replay All 8 Spots</span>
              </button>
              <Link
                href="/hub/training/academy/felt-lab"
                style={{
                  minHeight: 44,
                  padding: '0 16px',
                  borderRadius: 6,
                  background: '#4ADE80',
                  color: '#06101F',
                  fontSize: 13.5,
                  fontWeight: 900,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span>Test Reads In The Felt Lab</span>
                <ExternalLink size={14} aria-hidden="true" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
