/**
 * ChipStackSpeedLab.jsx
 * ═══════════════════════════════════════════════════════════════════════════
 * Lab 9: Live Casino Chip-Stack, Big Blind Converter & Pot Counting Speed Drill
 *
 * Trains brand-new players to read real casino chip stacks of 20s, convert
 * dollar stacks into Big Blinds instantly, and count mixed multiway pots &
 * minimum legal raises without hesitation.
 *
 * Uses canonical Chip.tsx visuals, countLabel(), trainingSounds, useHaptics,
 * and strict #SMARTERDESIGN metallic steel/cobalt/cyan/emerald styling.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { labBestKey } from '../../../../lib/academy/learnerPractice.mjs';
import { getAuthUser } from '../../../../lib/authUtils';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronRight,
  Clock,
  Coins,
  Flame,
  Infinity as InfinityIcon,
  Layers,
  RotateCcw,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import Chip from '../../Chip';
import { trainingSounds } from '../../../../utils/trainingSounds';
import { useHaptics } from '../../../../hooks/useHaptics';
import { countLabel } from '../../../../lib/format/countLabel.mjs';
import { reportAcademyLabRun } from './reportAcademyLabRun';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';
import { useAcademyPrefs } from '../../../../lib/academy/academyPrefs';

const MODE_META = [
  { id: 'all', label: 'All Drills (18)' },
  { id: 'stack', label: 'Stack Count (6)' },
  { id: 'bb', label: 'BB Converter (6)' },
  { id: 'pot', label: 'Pot & Raise Math (6)' },
];

const ROUND_TARGET = 6;

const DRILLS = [
  // ─── MODE 1: STACK COUNT (6) ──────────────────────────────────────────────
  {
    id: 'stack-1',
    mode: 'stack',
    badge: 'Stack Speed Count',
    prompt: 'You Buy In And Count One Full Stack Of 20 Red (5) Chips Plus 5 White (1) Chips. What Is Your Total Stack?',
    stakes: '1/2 Live Ring (Play-Credit)',
    stacks: [
      { denomination: 5, count: 20, label: '1 Full Stack Of 20 Red (5) = 100 Chips' },
      { denomination: 1, count: 5, label: '5 Loose White (1) = 5 Chips' },
    ],
    options: [
      { id: 'a', label: '105 Chips' },
      { id: 'b', label: '125 Chips' },
      { id: 'c', label: '85 Chips' },
      { id: 'd', label: '205 Chips' },
    ],
    correctId: 'a',
    explanation: 'In these exercises, a barrel holds 20 chips. A barrel of red chips worth 5 each has a value of 100 (20 × 5). Add 5 white 1-value chips for 105 chips total.',
  },
  {
    id: 'stack-2',
    mode: 'stack',
    badge: 'Stack Speed Count',
    prompt: 'Your Opponent Sits Down With 2 Full Stacks Of Red (5) Chips And 4 Green (25) Chips. How Many Chips Do They Have?',
    stakes: '1/3 Live Ring (Play-Credit)',
    stacks: [
      { denomination: 5, count: 40, label: '2 Barrels Of 20 Red (5) = 200 Chips' },
      { denomination: 25, count: 4, label: '4 Green (25) = 100 Chips' },
    ],
    options: [
      { id: 'a', label: '250 Chips' },
      { id: 'b', label: '300 Chips' },
      { id: 'c', label: '325 Chips' },
      { id: 'd', label: '275 Chips' },
    ],
    correctId: 'b',
    explanation: 'Two full barrels of 5-value red chips equal 200 chips (100 each). Four green 25-value chips equal 100 chips (4 x 25). 200 + 100 = 300 chips.',
  },
  {
    id: 'stack-3',
    mode: 'stack',
    badge: 'Stack Speed Count',
    prompt: 'Count This Table Stack: 1 Black (100) Chip, 6 Green (25) Chips, And 10 Red (5) Chips.',
    stakes: '2/5 Live Ring (Play-Credit)',
    stacks: [
      { denomination: 100, count: 1, label: '1 Black (100) = 100 Chips' },
      { denomination: 25, count: 6, label: '6 Green (25) = 150 Chips' },
      { denomination: 5, count: 10, label: 'Half Barrel Of 10 Red (5) = 50 Chips' },
    ],
    options: [
      { id: 'a', label: '250 Chips' },
      { id: 'b', label: '275 Chips' },
      { id: 'c', label: '300 Chips' },
      { id: 'd', label: '350 Chips' },
    ],
    correctId: 'c',
    explanation: 'Always count from biggest denomination down: 100 (black) + 150 (6 x 25 green) + 50 (10 x 5 red) = 300 chips.',
  },
  {
    id: 'stack-4',
    mode: 'stack',
    badge: 'Stack Speed Count',
    prompt: 'A Player Pushes In 1 Full Barrel Of 20 Green (25) Chips. What Is The Total Value Of One Barrel Of Green Chips?',
    stakes: '2/5 Live Ring (Play-Credit)',
    stacks: [
      { denomination: 25, count: 20, label: '1 Full Barrel Of 20 Green (25) = 500 Chips' },
    ],
    options: [
      { id: 'a', label: '250 Chips' },
      { id: 'b', label: '400 Chips' },
      { id: 'c', label: '500 Chips' },
      { id: 'd', label: '1,000 Chips' },
    ],
    correctId: 'c',
    explanation: 'Memorize the Big 3 table barrels: 20 x 5 red = 100 chips, 20 x 25 green = 500 chips, and 20 x 100 black = 2,000 chips.',
  },
  {
    id: 'stack-5',
    mode: 'stack',
    badge: 'Stack Speed Count',
    prompt: 'Count A Mid-Stage Tournament Stack: 4 Blue (500) Chips, 10 Black (100) Chips, And 8 Green (25) Chips.',
    stakes: 'Tournament (Play-Credit)',
    stacks: [
      { denomination: 500, count: 4, label: '4 Blue (500) = 2,000 Chips' },
      { denomination: 100, count: 10, label: '10 Black (100) = 1,000 Chips' },
      { denomination: 25, count: 8, label: '8 Green (25) = 200 Chips' },
    ],
    options: [
      { id: 'a', label: '3,000 Chips' },
      { id: 'b', label: '3,200 Chips' },
      { id: 'c', label: '3,400 Chips' },
      { id: 'd', label: '2,800 Chips' },
    ],
    correctId: 'b',
    explanation: '4 x 500 = 2,000; 10 x 100 = 1,000; 8 x 25 = 200. Total stack = 3,200 chips.',
  },
  {
    id: 'stack-6',
    mode: 'stack',
    badge: 'Stack Speed Count',
    prompt: 'You Are Ready To Color Up Your Small Chips At The Table: 15 Red (5) Chips Plus 10 White (1) Chips. Which Clean Exchange Equals Your Exact Value?',
    stakes: '1/2 Live Ring (Play-Credit)',
    stacks: [
      { denomination: 5, count: 15, label: '15 Red (5) = 75 Chips' },
      { denomination: 1, count: 10, label: '10 White (1) = 10 Chips' },
    ],
    options: [
      { id: 'a', label: '3 Green (25) + 2 Red (5) = 85 Chips' },
      { id: 'b', label: '3 Green (25) + 1 Red (5) = 80 Chips' },
      { id: 'c', label: '4 Green (25) = 100 Chips' },
      { id: 'd', label: '2 Green (25) + 5 Red (5) = 75 Chips' },
    ],
    correctId: 'a',
    explanation: '15 x 5 = 75, plus 10 x 1 = 10 -> 85 chips total. That exchanges cleanly into three 25-value green chips (75) plus two 5-value red chips (10).',
  },

  // ─── MODE 2: BIG BLIND CONVERTER (6) ──────────────────────────────────────
  {
    id: 'bb-1',
    mode: 'bb',
    badge: 'Big Blind Converter',
    prompt: 'You Sit At A 1/2 Ring Game With 200 Chips (Two Full Barrels Of Red Chips). How Many Big Blinds Is Your Stack?',
    stakes: '1/2 Ring (BB = 2)',
    stacks: [
      { denomination: 5, count: 40, label: '2 Barrels Of 20 Red (5) = 200 Chips' },
    ],
    options: [
      { id: 'a', label: '50 BB' },
      { id: 'b', label: '100 BB' },
      { id: 'c', label: '200 BB' },
      { id: 'd', label: '75 BB' },
    ],
    correctId: 'b',
    explanation: 'Divide your total stack by the Big Blind: 200 / 2 = 100 BB. A 100 BB buy-in is the classic deep ring-game standard.',
  },
  {
    id: 'bb-2',
    mode: 'bb',
    badge: 'Big Blind Converter',
    prompt: 'In A 1/3 Ring Game, Your Stack Totals 180 Chips (4 Green 25-Chips + 16 Red 5-Chips) And Your Opponent Covers You With 450 Chips. What Is The Effective Stack In Big Blinds?',
    stakes: '1/3 Ring (BB = 3)',
    stacks: [
      { denomination: 25, count: 4, label: '4 Green (25) = 100 Chips' },
      { denomination: 5, count: 16, label: '16 Red (5) = 80 Chips' },
    ],
    options: [
      { id: 'a', label: '150 BB' },
      { id: 'b', label: '90 BB' },
      { id: 'c', label: '60 BB' },
      { id: 'd', label: '45 BB' },
    ],
    correctId: 'c',
    explanation: 'Your stack is 4 x 25 (100) + 16 x 5 (80) = 180 chips. Between you and this opponent, the smaller stack sets the effective stack. Divide 180 by the 3-chip big blind. 180 / 3 = 60 BB.',
  },
  {
    id: 'bb-3',
    mode: 'bb',
    badge: 'Big Blind Converter',
    prompt: 'Tournament Blinds Just Jumped To 300/600 (600-Chip Big Blind Ante). You Hold 9,000 Chips. How Many Big Blinds Deep Are You?',
    stakes: 'MTT Level 7 (BB = 600)',
    stacks: [
      { denomination: 1000, count: 8, label: '8 Cyan (1,000) = 8,000 Chips' },
      { denomination: 500, count: 2, label: '2 Blue (500) = 1,000 Chips' },
    ],
    options: [
      { id: 'a', label: '10 BB (Danger Zone)' },
      { id: 'b', label: '15 BB (Short Stack)' },
      { id: 'c', label: '30 BB (Mid Stack)' },
      { id: 'd', label: '20 BB (Re-Steal Zone)' },
    ],
    correctId: 'b',
    explanation: '9,000 / 600 = 15 BB. At 15 BB, small raises and all-ins can both be reasonable. Consider your seat, the other stacks and the payouts.',
  },
  {
    id: 'bb-4',
    mode: 'bb',
    badge: 'Big Blind Converter',
    prompt: 'At 2/5 Ring Blinds, A Player Opens To 20 Chips. How Many Big Blinds Is Their Preflop Raise?',
    stakes: '2/5 Ring (BB = 5)',
    stacks: [
      { denomination: 5, count: 4, label: 'Open Raise: 4 Red (5) = 20 Chips' },
    ],
    options: [
      { id: 'a', label: '2 BB' },
      { id: 'b', label: '3 BB' },
      { id: 'c', label: '4 BB' },
      { id: 'd', label: '5 BB' },
    ],
    correctId: 'c',
    explanation: '20 / 5 Big Blind = 4 BB. Thinking in Big Blinds lets your strategy transfer effortlessly across every table stake.',
  },
  {
    id: 'bb-5',
    mode: 'bb',
    badge: 'Big Blind Converter',
    prompt: 'You Hold 4,500 Chips At Blinds 250/500 In An MTT. How Many Big Blinds Do You Have, And Which Stack Gear Applies?',
    stakes: 'MTT Bubble (BB = 500)',
    stacks: [
      { denomination: 1000, count: 4, label: '4 Cyan (1,000) = 4,000 Chips' },
      { denomination: 500, count: 1, label: '1 Blue (500) = 500 Chips' },
    ],
    options: [
      { id: 'a', label: '9 BB - Push Or Fold Gear' },
      { id: 'b', label: '18 BB - Standard Raise-Fold Gear' },
      { id: 'c', label: '12 BB - Deep Implied Odds Gear' },
      { id: 'd', label: '6 BB - Slowplay Trap Gear' },
    ],
    correctId: 'a',
    explanation: '4,500 / 500 = 9 BB. At 9 BB a push-or-fold chart can help. Account for who is left to act and how close you are to a payout.',
  },
  {
    id: 'bb-6',
    mode: 'bb',
    badge: 'Big Blind Converter',
    prompt: 'In A 1/2 Ring Game With A Live 4-Chip Under-The-Gun Straddle, How Many Live Straddles Does Your 240-Chip Stack Contain?',
    stakes: '1/2 + 4-Chip UTG Straddle',
    stacks: [
      { denomination: 25, count: 8, label: '8 Green (25) = 200 Chips' },
      { denomination: 5, count: 8, label: '8 Red (5) = 40 Chips' },
    ],
    options: [
      { id: 'a', label: '120 Straddles' },
      { id: 'b', label: '80 Straddles' },
      { id: 'c', label: '60 Straddles' },
      { id: 'd', label: '40 Straddles' },
    ],
    correctId: 'c',
    explanation: 'The big blind stays at 2 chips, so you have 120 BB. Measured in live straddles, your stack is 240 ÷ 4 = 60 straddles.',
  },

  // ─── MODE 3: POT & LEGAL RAISE MATH (6) ───────────────────────────────────
  {
    id: 'pot-1',
    mode: 'pot',
    badge: 'Pot & Raise Math',
    prompt: 'At 1/2 Ring Blinds, UTG Limps (2 Chips), Cutoff Raises To 10 Chips, Button Calls 10 Chips, Small Blind Folds (1 Chip), Big Blind Calls 8 More For A Total Of 10 Chips, UTG Folds (2 Chips). What Is The Flop Pot?',
    stakes: '1/2 Ring · 3-Way Flop',
    stacks: [
      { denomination: 5, count: 6, label: '3 Players x 10 = 30 Chips' },
      { denomination: 1, count: 3, label: 'Dead SB (1) + Dead UTG Limp (2) = 3 Chips' },
    ],
    options: [
      { id: 'a', label: '30 Chips' },
      { id: 'b', label: '33 Chips' },
      { id: 'c', label: '35 Chips' },
      { id: 'd', label: '27 Chips' },
    ],
    correctId: 'b',
    explanation: 'Never forget dead chips! Three active players put in 10 chips each (30), plus the folded Small Blind (1) and folded UTG limp (2) = 33 chips in the pot.',
  },
  {
    id: 'pot-2',
    mode: 'pot',
    badge: 'Pot & Raise Math',
    prompt: 'On The Flop, Player A Bets 15 Chips. Player B Raises To 40 Chips (15 Call + 25 Raise Increment). What Is The Minimum Full Re-Raise Total For Player C?',
    stakes: 'Minimum Raise Rule',
    stacks: [
      { denomination: 5, count: 3, label: 'Original Bet: 3 Red (5) = 15 Chips' },
      { denomination: 25, count: 1, label: 'Raise Increment: 1 Green (25) = 25 Chips' },
    ],
    options: [
      { id: 'a', label: '55 Chips' },
      { id: 'b', label: '65 Chips' },
      { id: 'c', label: '80 Chips' },
      { id: 'd', label: '50 Chips' },
    ],
    correctId: 'b',
    explanation: 'The minimum re-raise must match at least the PREVIOUS raise increment, not double the total! 40 - 15 = 25-chip increment. 40 + 25 = 65 chips for a full reraise. A shorter all-in may be legal.',
  },
  {
    id: 'pot-3',
    mode: 'pot',
    badge: 'Pot & Raise Math',
    prompt: 'The Flop Pot Totals 60 Chips (2 Green 25-Chips + 2 Red 5-Chips). You Want To Make A Disciplined One-Third (33%) Continuation Bet On A Dry K-7-2 Rainbow Board. How Many Chips Do You Bet?',
    stakes: 'C-Bet Sizing Math',
    stacks: [
      { denomination: 25, count: 2, label: '2 Green (25) = 50 Chips' },
      { denomination: 5, count: 2, label: '2 Red (5) = 10 Chips' },
    ],
    options: [
      { id: 'a', label: '15 Chips' },
      { id: 'b', label: '20 Chips' },
      { id: 'c', label: '30 Chips' },
      { id: 'd', label: '40 Chips' },
    ],
    correctId: 'b',
    explanation: 'The pot holds 50 + 10 = 60 chips. One-third of 60 chips is 20 chips (4 red 5-chips). Small 25%-33% pot bets shine on dry, high-card boards where the preflop raiser holds a strong range advantage.',
  },
  {
    id: 'pot-4',
    mode: 'pot',
    badge: 'Pot & Raise Math',
    prompt: 'At 1/3 Ring Blinds, Two Players Limp (3 Chips Each) Before You On The Button. Using This Practice Formula (3 BB + 1 BB Per Limper), What Is Your Raise Size?',
    stakes: '1/3 Isolation Sizing',
    stacks: [
      { denomination: 5, count: 3, label: '3 BB Base (9) + 2 Limpers (6) = 15 Chips' },
    ],
    options: [
      { id: 'a', label: '9 Chips' },
      { id: 'b', label: '12 Chips' },
      { id: 'c', label: '15 Chips' },
      { id: 'd', label: '21 Chips' },
    ],
    correctId: 'c',
    explanation: 'Base 3 BB open (9 chips) + 1 BB per limper (2 x 3 = 6 chips) = 15 chips (3 red chips). A larger raise may narrow the field, though several players could still call.',
  },
  {
    id: 'pot-5',
    mode: 'pot',
    badge: 'Pot & Raise Math',
    prompt: 'On The Turn The Pot Is 100 Chips And Your Opponent Bets 50 Chips (Half Pot). You Match With A 50-Chip Call. How Many Chips Will Be In The River Pot?',
    stakes: 'River Pot Projection',
    stacks: [
      { denomination: 100, count: 1, label: 'Turn Pot: 1 Black (100) = 100 Chips' },
      { denomination: 25, count: 2, label: 'Villain Bet: 2 Green (25) = 50 Chips' },
      { denomination: 25, count: 2, label: 'Your Call: 2 Green (25) = 50 Chips' },
    ],
    options: [
      { id: 'a', label: '150 Chips' },
      { id: 'b', label: '175 Chips' },
      { id: 'c', label: '200 Chips' },
      { id: 'd', label: '250 Chips' },
    ],
    correctId: 'c',
    explanation: 'Starting pot (100 chips) + opponent bet (50 chips) + your call (50 chips) = 200 chips going to the river. Projecting the next street pot prevents accidental SPR blunders.',
  },
  {
    id: 'pot-6',
    mode: 'pot',
    badge: 'Pot & Raise Math',
    prompt: 'In A 1/2 Ring Hand, You Face A 12-Chip Bet And Toss A Single Silent 25-Value Green Chip Across The Line Without Speaking. How Does The Dealer Rule Your Action?',
    stakes: 'Live One-Chip Rule',
    stacks: [
      { denomination: 25, count: 1, label: '1 Silent Green (25) = 25 Chips' },
    ],
    options: [
      { id: 'a', label: 'A Binding Call Of 12 Chips (You Get 13 Chips Change)' },
      { id: 'b', label: 'A Legal Raise To 25 Chips' },
      { id: 'c', label: 'A Minimum Raise To 24 Chips' },
      { id: 'd', label: 'A Dead Hand Violation' },
    ],
    correctId: 'a',
    explanation: 'Under the standard one-chip rule, this is a call for 12 chips. Announce a raise before putting out a single oversized chip. Check the local rules before you play.',
  },
];

const VALID_CHIP_MODES = new Set(['all', 'stack', 'bb', 'pot']);
const CHIPS_PERSONAL_BEST_KEY = 'sp-academy-chips-endless-best';

const BLIND_LEVELS = [
  { label: '1/2 Play-Credit Ring', bb: 2 },
  { label: '1/3 Play-Credit Ring', bb: 3 },
  { label: '2/5 Play-Credit Ring', bb: 5 },
];

function generateEndlessChipDrill(roundNum) {
  const blind = BLIND_LEVELS[Math.floor(Math.random() * BLIND_LEVELS.length)];
  const stacks = [];
  let total = 0;

  // Higher stakes include more black (100) and green (25) chips
  const includeBlack = blind.bb >= 5 ? Math.random() < 0.75 : Math.random() < 0.4;
  if (includeBlack) {
    const blackQty = Math.floor(Math.random() * 4) + 1; // 1-4 black 100 chips
    stacks.push({
      denomination: 100,
      count: blackQty,
      label: `${countLabel(blackQty, 'Black (100) Chip')}`,
    });
    total += blackQty * 100;
  }

  const includeGreen = Math.random() < 0.8;
  if (includeGreen) {
    const greenBarrels = Math.random() < 0.25 ? 1 : 0;
    const greenLoose = Math.floor(Math.random() * 8) + (greenBarrels ? 0 : 2); // 2-9 loose or 1 barrel + loose
    const greenQty = greenBarrels * 20 + greenLoose;
    const desc = greenBarrels
      ? greenLoose > 0
        ? `1 Barrel (20) + ${greenLoose} Loose Green (25)`
        : '1 Full Barrel Of 20 Green (25)'
      : `${greenQty} Loose Green (25)`;
    stacks.push({
      denomination: 25,
      count: greenQty,
      label: desc,
    });
    total += greenQty * 25;
  }

  // Always include red (5) barrel(s) + optional loose chips
  const redBarrels = Math.floor(Math.random() * 2) + 1; // 1-2 barrels of 20
  const redLoose = Math.random() < 0.65 ? Math.floor(Math.random() * 9) + 1 : 0;
  const redQty = redBarrels * 20 + redLoose;
  const redDesc =
    redLoose > 0
      ? `${countLabel(redBarrels, 'Barrel')} (${redBarrels * 20}) + ${redLoose} Loose Red (5)`
      : `${countLabel(redBarrels, 'Full Barrel')} Of 20 Red (5)`;
  stacks.push({
    denomination: 5,
    count: redQty,
    label: redDesc,
  });
  total += redQty * 5;

  const includeWhite = Math.random() < 0.65;
  if (includeWhite) {
    const whiteQty = Math.floor(Math.random() * 14) + 2; // 2-15 loose 1 chips
    stacks.push({
      denomination: 1,
      count: whiteQty,
      label: `${whiteQty} Loose White (1)`,
    });
    total += whiteQty;
  }

  // Build 3 close plausible distractors around exact total
  const stepPool = includeWhite
    ? [-25, -15, -10, -5, 5, 10, 15, 25, 30, -20, 20, 50]
    : [-100, -50, -25, -20, -15, -10, 10, 15, 20, 25, 50, 75, 100];
  const shuffledSteps = [...stepPool].sort(() => Math.random() - 0.5);
  const distractorTotals = new Set();
  for (let i = 0; i < shuffledSteps.length && distractorTotals.size < 3; i += 1) {
    const cand = total + shuffledSteps[i];
    if (cand > 20 && cand !== total) {
      distractorTotals.add(cand);
    }
  }
  let fallbackOffset = 15;
  while (distractorTotals.size < 3) {
    const cand = total + fallbackOffset;
    if (cand !== total) distractorTotals.add(cand);
    fallbackOffset += 15;
  }

  const allValues = [total, ...Array.from(distractorTotals)].sort(() => Math.random() - 0.5);
  const keys = ['a', 'b', 'c', 'd'];
  let correctId = 'a';
  const options = allValues.map((val, idx) => {
    const id = keys[idx];
    if (val === total) correctId = id;
    return { id, label: `${val.toLocaleString('en-US')} Chips` };
  });

  const breakdown = stacks
    .map((s) => `${s.count} x ${s.denomination} = ${(s.count * s.denomination).toLocaleString('en-US')} Chips`)
    .join(' + ');
  const bbDepth = (total / blind.bb).toFixed(1);

  return {
    id: `rush-${roundNum}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    mode: 'endless',
    badge: `Casino Chip Rush #${roundNum}`,
    stakes: `${blind.label} (BB = ${blind.bb})`,
    prompt: `Count This ${blind.label} Stack As Fast As You Can. What Is The Exact Chip Total?`,
    stacks,
    options,
    correctId,
    explanation: `Count biggest denomination down: ${breakdown} = ${total.toLocaleString('en-US')} Chips total (${bbDepth} BB at ${blind.label}).`,
  };
}

export default function ChipStackSpeedLab({ initialMode = 'all', onComplete, soundEnabled = true, scoreOwner = null }) {
  const haptic = useHaptics();
  const arenaTheme = useClubArenaTableTheme();
  const [prefs] = useAcademyPrefs();
  const [labMode, setLabMode] = useState(initialMode === 'endless' ? 'endless' : 'curated');
  const safeInitMode = VALID_CHIP_MODES.has(initialMode) ? initialMode : 'all';
  const [mode, setMode] = useState(safeInitMode);
  const [index, setIndex] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [answered, setAnswered] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [muted, setMuted] = useState(() => !soundEnabled || Boolean(prefs.soundMuted));
  const [completedSent, setCompletedSent] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    setMuted(!soundEnabled || Boolean(prefs.soundMuted));
  }, [soundEnabled, prefs.soundMuted]);

  // Endless Casino Chip Rush state
  const [rushRound, setRushRound] = useState(1);
  const [rushDrill, setRushDrill] = useState(() => generateEndlessChipDrill(1));
  const [rushSelectedId, setRushSelectedId] = useState(null);
  const [rushAnswered, setRushAnswered] = useState(0);
  const [rushCorrect, setRushCorrect] = useState(0);
  const [rushStreak, setRushStreak] = useState(0);
  const [rushBestStreak, setRushBestStreak] = useState(0);
  const [personalBestStreak, setPersonalBestStreak] = useState(0);
  const lastPersistedRushRef = useRef(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = Number(localStorage.getItem(labBestKey(CHIPS_PERSONAL_BEST_KEY, scoreOwner)) || 0);
      if (Number.isFinite(saved) && saved > 0) setPersonalBestStreak(saved);
    } catch (_) {}
  }, []);

  useEffect(() => {
    if (initialMode === 'endless') {
      setLabMode('endless');
    } else if (VALID_CHIP_MODES.has(initialMode)) {
      setLabMode('curated');
      setMode(initialMode);
      setIndex(0);
      setSelectedId(null);
    }
  }, [initialMode]);

  const persistCuratedChipRun = useCallback((correctCount, totalCount, bestStreak, durationSec) =>
    reportAcademyLabRun(onComplete, {
      labId: 'chip-stack-speed', mode: 'curated', correctCount, totalCount, bestStreak, durationSec, completed: true,
    }), [onComplete]);

  const persistEndlessChipRun = useCallback((correctCount, totalCount, bestStreak, durationSec, completed = false) => {
    if (totalCount < 5 || totalCount === lastPersistedRushRef.current) return;
    lastPersistedRushRef.current = totalCount;
    return reportAcademyLabRun(onComplete, {
      labId: 'chip-stack-speed', mode: 'endless_chip_rush', correctCount, totalCount, bestStreak, durationSec, completed,
    });
  }, [onComplete]);

  const filteredDrills = useMemo(
    () => (mode === 'all' ? DRILLS : DRILLS.filter((d) => d.mode === mode)),
    [mode]
  );

  const isEndless = labMode === 'endless';
  const drill = isEndless ? rushDrill : filteredDrills[index % filteredDrills.length] || DRILLS[0];
  const activeSelectedId = isEndless ? rushSelectedId : selectedId;
  const activeAnswered = isEndless ? rushAnswered : answered;
  const activeCorrect = isEndless ? rushCorrect : correct;
  const activeStreak = isEndless ? rushStreak : streak;
  const activeBestStreak = isEndless ? rushBestStreak : bestStreak;
  const isRevealed = activeSelectedId !== null;
  const isCorrect = activeSelectedId === drill.correctId;

  // Pause stopwatch automatically while reading feedback so explanation review never inflates speed time
  useEffect(() => {
    if (isRevealed) return undefined;
    const id = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [isRevealed]);

  const handleSelect = useCallback(
    (optId) => {
      if (isRevealed) return;
      if (isEndless) {
        setRushSelectedId(optId);
        const nextAnswered = rushAnswered + 1;
        const ok = optId === drill.correctId;
        const nextCorrect = ok ? rushCorrect + 1 : rushCorrect;
        setRushAnswered(nextAnswered);
        setRushCorrect(nextCorrect);
        let nextBest = rushBestStreak;
        if (ok) {
          const ns = rushStreak + 1;
          setRushStreak(ns);
          nextBest = Math.max(rushBestStreak, ns);
          setRushBestStreak(nextBest);
          if (nextBest > personalBestStreak) {
            setPersonalBestStreak(nextBest);
            try {
              if ((getAuthUser()?.id || null) === scoreOwner) {
                localStorage.setItem(labBestKey(CHIPS_PERSONAL_BEST_KEY, scoreOwner), String(nextBest));
              }
            } catch (_) {}
          }
          if (!muted) trainingSounds.play('correct');
          haptic('success');
        } else {
          setRushStreak(0);
          if (!muted) trainingSounds.play('incorrect');
          haptic('medium');
        }
        if (nextAnswered >= ROUND_TARGET && !completedSent) {
          setCompletedSent(true);
          persistEndlessChipRun(nextCorrect, nextAnswered, nextBest, elapsedSec, true);
        } else if (nextAnswered >= 5 && nextAnswered % 5 === 0) {
          persistEndlessChipRun(nextCorrect, nextAnswered, nextBest, elapsedSec);
        }
        return;
      }

      setSelectedId(optId);
      const nextAnswered = answered + 1;
      const ok = optId === drill.correctId;
      const nextCorrect = ok ? correct + 1 : correct;
      const nextStreak = ok ? streak + 1 : 0;
      const nextBest = Math.max(bestStreak, nextStreak);
      setAnswered(nextAnswered);
      setCorrect(nextCorrect);
      setStreak(nextStreak);
      setBestStreak(nextBest);
      if (ok) {
        if (!muted) trainingSounds.play('correct');
        haptic('success');
      } else {
        if (!muted) trainingSounds.play('incorrect');
        haptic('medium');
      }
      if (nextAnswered >= ROUND_TARGET && !completedSent) {
        setCompletedSent(true);
        persistCuratedChipRun(nextCorrect, nextAnswered, nextBest, elapsedSec);
      }
    },
    [
      isRevealed,
      isEndless,
      rushAnswered,
      rushCorrect,
      rushStreak,
      rushBestStreak,
      personalBestStreak,
      elapsedSec,
      persistEndlessChipRun,
      persistCuratedChipRun,
      answered,
      correct,
      streak,
      bestStreak,
      drill.correctId,
      muted,
      haptic,
      completedSent,
      onComplete,
    ]
  );

  const handleNext = useCallback(() => {
    haptic('light');
    if (isEndless) {
      const nextRound = rushRound + 1;
      setRushRound(nextRound);
      setRushSelectedId(null);
      setRushDrill(generateEndlessChipDrill(nextRound));
      return;
    }
    setSelectedId(null);
    setIndex((i) => (i + 1) % filteredDrills.length);
  }, [haptic, isEndless, rushRound, filteredDrills.length]);

  const handleReset = useCallback(() => {
    haptic('light');
    if (isEndless) {
      if (rushAnswered >= 5) {
        persistEndlessChipRun(rushCorrect, rushAnswered, rushBestStreak, elapsedSec);
      }
      lastPersistedRushRef.current = 0;
      setRushRound(1);
      setRushDrill(generateEndlessChipDrill(1));
      setRushSelectedId(null);
      setRushAnswered(0);
      setRushCorrect(0);
      setRushStreak(0);
      setRushBestStreak(0);
      setCompletedSent(false);
      setElapsedSec(0);
      return;
    }
    setIndex(0);
    setSelectedId(null);
    setAnswered(0);
    setCorrect(0);
    setStreak(0);
    setBestStreak(0);
    setCompletedSent(false);
    setElapsedSec(0);
  }, [haptic, isEndless, rushAnswered, rushCorrect, rushBestStreak, elapsedSec, persistEndlessChipRun]);

  useEffect(() => {
    function onKey(e) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target?.isContentEditable) return;
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (!isRevealed) {
        const idxMap = { '1': 0, '2': 1, '3': 2, '4': 3 };
        if (e.key in idxMap && drill.options[idxMap[e.key]]) {
          handleSelect(drill.options[idxMap[e.key]].id);
        }
      } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
        handleNext();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isRevealed, drill.options, handleSelect, handleNext]);

  const accuracyPct = activeAnswered > 0 ? Math.round((activeCorrect / activeAnswered) * 100) : 0;

  return (
    <section
      aria-label="Live Casino Chip-Stack And Pot Counting Speed Drill"
      style={{
        padding: 18,
        borderRadius: 8,
        background: '#0B1220',
        border: '1px solid rgba(0, 212, 255, 0.28)',
        color: '#F1F5F9',
        display: 'grid',
        gap: 16,
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Coins size={20} color="#00D4FF" aria-hidden="true" />
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#F8FAFC' }}>
              Chip-Stack &amp; Pot Counting Speed Lab
            </h2>
            <span style={{ fontSize: 'var(--academy-copy, 1.125rem)', color: '#94A3B8' }}>
              Read Barrels Of 20, Convert Stacks To Big Blinds, And Count Mixed Pots Fast
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 'var(--academy-detail, 1rem)', fontWeight: 700, padding: '6px 10px', borderRadius: 6, background: 'rgba(255,255,255,0.05)', color: '#CBD5E1', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Clock size={13} color="#00D4FF" aria-hidden="true" /> {elapsedSec}s
          </span>
          <span style={{ fontSize: 'var(--academy-detail, 1rem)', fontWeight: 700, padding: '6px 10px', borderRadius: 6, background: 'rgba(74, 222, 128, 0.12)', color: '#86EFAC' }}>
            {activeCorrect}/{activeAnswered} ({accuracyPct}%)
          </span>
          <span style={{ fontSize: 'var(--academy-detail, 1rem)', fontWeight: 700, padding: '6px 10px', borderRadius: 6, background: 'rgba(56, 189, 248, 0.12)', color: '#BAE6FD', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Flame size={13} aria-hidden="true" /> Streak: {activeStreak}
          </span>
          {isEndless && personalBestStreak > 0 && (
            <span style={{ fontSize: 'var(--academy-detail, 1rem)', fontWeight: 700, padding: '6px 10px', borderRadius: 6, background: 'rgba(0, 212, 255, 0.12)', color: '#00D4FF', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Award size={13} aria-hidden="true" /> {scoreOwner ? 'Personal Best' : 'Device Best'}: {personalBestStreak}
            </span>
          )}
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Unmute lab audio' : 'Mute lab audio'}
            style={{
              minWidth: 44,
              minHeight: 44,
              borderRadius: 6,
              border: '1px solid rgba(148,163,184,0.25)',
              background: 'rgba(255,255,255,0.04)',
              color: '#E2E8F0',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {muted ? <VolumeX size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
          </button>
          <button
            type="button"
            onClick={handleReset}
            aria-label="Reset drill"
            style={{
              minWidth: 44,
              minHeight: 44,
              borderRadius: 6,
              border: '1px solid rgba(148,163,184,0.25)',
              background: 'rgba(255,255,255,0.04)',
              color: '#E2E8F0',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <RotateCcw size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Primary Mode Toggle: Curated Rounds vs Endless Casino Chip Rush */}
      <div
        role="group"
        aria-label="Chip stack lab mode"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 8,
          padding: 4,
          borderRadius: 8,
          background: '#06101F',
          border: '1px solid rgba(148,163,184,0.22)',
        }}
      >
        <button
          type="button"
          aria-pressed={!isEndless}
          onClick={() => {
            haptic('light');
            setLabMode('curated');
          }}
          style={{
            minHeight: 44,
            padding: '8px 12px',
            borderRadius: 6,
            border: !isEndless ? '1px solid #00D4FF' : '1px solid transparent',
            background: !isEndless ? 'rgba(0, 212, 255, 0.16)' : 'transparent',
            color: !isEndless ? '#00D4FF' : '#94A3B8',
            fontSize: 'var(--academy-copy, 1.125rem)',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 7,
          }}
        >
          <Layers size={15} aria-hidden="true" />
          <span>Curated Rounds</span>
        </button>
        <button
          type="button"
          aria-pressed={isEndless}
          onClick={() => {
            haptic('light');
            setLabMode('endless');
          }}
          style={{
            minHeight: 44,
            padding: '8px 12px',
            borderRadius: 6,
            border: isEndless ? '1px solid #00D4FF' : '1px solid transparent',
            background: isEndless ? 'rgba(0, 212, 255, 0.16)' : 'transparent',
            color: isEndless ? '#00D4FF' : '#94A3B8',
            fontSize: 'var(--academy-copy, 1.125rem)',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 7,
          }}
        >
          <InfinityIcon size={15} aria-hidden="true" />
          <span>Endless Casino Chip Rush</span>
        </button>
      </div>

      {/* Mode Filter Row (Curated Rounds Only) */}
      {!isEndless && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {MODE_META.map((m) => {
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  haptic('light');
                  setMode(m.id);
                  setIndex(0);
                  setSelectedId(null);
                }}
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: active ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.22)',
                  background: active ? 'rgba(0, 212, 255, 0.16)' : 'rgba(255,255,255,0.03)',
                  color: active ? '#E0F2FE' : '#CBD5E1',
                  fontSize: 'var(--academy-copy, 1.125rem)',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Progress Bar */}
      <div style={{ display: 'grid', gap: 6 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--academy-detail, 1rem)', color: '#94A3B8' }}>
          <span>
            {isEndless
              ? `Endless Round #${rushRound} · Procedural Casino Stacks`
              : `Drill ${(index % filteredDrills.length) + 1} Of ${filteredDrills.length}`}
          </span>
          <span>
            {isEndless
              ? `Completed: ${countLabel(rushAnswered, 'Round')} · Best Streak: ${Math.max(activeBestStreak, personalBestStreak)}`
              : `Round Goal: ${Math.min(answered, ROUND_TARGET)}/${countLabel(ROUND_TARGET, 'Drill')}${
                  bestStreak > 1 ? ` · Best Streak: ${bestStreak}` : ''
                }`}
          </span>
        </div>
        <div style={{ height: 8, borderRadius: 6, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
          <div
            style={{
              height: '100%',
              width: `${Math.min(
                100,
                ((isEndless ? rushAnswered % 5 || (rushAnswered >= 5 ? 5 : 0) : answered) /
                  (isEndless ? 5 : ROUND_TARGET)) *
                  100
              )}%`,
              background: '#00D4FF',
              transition: 'width 0.25s ease',
            }}
          />
        </div>
      </div>

      {completedSent && (
        <div
          role="status"
          style={{
            padding: 12,
            borderRadius: 6,
            background: 'rgba(74, 222, 128, 0.12)',
            border: '1px solid rgba(74, 222, 128, 0.35)',
            color: '#86EFAC',
            fontSize: 'var(--academy-copy, 1.125rem)',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Award size={16} aria-hidden="true" />
          <span>
            {isEndless
              ? 'Endless Milestone Reached! Every 5 Rounds Auto-Saves Your Casino Chip Rush Run.'
              : `Lab Goal Complete! Keep Drilling All ${countLabel(DRILLS.length, 'Scenario')} To Build Instant Live Chip-Reading Reflexes.`}
          </span>
        </div>
      )}

      {/* Visual Chip Table Panel */}
      <div
        style={{
          padding: 18,
          borderRadius: 8,
          background: '#06101F',
          border: '1px solid rgba(0, 212, 255, 0.22)',
          display: 'grid',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 'var(--academy-detail, 1rem)', fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Layers size={14} aria-hidden="true" /> {drill.badge}
          </span>
          <span style={{ fontSize: 'var(--academy-detail, 1rem)', fontWeight: 700, color: '#BAE6FD', padding: '4px 10px', borderRadius: 6, background: 'rgba(56, 189, 248, 0.14)' }}>
            {drill.stakes}
          </span>
        </div>

        <p style={{ margin: 0, fontSize: 'var(--academy-copy, 1.125rem)', fontWeight: 700, color: '#F8FAFC', lineHeight: 1.5 }}>
          {drill.prompt}
        </p>

        {/* Rendered Casino Chips */}
        <div
          data-four-color-deck={prefs.fourColorDeck ? 'true' : 'false'}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 16,
            padding: '14px 16px',
            borderRadius: 8,
            background:
              arenaTheme?.feltLayers ||
              'radial-gradient(ellipse at center, #132A2E 0%, #0D1928 70%, #0A111D 100%)',
            border: '1px solid rgba(148,163,184,0.24)',
          }}
        >
          {drill.stacks.map((st, sIdx) => (
            <div
              key={sIdx}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '6px 10px',
                borderRadius: 6,
                background: 'rgba(6, 16, 31, 0.72)',
                border: '1px solid rgba(148, 163, 184, 0.2)',
              }}
            >
              <Chip denomination={st.denomination} size="large" animate={false} />
              <div>
                <strong style={{ display: 'block', fontSize: 'var(--academy-copy, 1.125rem)', color: '#F8FAFC' }}>{st.label}</strong>
                <span style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#CBD5E1' }}>
                  Denom: {st.denomination} · Qty: {st.count}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* 4 Answer Choices */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
          {drill.options.map((opt, idx) => {
            const chosen = activeSelectedId === opt.id;
            const right = opt.id === drill.correctId;
            let border = '1px solid rgba(148,163,184,0.24)';
            let bg = 'rgba(255,255,255,0.03)';
            if (isRevealed && right) {
              border = '1px solid #4ADE80';
              bg = 'rgba(74, 222, 128, 0.16)';
            } else if (isRevealed && chosen && !right) {
              border = '1px solid #F87171';
              bg = 'rgba(248, 113, 113, 0.16)';
            }
            return (
              <button
                key={opt.id}
                type="button"
                disabled={isRevealed}
                onClick={() => handleSelect(opt.id)}
                style={{
                  minHeight: 48,
                  padding: '10px 14px',
                  borderRadius: 6,
                  border,
                  background: bg,
                  color: '#F8FAFC',
                  fontSize: 'var(--academy-copy, 1.125rem)',
                  fontWeight: 700,
                  textAlign: 'left',
                  cursor: isRevealed ? 'default' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span>
                  <span style={{ color: '#94A3B8', marginRight: 8 }}>{idx + 1}.</span>
                  {opt.label}
                </span>
                {isRevealed && right && <CheckCircle2 size={16} color="#4ADE80" aria-hidden="true" />}
                {isRevealed && chosen && !right && <XCircle size={16} color="#F87171" aria-hidden="true" />}
              </button>
            );
          })}
        </div>

        {/* Feedback */}
        {isRevealed && (
          <div
            style={{
              padding: 14,
              borderRadius: 6,
              background: isCorrect ? 'rgba(74, 222, 128, 0.1)' : 'rgba(248, 113, 113, 0.1)',
              border: isCorrect ? '1px solid rgba(74, 222, 128, 0.35)' : '1px solid rgba(248, 113, 113, 0.35)',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <div style={{ flex: '1 1 320px', fontSize: 'var(--academy-copy, 1.125rem)', color: '#E2E8F0', lineHeight: 1.55 }}>
              <strong style={{ color: isCorrect ? '#86EFAC' : '#FCA5A5', display: 'block', marginBottom: 4 }}>
                {isCorrect ? 'Exact Count!' : 'Review The Math:'}
              </strong>
              {drill.explanation}
            </div>
            <button
              type="button"
              onClick={handleNext}
              style={{
                minHeight: 44,
                padding: '0 16px',
                borderRadius: 6,
                border: 'none',
                background: '#00D4FF',
                color: '#06101F',
                fontWeight: 800,
                fontSize: 'var(--academy-copy, 1.125rem)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span>Next Drill</span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Quick Barrel Reference Bar */}
      <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94A3B8', display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        <span>Quick Table Reference (Barrel Of 20 · 1 / 5 / 25 / 100 / 500 Chips):</span>
        <strong style={{ color: '#E2E8F0' }}>20 X 1 White = 20 Chips</strong>
        <strong style={{ color: '#FCA5A5' }}>20 X 5 Red = 100 Chips</strong>
        <strong style={{ color: '#86EFAC' }}>20 X 25 Green = 500 Chips</strong>
        <strong style={{ color: '#BAE6FD' }}>20 X 100 Black = 2,000 Chips</strong>
        <strong style={{ color: '#38BDF8' }}>20 X 500 Blue = 10,000 Chips</strong>
      </div>
    </section>
  );
}
