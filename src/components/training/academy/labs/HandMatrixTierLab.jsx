import { labBestKey } from '../../../../lib/academy/learnerPractice.mjs';
import { getAuthUser } from '../../../../lib/authUtils';
import React, { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import {
  Grid3X3,
  Target,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Sparkles,
  RotateCcw,
  ChevronRight,
  ShieldAlert,
  Info,
  Award,
  Flame,
  Trophy,
  Zap,
} from 'lucide-react';
import Card from '../../Card';
import { trainingSounds } from '../../../../utils/trainingSounds';
import { useHaptics } from '../../../../hooks/useHaptics';
import { reportAcademyLabRun } from './reportAcademyLabRun';
import { countLabel } from '../../../../lib/format/countLabel.mjs';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';
import { resolveAcademyDeckStyle, useAcademyPrefs } from '../../../../lib/academy/academyPrefs';

const RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
const TOP_LEFT_RANKS = RANKS.slice(0, 7); // A, K, Q, J, T, 9, 8 (Pairs & Broadways)
const TOTAL_COMBOS = 1326;

// Accurate beginner 6-max opening ranges aligned 1:1 with Phase 3 Course 3.2 (UTG ⊂ HJ ⊂ CO ⊂ BTN)
export const SEAT_CONFIGS = [
  {
    id: 'UTG',
    label: 'UTG',
    subtitle: 'Under The Gun · Early',
    targetLabel: 'About 15%',
    accent: '#F87171',
    summary:
      'First to act with five players behind you. Stick to pairs 55+, suited Aces, suited broadways, AKo-AJo/KQo, and top suited connectors while folding KJo, QJo, and ATo out of position.',
    hands: new Set([
      'AA', 'KK', 'QQ', 'JJ', 'TT', '99', '88', '77', '66', '55',
      'AKs', 'AQs', 'AJs', 'ATs', 'A9s', 'A8s', 'A7s', 'A6s', 'A5s', 'A4s', 'A3s', 'A2s',
      'KQs', 'KJs', 'KTs', 'K9s',
      'QJs', 'QTs', 'Q9s',
      'JTs', 'J9s',
      'T9s', '98s',
      'AKo', 'AQo', 'AJo', 'KQo',
    ]),
  },
  {
    id: 'HJ',
    label: 'HJ',
    subtitle: 'Hijack · Middle',
    targetLabel: 'About 22%',
    accent: '#60A5FA',
    summary:
      'One seat closer to the Button. Expand cleanly by adding 44-33, suited K8s-K7s/Q8s/J8s/T8s, suited connectors 97s-54s, and offsuit broadways ATo, KJo, and QJo.',
    hands: new Set([
      'AA', 'KK', 'QQ', 'JJ', 'TT', '99', '88', '77', '66', '55', '44', '33',
      'AKs', 'AQs', 'AJs', 'ATs', 'A9s', 'A8s', 'A7s', 'A6s', 'A5s', 'A4s', 'A3s', 'A2s',
      'KQs', 'KJs', 'KTs', 'K9s', 'K8s', 'K7s',
      'QJs', 'QTs', 'Q9s', 'Q8s',
      'JTs', 'J9s', 'J8s',
      'T9s', 'T8s',
      '98s', '97s', '87s', '76s', '65s', '54s',
      'AKo', 'AQo', 'AJo', 'ATo',
      'KQo', 'KJo',
      'QJo',
    ]),
  },
  {
    id: 'CO',
    label: 'CO',
    subtitle: 'Cutoff · Late',
    targetLabel: 'About 28%',
    accent: '#38BDF8',
    summary:
      'Only the Button and Blinds remain behind you. Open every pocket pair (22+), suited Kings down to K5s, suited Queens down to Q7s, suited gappers, and A9o/KTo/QTo/JTo.',
    hands: new Set([
      'AA', 'KK', 'QQ', 'JJ', 'TT', '99', '88', '77', '66', '55', '44', '33', '22',
      'AKs', 'AQs', 'AJs', 'ATs', 'A9s', 'A8s', 'A7s', 'A6s', 'A5s', 'A4s', 'A3s', 'A2s',
      'KQs', 'KJs', 'KTs', 'K9s', 'K8s', 'K7s', 'K6s', 'K5s',
      'QJs', 'QTs', 'Q9s', 'Q8s', 'Q7s',
      'JTs', 'J9s', 'J8s', 'J7s',
      'T9s', 'T8s', 'T7s',
      '98s', '97s',
      '87s', '86s',
      '76s', '75s',
      '65s', '64s',
      '54s',
      'AKo', 'AQo', 'AJo', 'ATo', 'A9o',
      'KQo', 'KJo', 'KTo',
      'QJo', 'QTo',
      'JTo',
    ]),
  },
  {
    id: 'BTN',
    label: 'BTN',
    subtitle: 'Button · Best Seat',
    targetLabel: 'About 44.5%',
    accent: '#4ADE80',
    summary:
      'Guaranteed postflop position against the blinds. Your range widens dramatically to capture dead blinds with all suited Kings, suited Queens down to Q4s, all offsuit Aces, and connected offsuit hands while still folding K8o, Q7o, and 84o.',
    hands: new Set([
      'AA', 'KK', 'QQ', 'JJ', 'TT', '99', '88', '77', '66', '55', '44', '33', '22',
      'AKs', 'AQs', 'AJs', 'ATs', 'A9s', 'A8s', 'A7s', 'A6s', 'A5s', 'A4s', 'A3s', 'A2s',
      'KQs', 'KJs', 'KTs', 'K9s', 'K8s', 'K7s', 'K6s', 'K5s', 'K4s', 'K3s', 'K2s',
      'QJs', 'QTs', 'Q9s', 'Q8s', 'Q7s', 'Q6s', 'Q5s', 'Q4s',
      'JTs', 'J9s', 'J8s', 'J7s', 'J6s',
      'T9s', 'T8s', 'T7s', 'T6s',
      '98s', '97s', '96s',
      '87s', '86s', '85s',
      '76s', '75s',
      '65s', '64s',
      '54s', '53s',
      '43s',
      'AKo', 'AQo', 'AJo', 'ATo', 'A9o', 'A8o', 'A7o', 'A6o', 'A5o', 'A4o', 'A3o', 'A2o',
      'KQo', 'KJo', 'KTo', 'K9o',
      'QJo', 'QTo', 'Q9o',
      'JTo', 'J9o',
      'T9o', 'T8o',
      '98o', '87o',
    ]),
  },
];

const TIER_1_HANDS = new Set(['AA', 'KK', 'QQ', 'JJ', 'TT', 'AKs', 'AQs', 'AKo']);
const TIER_2_HANDS = new Set([
  '99', '88', '77', 'AJs', 'ATs', 'KQs', 'KJs', 'QJs', 'JTs', 'AQo', 'AJo', 'KQo',
]);
const TIER_3_HANDS = new Set([
  '66', '55', '44', '33', '22',
  'A9s', 'A8s', 'A7s', 'A6s', 'A5s', 'A4s', 'A3s', 'A2s',
  'KTs', 'K9s', 'QTs', 'Q9s', 'J9s', 'T9s', 'T8s', '98s', '87s', '76s', '65s', '54s',
  'ATo', 'KJo', 'KTo', 'QJo', 'QTo', 'JTo',
]);

function getHandCode(row, col) {
  if (row === col) return `${RANKS[row]}${RANKS[col]}`;
  if (col > row) return `${RANKS[row]}${RANKS[col]}s`;
  return `${RANKS[col]}${RANKS[row]}o`;
}

function getHandType(code) {
  if (code.length === 2) return 'pair';
  return code.endsWith('s') ? 'suited' : 'offsuit';
}

function getComboCount(code) {
  const type = getHandType(code);
  if (type === 'pair') return 6;
  if (type === 'suited') return 4;
  return 12;
}

function getHandTier(code) {
  if (TIER_1_HANDS.has(code)) {
    return {
      tier: 'Tier 1 · Premium',
      short: 'T1',
      color: '#4ADE80',
      bg: 'rgba(74, 222, 128, 0.22)',
      border: 'rgba(74, 222, 128, 0.55)',
    };
  }
  if (TIER_2_HANDS.has(code)) {
    return {
      tier: 'Tier 2 · Strong Core',
      short: 'T2',
      color: '#00D4FF',
      bg: 'rgba(0, 212, 255, 0.2)',
      border: 'rgba(0, 212, 255, 0.5)',
    };
  }
  if (TIER_3_HANDS.has(code)) {
    return {
      tier: 'Tier 3 · Playable / Speculative',
      short: 'T3',
      color: '#38BDF8',
      bg: 'rgba(56, 189, 248, 0.18)',
      border: 'rgba(56, 189, 248, 0.45)',
    };
  }
  if (SEAT_CONFIGS[3].hands.has(code)) {
    return {
      tier: 'Tier 4 · Late-Position Steal',
      short: 'T4',
      color: '#60A5FA',
      bg: 'rgba(59, 130, 246, 0.18)',
      border: 'rgba(59, 130, 246, 0.45)',
    };
  }
  return {
    tier: 'Tier 5 · Fold / Dominated Trap',
    short: 'T5',
    color: '#F87171',
    bg: 'rgba(248, 113, 113, 0.14)',
    border: 'rgba(248, 113, 113, 0.35)',
  };
}

function describeHand(code, seatConfig) {
  const isOpen = seatConfig.hands.has(code);
  const type = getHandType(code);
  const r1 = code[0];
  const r2 = code[1];
  const r1Idx = RANKS.indexOf(r1);
  const r2Idx = RANKS.indexOf(r2);
  const gap = Math.abs(r2Idx - r1Idx);
  const tierInfo = getHandTier(code);

  let playability = '';
  let dominanceNote = '';

  if (type === 'pair') {
    if (r1Idx <= 4) {
      playability = 'Monster made hand preflop with top-pair or overpair dominance on most flops.';
      dominanceNote = 'Low reverse implied odds - you dominate smaller pairs and single-pair hands.';
    } else {
      playability = 'Classic set-mining pocket pair. Flops a concealed three-of-a-kind about 1 in 8.5 times.';
      dominanceNote = 'Play cautiously if you miss your set; avoid paying off three streets with an underpair.';
    }
  } else if (type === 'suited') {
    if (r1 === 'A') {
      playability = 'Nut flush potential plus top-pair value. Suited wheel Aces (A5s-A2s) also make disguised straights.';
      dominanceNote =
        r2Idx <= 4
          ? 'Strong kicker reduces domination risk even against tight ranges.'
          : 'When you pair your Ace without a flush draw, exercise pot control against stronger Ace kickers.';
    } else if (gap <= 2 && r1Idx <= 9) {
      playability = 'High-visibility suited connector/gapper that makes disguised straights, flushes, and combo draws.';
      dominanceNote = 'Rarely dominated when it hits strong two-pair+ hands; shines most in position.';
    } else if (r1Idx <= 2) {
      playability = 'Suited high card with flush equity and top-pair upside in late position.';
      dominanceNote =
        r2Idx >= 6
          ? 'Watch for kicker domination if you flop top pair against early-position openers.'
          : 'Solid broadway playability across dry and connected textures.';
    } else {
      playability = 'Speculative suited holding that relies heavily on fold equity and flush draws.';
      dominanceNote = 'Weak high-card value means you mostly fold unless stealing from the Button.';
    }
  } else {
    // Offsuit
    if (r1Idx <= 1 && r2Idx <= 3) {
      playability = 'Premium offsuit broadway that flops strong top pairs with commanding kickers.';
      dominanceNote =
        code === 'AKo'
          ? 'Dominates AQ, AJ, KQ, and every weaker Ace or King.'
          : 'Strong open everywhere, but tighten up when facing early-position 3-bets (AK/AQ domination).';
    } else if (r1 === 'A' && r2Idx >= 5) {
      playability = 'Offsuit weak Ace - zero flush potential and vulnerable kicker.';
      dominanceNote =
        'High Reverse Implied Odds! Hitting an Ace often loses big pots to AK, AQ, AJ, AT, or A9.';
    } else if (r1Idx <= 3 && r2Idx >= 5) {
      playability = 'Classic dominated offsuit trap hand (big card + weak kicker, no suitedness).';
      dominanceNote =
        'Severe Reverse Implied Odds: when you pair your high card, opponents who continue frequently hold a better kicker.';
    } else if (gap === 1 && r1Idx <= 6) {
      playability = 'Offsuit connector with straight potential, playable mainly in late position steals.';
      dominanceNote = 'Without flush equity, realization drops steeply out of position.';
    } else {
      playability = 'Disconnected offsuit trash with poor equity realization and almost no nutted potential.';
      dominanceNote = 'Instant disciplined fold from every seat - saving chips preflop is pure profit.';
    }
  }

  const openReason = isOpen
    ? `OPENS from ${seatConfig.id}: Enough raw equity, playability, and fold equity against the remaining seats behind you.`
    : `FOLDS from ${seatConfig.id}: Too many players left to act behind you, raising the risk of facing 3-bets or playing a dominated hand out of position.`;

  return {
    code,
    combos: getComboCount(code),
    tierInfo,
    isOpen,
    playability,
    dominanceNote,
    openReason,
  };
}

// Mode B: Exact 10 hands specified in the prompt
const QUIZ_HANDS = [
  {
    id: 'kqo',
    code: 'KQo',
    cards: [
      { rank: 'K', suit: 'd' },
      { rank: 'Q', suit: 'c' },
    ],
    context: '6-Max Cash · Folded to you - overall starting hand tier?',
    correct: 'open',
    dominatedBy: ['AK', 'AQ', 'KK', 'QQ'],
    headline: 'Strong Broadway Open (Watch Out vs 3-Bets)',
    explanation:
      'KQo is strong enough to open from every seat in 6-max because it makes commanding top pairs against blinds. Its main Reverse Implied Odds risk only appears when calling tight 3-bets where AK and AQ dominate you.',
  },
  {
    id: 'a5o',
    code: 'A5o',
    cards: [
      { rank: 'A', suit: 's' },
      { rank: '5', suit: 'd' },
    ],
    context: '6-Max Cash · Folded to you - where does A5o belong?',
    correct: 'late',
    dominatedBy: ['AK', 'AQ', 'AJ', 'AT', 'A9', 'A8', 'A7', 'A6'],
    headline: 'Late Position Steal Only - Early-Seat Domination Trap',
    explanation:
      'Without the suitedness of A5s, A5o is a Reverse Implied Odds trap from UTG/HJ/CO: when an Ace hits the flop, stronger Aces win a big pot while worse hands fold. Reserve A5o strictly for Button blind steals.',
  },
  {
    id: 'jts',
    code: 'JTs',
    cards: [
      { rank: 'J', suit: 'h' },
      { rank: 'T', suit: 'h' },
    ],
    context: '6-Max Cash · Folded to you - how playable is JTs?',
    correct: 'open',
    dominatedBy: ['Rarely dominated when making straights & flushes'],
    headline: 'Premier Suited Connector - Open From All Seats',
    explanation:
      'JTs is the king of suited connectors. It flops massive straight draws, flush draws, and combo draws with high equity realization and very low Reverse Implied Odds compared to offsuit face-rag hands.',
  },
  {
    id: 'q7o',
    code: 'Q7o',
    cards: [
      { rank: 'Q', suit: 's' },
      { rank: '7', suit: 'c' },
    ],
    context: '6-Max Cash · Folded to you - open, late-only, or fold?',
    correct: 'fold',
    dominatedBy: ['AQ', 'KQ', 'QJ', 'QT', 'Q9', 'Q8'],
    headline: 'Textbook Dominated Trap - Pure Fold',
    explanation:
      'Beginners see a shiny Queen and call or open, then bleed stacks when a Queen flops against KQ, AQ, or QJ. Offsuit Q7o has no flush draw, almost no straight connectivity, and terrible Reverse Implied Odds.',
  },
  {
    id: '77',
    code: '77',
    cards: [
      { rank: '7', suit: 's' },
      { rank: '7', suit: 'd' },
    ],
    context: '6-Max Cash · Folded to you - classify pocket sevens.',
    correct: 'open',
    dominatedBy: ['Overpairs (88-AA) if you miss your set'],
    headline: 'Reliable Open & Set-Mining Powerhouse',
    explanation:
      'Pocket 77 opens profitably from UTG through the Button. You start with a made pair and can win massive pots with high Implied Odds whenever you flop a disguised set of sevens against an opponent’s top pair.',
  },
  {
    id: 'aks',
    code: 'AKs',
    cards: [
      { rank: 'A', suit: 'h' },
      { rank: 'K', suit: 'h' },
    ],
    context: '6-Max Cash · Folded to you - classify Big Slick suited.',
    correct: 'open',
    dominatedBy: ['None (only AA/KK are ahead preflop)'],
    headline: 'Tier 1 Premium - You Are The Dominator',
    explanation:
      'AKs sits at the top of the starting hand matrix. Instead of suffering Reverse Implied Odds, YOU inflict them on AQ, AJ, KQ, and KJ while also carrying nut flush and broadway straight equity.',
  },
  {
    id: 'k8o',
    code: 'K8o',
    cards: [
      { rank: 'K', suit: 'c' },
      { rank: '8', suit: 's' },
    ],
    context: '6-Max Cash · Folded to you - how should a beginner treat K8o?',
    correct: 'fold',
    dominatedBy: ['AK', 'KQ', 'KJ', 'KT', 'K9'],
    headline: 'Dominated King Trap - Fold Pre',
    explanation:
      'K8o looks tempting because of the King, yet you lose big pots whenever a King hits the board and an opponent holds AK, KQ, KJ, or KT. With no flush backup, folding K8o saves huge money at low stakes.',
  },
  {
    id: '87s',
    code: '87s',
    cards: [
      { rank: '8', suit: 'd' },
      { rank: '7', suit: 'd' },
    ],
    context: '6-Max Cash · Folded to you - where does 87s shine best?',
    correct: 'late',
    dominatedBy: ['Larger flushes if board runs out 4-to-a-suit'],
    headline: 'Middle-To-Late Speculative Gem (Fold UTG)',
    explanation:
      '87s plays beautifully from HJ, CO, and BTN where fewer players remain behind and postflop position lets you realize straight and flush draws. From UTG, five players behind can 3-bet you out of your equity.',
  },
  {
    id: 'ajo',
    code: 'AJo',
    cards: [
      { rank: 'A', suit: 'c' },
      { rank: 'J', suit: 'd' },
    ],
    context: '6-Max Cash · Folded to you - open, late-only, or fold?',
    correct: 'open',
    dominatedBy: ['AK', 'AQ (especially vs tight 3-bets)'],
    headline: 'Solid Open From All Seats (Respect Heavy 3-Bets)',
    explanation:
      'AJo dominates AT, A9, KJ, and QJ and is a clear open in 6-max. Just remember its Reverse Implied Odds against tight 3-bettors who heavily weight AK, AQ, and AA/KK.',
  },
  {
    id: '84o',
    code: '84o',
    cards: [
      { rank: '8', suit: 'h' },
      { rank: '4', suit: 'c' },
    ],
    context: '6-Max Cash · Folded to you - classify 84 offsuit.',
    correct: 'fold',
    dominatedBy: ['Every stronger 8x, overpairs, and virtually any calling range'],
    headline: 'Zero-Playability Trash - Instant Fold',
    explanation:
      '84o has a 3-card gap, is offsuit, and makes weak, easily dominated single pairs. Disciplined preflop folding is the fastest edge a new player can build.',
  },
];

const QUIZ_OPTIONS = [
  {
    id: 'open',
    label: 'Open / Playable',
    sub: 'Strong enough to open across seats',
    color: '#4ADE80',
  },
  {
    id: 'late',
    label: 'Late Position Only',
    sub: 'Fold early; open CO / BTN',
    color: '#38BDF8',
  },
  {
    id: 'fold',
    label: 'Fold / Dominated Trap',
    sub: 'High Reverse Implied Odds - muck it',
    color: '#F87171',
  },
];

const SUITS = ['s', 'h', 'd', 'c'];
const SNAP_MIN_PERSIST = 5;
const PERSONAL_BEST_STORAGE_KEY = 'sp_academy_hand_matrix_best_streak';

export const ALL_169_HANDS = (() => {
  const list = [];
  for (let r = 0; r < RANKS.length; r += 1) {
    for (let c = 0; c < RANKS.length; c += 1) {
      list.push(getHandCode(r, c));
    }
  }
  return list;
})();

const SB_EXCLUDED_FROM_BTN = new Set([
  'A3o', 'A2o', 'T8o', '87o',
  '96s', '85s', '53s', '43s',
]);

export const SB_SEAT_CONFIG = {
  id: 'SB',
  label: 'SB',
  subtitle: 'Small Blind - Blind Steal',
  targetLabel: 'About 40%',
  accent: '#22D3EE',
  summary:
    'Folded to you in the Small Blind with only the Big Blind left, but you act out of position on every postflop street. Raise a crisp 39.7% subset of the Button range (folding fragile Button-only steals like A3o, A2o, T8o, 87o, 96s, 85s, 53s, and 43s).',
  hands: new Set([...SEAT_CONFIGS[3].hands].filter((h) => !SB_EXCLUDED_FROM_BTN.has(h))),
};

export const SNAP_POSITIONS = [
  ...SEAT_CONFIGS,
  SB_SEAT_CONFIG,
];

const SNAP_RANGE_MAP = SNAP_POSITIONS.reduce((acc, cfg) => {
  acc[cfg.id] = cfg;
  return acc;
}, {});

export function getSnapDrillOptions(seatId) {
  const openRaiseOpt = {
    id: 'open_raise',
    label: 'Open Raise 2.5x-3x',
    sub: 'Profitable First-In Raise From This Seat',
    color: '#4ADE80',
  };
  const foldCleanlyOpt = {
    id: 'fold_cleanly',
    label: 'Fold Cleanly',
    sub: 'Unprofitable Trash Or Dominated Trap From Every Seat',
    color: '#F87171',
  };
  const limpTrapOpt = {
    id: 'limp_trap',
    label: 'Limp In (Trap!)',
    sub: 'Call 1 Big Blind And Hope To Flop Well',
    color: '#60A5FA',
  };

  if (seatId === 'BTN') {
    return [openRaiseOpt, foldCleanlyOpt, limpTrapOpt];
  }

  const lateOnlyOption =
    seatId === 'CO'
      ? {
          id: 'late_only',
          label: 'Button-Only Open - Fold From CO And Earlier',
          sub: 'Playable On BTN / SB Only - Too Loose From CO And Earlier',
          color: '#38BDF8',
        }
      : seatId === 'SB'
      ? {
          id: 'late_only',
          label: 'Button-Only Open - Too Loose From SB Without Ante',
          sub: 'Playable Only In Position On The Button - Fold Out Of Position',
          color: '#38BDF8',
        }
      : {
          id: 'late_only',
          label: 'Open Raise Only In Late Position / Fold Here',
          sub: 'Playable On CO, BTN, Or SB - Fold From Earlier Seats',
          color: '#38BDF8',
        };

  return [openRaiseOpt, lateOnlyOption, foldCleanlyOpt, limpTrapOpt];
}

const SNAP_DRILL_OPTIONS = getSnapDrillOptions('UTG');

const FACING_RAISE_OPTIONS = [
  {
    id: 'fold',
    label: 'Fold',
    sub: 'Avoid Domination & Reverse Implied Odds',
    color: '#F87171',
  },
  {
    id: 'call',
    label: 'Call',
    sub: 'Realize Equity With Odds Or Position',
    color: '#38BDF8',
  },
  {
    id: '3bet',
    label: '3-Bet',
    sub: 'Build Pot For Value Or High-Equity Re-Raise',
    color: '#4ADE80',
  },
];

const FACING_RAISE_SPOTS = [
  {
    id: 'face-btn-vs-co-qq',
    heroSeat: 'BTN',
    openerSeat: 'CO',
    openSize: '2.5 BB',
    code: 'QQ',
    cards: [
      { rank: 'Q', suit: 's' },
      { rank: 'Q', suit: 'd' },
    ],
    context: '100 BB 6-Max Cash · CO opens to 2.5 BB · Action is on you on the Button.',
    correct: '3bet',
    headline: '3-Bet For Value In Position',
    explanation:
      'Pocket Queens crushes a wide About 28% Cutoff opening range. Always 3-bet for value in position to build the pot immediately, deny equity to overcards, and punish weaker pairs and broadways.',
  },
  {
    id: 'face-co-vs-utg-ajo',
    heroSeat: 'CO',
    openerSeat: 'UTG',
    openSize: '2.5 BB',
    code: 'AJo',
    cards: [
      { rank: 'A', suit: 'h' },
      { rank: 'J', suit: 'c' },
    ],
    context: '100 BB 6-Max Cash · UTG opens to 2.5 BB · Action is on you in the Cutoff.',
    correct: 'fold',
    headline: 'Disciplined Fold Against Early-Position Strength',
    explanation:
      'UTG opens a tight About 15% range loaded with AA, KK, QQ, JJ, AK, and AQ. Flatting AJo in the Cutoff exposes you to heavy domination and squeezes from BTN and the blinds.',
  },
  {
    id: 'face-bb-vs-btn-98s',
    heroSeat: 'BB',
    openerSeat: 'BTN',
    openSize: '2.5 BB',
    code: '98s',
    cards: [
      { rank: '9', suit: 's' },
      { rank: '8', suit: 's' },
    ],
    context: '100 BB 6-Max Cash · BTN opens to 2.5 BB · SB folds · Action closes on you in the Big Blind.',
    correct: 'call',
    headline: 'Profitable Big Blind Defense Call',
    explanation:
      'You already have 1 BB invested and close the action against a wide About 44.5% Button open. Calling 1.5 BB to contest a 5.5 BB pot with a suited connector realizes equity cleanly on many boards.',
  },
  {
    id: 'face-btn-vs-co-a5s',
    heroSeat: 'BTN',
    openerSeat: 'CO',
    openSize: '2.5 BB',
    code: 'A5s',
    cards: [
      { rank: 'A', suit: 'd' },
      { rank: '5', suit: 'd' },
    ],
    context: '100 BB 6-Max Cash · CO opens to 2.5 BB · Action is on you on the Button.',
    correct: '3bet',
    headline: 'High-Equity In-Position 3-Bet Bluff',
    explanation:
      'A5s is the textbook Button 3-bet bluff vs a Cutoff open. Your Ace blocks CO 4-betting hands (AA, AK, AQ), and whenever called you retain nut flush draws and wheel straight equity in position.',
  },
  {
    id: 'face-sb-vs-hj-kto',
    heroSeat: 'SB',
    openerSeat: 'HJ',
    openSize: '2.5 BB',
    code: 'KTo',
    cards: [
      { rank: 'K', suit: 'd' },
      { rank: 'T', suit: 's' },
    ],
    context: '100 BB 6-Max Cash · HJ opens to 2.5 BB · CO and BTN fold · Action is on you in the Small Blind.',
    correct: 'fold',
    headline: 'Fold Dominated Offsuit Broadways In SB',
    explanation:
      'Calling from the Small Blind out of position with KTo against a Hijack open bleeds money. You do not close the action (BB can squeeze), and top-pair Kings frequently lose big pots to AK, KQ, and KJ.',
  },
  {
    id: 'face-btn-vs-utg-88',
    heroSeat: 'BTN',
    openerSeat: 'UTG',
    openSize: '2.5 BB',
    code: '88',
    cards: [
      { rank: '8', suit: 'h' },
      { rank: '8', suit: 'c' },
    ],
    context: '100 BB 6-Max Cash · UTG opens to 2.5 BB · HJ and CO fold · Action is on you on the Button.',
    correct: 'call',
    headline: 'In-Position Call & Set-Mine vs UTG',
    explanation:
      'At 100 BB deep against a tight UTG range, 3-betting 88 isolates you against stronger hands. Calling on the Button locks in postflop position with strong implied odds whenever you flop a set.',
  },
  {
    id: 'face-bb-vs-utg-k9o',
    heroSeat: 'BB',
    openerSeat: 'UTG',
    openSize: '2.5 BB',
    code: 'K9o',
    cards: [
      { rank: 'K', suit: 'c' },
      { rank: '9', suit: 'd' },
    ],
    context: '100 BB 6-Max Cash · UTG opens to 2.5 BB · Everyone folds to you in the Big Blind.',
    correct: 'fold',
    headline: 'Respect UTG Range Strength Even In BB',
    explanation:
      'Even with the Big Blind discount, K9o performs poorly out of position against UTG (About 15% range). When you pair your King, UTG holds AK, KQ, and KJ far too often.',
  },
  {
    id: 'face-sb-vs-btn-aqs',
    heroSeat: 'SB',
    openerSeat: 'BTN',
    openSize: '2.5 BB',
    code: 'AQs',
    cards: [
      { rank: 'A', suit: 's' },
      { rank: 'Q', suit: 's' },
    ],
    context: '100 BB 6-Max Cash · BTN opens to 2.5 BB · Action is on you in the Small Blind.',
    correct: '3bet',
    headline: '3-Bet-Or-Fold Discipline From Small Blind',
    explanation:
      'In the Small Blind, stick to a 3-bet-or-fold strategy so you do not invite the Big Blind into a multiway pot out of position. Against a wide Button open, AQs is a clear value 3-bet to 10-11 BB.',
  },
  {
    id: 'face-btn-vs-hj-qjs',
    heroSeat: 'BTN',
    openerSeat: 'HJ',
    openSize: '2.5 BB',
    code: 'QJs',
    cards: [
      { rank: 'Q', suit: 'h' },
      { rank: 'J', suit: 'h' },
    ],
    context: '100 BB 6-Max Cash · HJ opens to 2.5 BB · CO folds · Action is on you on the Button.',
    correct: 'call',
    headline: 'Smooth Call High-Playability Suited Broadway',
    explanation:
      'QJs realizes equity beautifully in position at 100 BB deep. Calling keeps Hijack weaker dominated broadways in the hand and avoids getting forced off your great playability by a 4-bet.',
  },
  {
    id: 'face-bb-vs-co-ako',
    heroSeat: 'BB',
    openerSeat: 'CO',
    openSize: '2.5 BB',
    code: 'AKo',
    cards: [
      { rank: 'A', suit: 'c' },
      { rank: 'K', suit: 'h' },
    ],
    context: '100 BB 6-Max Cash · CO opens to 2.5 BB · BTN and SB fold · Action is on you in the Big Blind.',
    correct: '3bet',
    headline: 'Never Slow-Play AKo Out Of Position',
    explanation:
      'Flatting AKo in the Big Blind forfeits value and hands the betting initiative to the Cutoff. 3-bet to About 11 BB to build the pot with a premium holding and charge AQ, AJ, KQ, and pocket pairs.',
  },
];

function normalizeHandMatrixMode(rawMode) {
  if (rawMode === 'facing' || rawMode === 'facing-raise' || rawMode === '3bet') return 'facing';
  if (rawMode === 'snap') return 'snap';
  if (rawMode === 'quiz') return 'quiz';
  return 'explore'; // handles 'explore' and 'explorer'
}

export function gradeSnapSpot(code, seatId) {
  const seatCfg = SNAP_RANGE_MAP[seatId] || SEAT_CONFIGS[0];
  if (seatCfg.hands.has(code)) {
    return 'open_raise';
  }
  const opensLate =
    SNAP_RANGE_MAP.CO.hands.has(code) ||
    SNAP_RANGE_MAP.BTN.hands.has(code) ||
    SNAP_RANGE_MAP.SB.hands.has(code);
  if (opensLate) {
    return 'late_only';
  }
  return 'fold_cleanly';
}

function buildCardsForCode(code) {
  const r1 = code[0];
  const r2 = code[1];
  const type = getHandType(code);
  const s1Idx = Math.floor(Math.random() * SUITS.length);
  if (type === 'suited') {
    const suit = SUITS[s1Idx];
    return [
      { rank: r1, suit },
      { rank: r2, suit },
    ];
  }
  const s2Idx = (s1Idx + 1 + Math.floor(Math.random() * 3)) % SUITS.length;
  return [
    { rank: r1, suit: SUITS[s1Idx] },
    { rank: r2, suit: SUITS[s2Idx] },
  ];
}

function dealSnapDrillHand(roundNum = 1) {
  // Partition all 169 x 5 = 845 canonical (hand, seat) spots by exact graded answer so all 169 hands stay in play with balanced decisions
  const roll = Math.random();
  const desiredBucket = roll < 0.42 ? 'open_raise' : roll < 0.72 ? 'late_only' : 'fold_cleanly';

  const matchingSpots = [];
  for (let i = 0; i < ALL_169_HANDS.length; i += 1) {
    const code = ALL_169_HANDS[i];
    for (let j = 0; j < SNAP_POSITIONS.length; j += 1) {
      const seatCfg = SNAP_POSITIONS[j];
      if (gradeSnapSpot(code, seatCfg.id) === desiredBucket) {
        matchingSpots.push({ code, seatCfg });
      }
    }
  }

  const pick = matchingSpots[Math.floor(Math.random() * matchingSpots.length)];
  const code = pick.code;
  const seatCfg = pick.seatCfg;
  const correct = gradeSnapSpot(code, seatCfg.id);
  const cards = buildCardsForCode(code);
  const details = describeHand(code, seatCfg);
  const openSeats = SNAP_POSITIONS.filter((s) => s.hands.has(code)).map((s) => s.id);

  let headline = '';
  if (correct === 'open_raise') {
    headline = `Clean Open Raise From ${seatCfg.id} (${details.tierInfo.tier})`;
  } else if (correct === 'late_only') {
    if (seatCfg.id === 'CO') {
      headline = `Button-Only Open - Fold From CO And Earlier (Save ${code} For ${openSeats.join(' / ')})`;
    } else if (seatCfg.id === 'SB') {
      headline = `Button-Only Open - Too Loose From SB Without Ante (Save ${code} For ${openSeats.join(' / ')})`;
    } else {
      headline = `Fold From ${seatCfg.id} - Save ${code} For ${openSeats.join(' / ')}`;
    }
  } else {
    headline = `Pure Fold From Every Seat - Avoid Reverse Implied Odds`;
  }

  return {
    id: `snap-${roundNum}-${seatCfg.id}-${code}`,
    code,
    seatCfg,
    cards,
    correct,
    details,
    openSeats,
    headline,
  };
}

export default function HandMatrixTierLab({ initialMode = 'explore', onComplete, soundEnabled = true, scoreOwner = null }) {
  const haptic = useHaptics();
  const arenaTheme = useClubArenaTableTheme();
  const [prefs] = useAcademyPrefs();
  const deckStyle = resolveAcademyDeckStyle(prefs);
  const [mode, setMode] = useState(() => normalizeHandMatrixMode(initialMode)); // 'explore' | 'quiz' | 'facing' | 'snap'
  const [selectedSeatId, setSelectedSeatId] = useState('UTG');
  const [selectedHand, setSelectedHand] = useState('AKs');
  const [matrixZoom, setMatrixZoom] = useState('pan'); // 'pan' | 'top_left'

  useEffect(() => {
    if (initialMode) {
      setMode(normalizeHandMatrixMode(initialMode));
    }
  }, [initialMode]);

  // Quiz state
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [quizStreak, setQuizStreak] = useState(0);
  const [quizBestStreak, setQuizBestStreak] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);
  const [completedNotified, setCompletedNotified] = useState(false);
  const runStartRef = useRef(Date.now());

  // Endless 169-Hand Snap Drill state
  const [snapRound, setSnapRound] = useState(1);
  const [snapSpot, setSnapSpot] = useState(() => dealSnapDrillHand(1));
  const [snapChoice, setSnapChoice] = useState(null);
  const [snapScore, setSnapScore] = useState(0);
  const [snapAnswered, setSnapAnswered] = useState(0);
  const [snapStreak, setSnapStreak] = useState(0);
  const [snapBestStreak, setSnapBestStreak] = useState(0);
  const [personalBestStreak, setPersonalBestStreak] = useState(0);
  const lastPersistedSnapRef = useRef(0);

  // Mode D: Facing A Raise Response Drill (Course 3.3)
  const [facingIdx, setFacingIdx] = useState(0);
  const [facingChoice, setFacingChoice] = useState(null);
  const [facingCorrect, setFacingCorrect] = useState(0);
  const [facingAnswered, setFacingAnswered] = useState(0);
  const [facingStreak, setFacingStreak] = useState(0);
  const [facingBestStreak, setFacingBestStreak] = useState(0);
  const [facingFinished, setFacingFinished] = useState(false);
  const facingPersistedRef = useRef(false);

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

  const playSfx = useCallback(
    (name) => {
      if (!soundEnabled) return;
      try {
        trainingSounds.play(name);
      } catch (_) {
        // ignore
      }
    },
    [soundEnabled]
  );

  const persistLabRun = useCallback((mode, correctCount, totalCount, bestStreak, completed = false) => {
      const durationSec = Math.max(0, Math.round((Date.now() - runStartRef.current) / 1000));
      return reportAcademyLabRun(onComplete, {
          labId: 'hand-matrix', mode, correctCount, totalCount, bestStreak, durationSec, completed,
      });
  }, [onComplete]);
  const flushPendingSnapRun = useCallback(
    (curScore, curAnswered, curBest) => {
      if (curAnswered >= SNAP_MIN_PERSIST && curAnswered !== lastPersistedSnapRef.current) {
        lastPersistedSnapRef.current = curAnswered;
        persistLabRun('endless_169_snap_drill', curScore, curAnswered, curBest);
      }
    },
    [persistLabRun]
  );

  const handleModeSwitch = (nextMode) => {
    if (nextMode === mode) return;
    haptic('light');
    if (mode === 'snap') {
      flushPendingSnapRun(snapScore, snapAnswered, snapBestStreak);
    }
    setMode(nextMode);
    runStartRef.current = Date.now();
  };

  const activeSeat = useMemo(
    () => SEAT_CONFIGS.find((s) => s.id === selectedSeatId) || SEAT_CONFIGS[0],
    [selectedSeatId]
  );

  const seatComboStats = useMemo(() => {
    let combos = 0;
    activeSeat.hands.forEach((h) => {
      combos += getComboCount(h);
    });
    const percentage = ((combos / TOTAL_COMBOS) * 100).toFixed(1);
    return { combos, percentage };
  }, [activeSeat]);

  const inspectedDetails = useMemo(
    () => describeHand(selectedHand, activeSeat),
    [selectedHand, activeSeat]
  );

  const currentQuestion = QUIZ_HANDS[quizIndex];

  const handleQuizSelect = (choiceId) => {
    if (selectedAnswer !== null) return;
    setSelectedAnswer(choiceId);
    const ok = choiceId === currentQuestion.correct;
    if (ok) {
      setCorrectCount((prev) => prev + 1);
      const nextStreak = quizStreak + 1;
      setQuizStreak(nextStreak);
      setQuizBestStreak((prev) => Math.max(prev, nextStreak));
      haptic('success');
      playSfx(nextStreak >= 3 ? 'streak' : 'correct');
    } else {
      setQuizStreak(0);
      haptic('medium');
      playSfx('incorrect');
    }
  };

  const handleQuizNext = () => {
    haptic('light');
    if (quizIndex + 1 < QUIZ_HANDS.length) {
      setQuizIndex((prev) => prev + 1);
      setSelectedAnswer(null);
    } else {
      const finalPct = Math.round((correctCount / QUIZ_HANDS.length) * 100);
      setQuizFinished(true);
      persistLabRun('curated_trap_quiz', correctCount, QUIZ_HANDS.length, quizBestStreak, finalPct >= 70);
      if (finalPct >= 70 && !completedNotified) {
        setCompletedNotified(true);
        playSfx('mastery');
      }
    }
  };

  const handleQuizRestart = () => {
    haptic('light');
    setQuizIndex(0);
    setSelectedAnswer(null);
    setCorrectCount(0);
    setQuizStreak(0);
    setQuizBestStreak(0);
    setQuizFinished(false);
    setCompletedNotified(false);
    runStartRef.current = Date.now();
  };

  const handleSnapSelect = (choiceId) => {
    if (snapChoice !== null) return;
    setSnapChoice(choiceId);
    const ok = choiceId === snapSpot.correct;
    const nextAnswered = snapAnswered + 1;
    const nextScore = ok ? snapScore + 1 : snapScore;
    setSnapAnswered(nextAnswered);
    setSnapScore(nextScore);

    let nextBest = snapBestStreak;
    if (ok) {
      const nextStreak = snapStreak + 1;
      setSnapStreak(nextStreak);
      nextBest = Math.max(snapBestStreak, nextStreak);
      setSnapBestStreak(nextBest);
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
      setSnapStreak(0);
      haptic('medium');
      playSfx('incorrect');
    }

    const masteredNow = nextAnswered >= 10 && Math.round(100 * nextScore / nextAnswered) >= 70 && !completedNotified;
    if (masteredNow || (nextAnswered >= SNAP_MIN_PERSIST && nextAnswered % 5 === 0)) {
      lastPersistedSnapRef.current = nextAnswered;
      persistLabRun('endless_169_snap_drill', nextScore, nextAnswered, nextBest, masteredNow);
    }


    if (masteredNow) {
      setCompletedNotified(true);
      playSfx('mastery');

    }
  };

  const handleSnapNext = () => {
    haptic('light');
    playSfx('deal');
    const nextRound = snapRound + 1;
    setSnapRound(nextRound);
    setSnapChoice(null);
    setSnapSpot(dealSnapDrillHand(nextRound));
  };

  const handleSnapReset = () => {
    haptic('light');
    flushPendingSnapRun(snapScore, snapAnswered, snapBestStreak);
    setSnapRound(1);
    setSnapChoice(null);
    setSnapScore(0);
    setSnapAnswered(0);
    setSnapStreak(0);
    setSnapBestStreak(0);
    setCompletedNotified(false);
    lastPersistedSnapRef.current = 0;
    runStartRef.current = Date.now();
    setSnapSpot(dealSnapDrillHand(1));
  };

  const facingSpot = FACING_RAISE_SPOTS[facingIdx];
  const facingAccuracyPct = facingAnswered > 0 ? Math.round((facingCorrect / facingAnswered) * 100) : 0;

  const handleFacingSelect = (choiceId) => {
    if (facingChoice !== null || facingFinished) return;
    setFacingChoice(choiceId);
    const ok = choiceId === facingSpot.correct;
    const nextAnswered = facingAnswered + 1;
    const nextCorrect = ok ? facingCorrect + 1 : facingCorrect;
    setFacingAnswered(nextAnswered);
    setFacingCorrect(nextCorrect);
    let nextBest = facingBestStreak;
    if (ok) {
      const nextStreak = facingStreak + 1;
      setFacingStreak(nextStreak);
      nextBest = Math.max(facingBestStreak, nextStreak);
      setFacingBestStreak(nextBest);
      haptic('success');
      playSfx(nextStreak >= 3 ? 'streak' : 'correct');
    } else {
      setFacingStreak(0);
      haptic('medium');
      playSfx('incorrect');
    }

    if (nextAnswered >= FACING_RAISE_SPOTS.length && !facingPersistedRef.current) {
      facingPersistedRef.current = true;
      const passed = Math.round(100 * nextCorrect / nextAnswered) >= 70;
      persistLabRun('facing', nextCorrect, nextAnswered, nextBest, passed);
      if (passed && !completedNotified) {
        setCompletedNotified(true);
        playSfx('mastery');
      }
    }
  };

  const handleFacingNext = () => {
    haptic('light');
    if (facingIdx + 1 < FACING_RAISE_SPOTS.length) {
      setFacingIdx((prev) => prev + 1);
      setFacingChoice(null);
    } else {
      setFacingFinished(true);
    }
  };

  const handleFacingRestart = () => {
    haptic('light');
    setFacingIdx(0);
    setFacingChoice(null);
    setFacingCorrect(0);
    setFacingAnswered(0);
    setFacingStreak(0);
    setFacingBestStreak(0);
    setFacingFinished(false);
    setCompletedNotified(false);
    facingPersistedRef.current = false;
    runStartRef.current = Date.now();
  };

  const finalScorePct = Math.round((correctCount / QUIZ_HANDS.length) * 100);
  const snapAccuracyPct = snapAnswered > 0 ? Math.round((snapScore / snapAnswered) * 100) : 0;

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

    if (mode === 'facing' && !facingFinished) {
      if (facingChoice === null) {
        if (e.key in idxMap && FACING_RAISE_OPTIONS[idxMap[e.key]]) {
          e.preventDefault();
          handleFacingSelect(FACING_RAISE_OPTIONS[idxMap[e.key]].id);
        }
      } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleFacingNext();
      }
      return;
    }

    if (mode === 'quiz' && !quizFinished) {
      if (selectedAnswer === null) {
        if (e.key in idxMap && QUIZ_OPTIONS[idxMap[e.key]]) {
          e.preventDefault();
          handleQuizSelect(QUIZ_OPTIONS[idxMap[e.key]].id);
        }
      } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleQuizNext();
      }
      return;
    }

    if (mode === 'snap') {
      if (snapChoice === null) {
        const snapOpts = getSnapDrillOptions(snapSpot.seatCfg.id);
        if (e.key in idxMap && snapOpts[idxMap[e.key]]) {
          e.preventDefault();
          handleSnapSelect(snapOpts[idxMap[e.key]].id);
        }
      } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleSnapNext();
      }
    }
  };

  useEffect(() => {
    const onKeyDown = (e) => keyHandlerRef.current?.(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="sp-hm-root">
      <style dangerouslySetInnerHTML={{ __html: `
        .sp-hm-root {
          width: 100%;
          max-width: 960px;
          margin: 0 auto;
          color: var(--sp-text-primary, #F8FAFC);
          font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          box-sizing: border-box;
        }
        .sp-hm-root * {
          box-sizing: border-box;
        }
        .sp-hm-root button:focus-visible {
          outline: 2px solid #00D4FF;
          outline-offset: 2px;
        }
        .sp-hm-card {
          background: var(--sp-surface-1, #0B1220);
          border: 1px solid var(--sp-border, #283654);
          border-radius: 8px;
          padding: 16px;
        }
        .sp-hm-header {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 16px;
        }
        .sp-hm-mode-bar {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 8px;
          background: var(--sp-bg, #06101F);
          padding: 4px;
          border-radius: 8px;
          border: 1px solid var(--sp-border, #283654);
          margin-bottom: 16px;
        }
        @media (max-width: 768px) {
          .sp-hm-mode-bar {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 600px) {
          .sp-hm-mode-bar {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .sp-hm-mode-btn {
          min-height: 44px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          border-radius: 6px;
          border: 1px solid transparent;
          background: transparent;
          color: var(--sp-text-tertiary, #94A3B8);
          font-size: 13px;
          font-weight: 700;
          padding: 8px 12px;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .sp-hm-mode-btn[data-active="true"] {
          background: rgba(0, 212, 255, 0.14);
          border-color: rgba(0, 212, 255, 0.45);
          color: #00D4FF;
        }
        .sp-hm-seat-row {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 8px;
          margin-bottom: 14px;
        }
        .sp-hm-seat-btn {
          min-height: 48px;
          border-radius: 8px;
          border: 1px solid var(--sp-border, #283654);
          background: var(--sp-surface-2, #111A2E);
          color: var(--sp-text-secondary, #CBD5E1);
          padding: 6px 8px;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 2px;
          transition: all 0.15s ease;
        }
        .sp-hm-explore-layout {
          display: grid;
          grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
          gap: 16px;
          align-items: start;
        }
        @media (max-width: 768px) {
          .sp-hm-explore-layout {
            grid-template-columns: minmax(0, 1fr);
          }
          .sp-hm-seat-row {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        .sp-hm-grid-pan {
          width: 100%;
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        .sp-hm-grid {
          display: grid;
          grid-template-columns: repeat(13, minmax(0, 1fr));
          gap: 2px;
          width: 100%;
          background: var(--sp-bg, #06101F);
          padding: 6px;
          border-radius: 8px;
          border: 1px solid var(--sp-border, #283654);
        }
        .sp-hm-grid[data-zoom="top_left"] {
          grid-template-columns: repeat(7, minmax(0, 1fr));
          gap: 4px;
        }
        @media (max-width: 600px) {
          .sp-hm-grid[data-zoom="pan"] {
            min-width: 610px;
          }
          .sp-hm-grid[data-zoom="pan"] .sp-hm-cell {
            min-width: 44px;
            min-height: 44px;
            font-size: 1rem;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .sp-hm-mode-btn,
          .sp-hm-seat-btn,
          .sp-hm-cell,
          .sp-hm-quiz-btn {
            transition: none !important;
          }
          .sp-hm-cell:hover {
            transform: none !important;
          }
        }
        .sp-hm-cell {
          aspect-ratio: 1 / 1;
          width: 100%;
          min-width: 0;
          padding: 0;
          border-radius: 4px;
          border: 1px solid transparent;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: -0.04em;
          overflow: hidden;
          cursor: pointer;
          transition: transform 0.1s ease, border-color 0.1s ease;
        }
        .sp-hm-cell:hover {
          transform: scale(1.08);
          z-index: 2;
        }
        .sp-hm-quiz-options {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 10px;
          margin-top: 16px;
        }
        .sp-hm-snap-options {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
          margin-top: 16px;
        }
        @media (max-width: 600px) {
          .sp-hm-quiz-options,
          .sp-hm-snap-options {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .sp-hm-quiz-btn {
          min-height: 58px;
          border-radius: 8px;
          border: 1px solid var(--sp-border, #283654);
          background: var(--sp-surface-2, #111A2E);
          color: var(--sp-text-primary, #F8FAFC);
          padding: 10px 14px;
          text-align: left;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          justify-content: center;
          gap: 3px;
          transition: all 0.15s ease;
        }
        .sp-hm-quiz-btn:hover:not(:disabled) {
          border-color: #00D4FF;
          background: var(--sp-surface-3, #18233C);
        }
        .sp-hm-quiz-btn:disabled {
          cursor: default;
        }
        .sp-hm-primary-btn {
          min-height: 46px;
          border-radius: 8px;
          border: none;
          background: linear-gradient(135deg, #00D4FF, #3B82F6);
          color: #040D18;
          font-weight: 800;
          font-size: 14px;
          padding: 10px 18px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
        }
        .sp-hm-stat-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 6px 10px;
          border-radius: 6px;
          background: #111A2E;
          border: 1px solid #283654;
          font-size: 12px;
          font-weight: 700;
          color: #CBD5E1;
        }
      ` }} />

      <div className="sp-hm-card">
        {/* Header */}
        <div className="sp-hm-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Grid3X3 size={18} color="#00D4FF" />
              <span
                style={{
                  fontSize: 'var(--academy-detail, 1rem)',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: '#00D4FF',
                }}
              >
                Lab 6 - Starting Hand Matrix &amp; Dominance
              </span>
            </div>
            <h3 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: '#F8FAFC' }}>
              13×13 Opening Matrix &amp; Trap Detector
            </h3>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            {mode === 'snap' && (
              <>
                <span className="sp-hm-stat-pill">
                  <Trophy size={14} color="#38BDF8" />
                  {snapScore}/{snapAnswered} ({snapAccuracyPct}%)
                </span>
                <span className="sp-hm-stat-pill">
                  <Flame size={14} color="#60A5FA" />
                  {snapStreak}
                </span>
                <span className="sp-hm-stat-pill">
                  <Award size={14} color="#4ADE80" />
                  {scoreOwner ? 'Personal Best' : 'Device Best'} {personalBestStreak}
                </span>
              </>
            )}
            {completedNotified && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 12px',
                  borderRadius: 6,
                  background: 'rgba(74, 222, 128, 0.14)',
                  border: '1px solid rgba(74, 222, 128, 0.45)',
                  color: '#4ADE80',
                  fontSize: 'var(--academy-detail, 1rem)',
                  fontWeight: 700,
                }}
              >
                <Award size={15} />
                Lab Mastered
              </div>
            )}
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="sp-hm-mode-bar" role="tablist" aria-label="Matrix lab modes">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'explore'}
            data-active={mode === 'explore'}
            className="sp-hm-mode-btn"
            onClick={() => handleModeSwitch('explore')}
          >
            <Grid3X3 size={16} />
            <span>Explore Seat Ranges</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'quiz'}
            data-active={mode === 'quiz'}
            className="sp-hm-mode-btn"
            onClick={() => handleModeSwitch('quiz')}
          >
            <Target size={16} />
            <span>Sort &amp; Spot Traps (10)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'facing'}
            data-active={mode === 'facing'}
            className="sp-hm-mode-btn"
            onClick={() => handleModeSwitch('facing')}
          >
            <ShieldAlert size={16} />
            <span>Facing A Raise (10)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'snap'}
            data-active={mode === 'snap'}
            className="sp-hm-mode-btn"
            onClick={() => handleModeSwitch('snap')}
          >
            <Zap size={16} />
            <span>169-Hand Snap Drill</span>
          </button>
        </div>

        {/* MODE D: FACING A RAISE RESPONSE DRILL (COURSE 3.3) */}
        {mode === 'facing' && !facingFinished && (
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                marginBottom: 10,
                fontSize: 'var(--academy-copy, 1.125rem)',
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontWeight: 700, color: '#CBD5E1' }}>
                Spot {facingIdx + 1} Of {FACING_RAISE_SPOTS.length} · {facingSpot.heroSeat} Facing {facingSpot.openerSeat} ({facingSpot.openSize})
              </span>
              <span style={{ fontWeight: 700, color: '#4ADE80' }}>
                Accuracy: {facingCorrect} / {facingAnswered} ({facingAccuracyPct}%)
              </span>
            </div>
            <div
              style={{
                height: 6,
                borderRadius: 6,
                background: 'var(--sp-surface-2, #0f172a)',
                overflow: 'hidden',
                marginBottom: 18,
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${(facingAnswered / FACING_RAISE_SPOTS.length) * 100}%`,
                  background: 'linear-gradient(90deg, #00D4FF, #4ADE80)',
                  transition: 'width 0.25s ease',
                }}
              />
            </div>

            <div
              style={{
                background:
                  arenaTheme?.feltLayers ||
                  'radial-gradient(circle at top, #132A2E, #06101F)',
                border: '1px solid var(--sp-border-strong, #283654)',
                borderRadius: 8,
                padding: '20px 16px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                gap: 14,
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                <span
                  style={{
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 800,
                    padding: '4px 10px',
                    borderRadius: 6,
                    background: 'rgba(6, 16, 31, 0.85)',
                    border: '1px solid rgba(0, 212, 255, 0.45)',
                    color: '#00D4FF',
                  }}
                >
                  Your Seat: {facingSpot.heroSeat}
                </span>
                <span
                  style={{
                    fontSize: 'var(--academy-detail, 1rem)',
                    fontWeight: 800,
                    padding: '4px 10px',
                    borderRadius: 6,
                    background: 'rgba(6, 16, 31, 0.85)',
                    border: '1px solid rgba(248, 113, 113, 0.45)',
                    color: '#FCA5A5',
                  }}
                >
                  Opener: {facingSpot.openerSeat} Opens {facingSpot.openSize}
                </span>
              </div>

              <div style={{ fontSize: 'var(--academy-copy, 1.125rem)', fontWeight: 700, color: '#E2E8F0' }}>
                {facingSpot.context}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
                {facingSpot.cards.map((c) => (
                  <Card
                    key={`${facingSpot.id}-${c.rank}${c.suit}`}
                    rank={c.rank}
                    suit={c.suit}
                    size="large"
                    animate="deal"
                    fourColorDeck={prefs.fourColorDeck}
                    colorBlind={Boolean(prefs.colorBlindDeck)}
                    deckStyle={deckStyle}
                    cardBackUrl={arenaTheme?.cardBackUrl}
                  />
                ))}
              </div>

              <div
                style={{
                  fontSize: 22,
                  fontWeight: 900,
                  color: '#F8FAFC',
                  letterSpacing: '0.03em',
                }}
              >
                {facingSpot.code}
              </div>
            </div>

            <div className="sp-hm-quiz-options" role="group" aria-label="Facing raise actions">
              {FACING_RAISE_OPTIONS.map((opt, idx) => {
                const isChosen = facingChoice === opt.id;
                const isCorrectOpt = facingSpot.correct === opt.id;
                let borderColor = 'var(--sp-border, #1e293b)';
                let bg = 'var(--sp-surface-2, #0f172a)';

                if (facingChoice !== null) {
                  if (isCorrectOpt) {
                    borderColor = '#4ADE80';
                    bg = 'rgba(74, 222, 128, 0.16)';
                  } else if (isChosen && !isCorrectOpt) {
                    borderColor = '#F87171';
                    bg = 'rgba(248, 113, 113, 0.16)';
                  }
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    className="sp-hm-quiz-btn"
                    disabled={facingChoice !== null}
                    onClick={() => handleFacingSelect(opt.id)}
                    style={{ borderColor, background: bg }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: 'var(--academy-copy, 1.125rem)', fontWeight: 800, color: opt.color }}>
                        <span style={{ color: '#94A3B8', fontSize: 'var(--academy-detail, 1rem)', marginRight: 6 }}>[{idx + 1}]</span>
                        {opt.label}
                      </span>
                      {facingChoice !== null && isCorrectOpt && <CheckCircle2 size={17} color="#4ADE80" />}
                      {facingChoice !== null && isChosen && !isCorrectOpt && <XCircle size={17} color="#F87171" />}
                    </div>
                    <span style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94A3B8' }}>{opt.sub}</span>
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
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
                Keys: 1 Fold · 2 Call · 3 3-Bet · Enter / Right Arrow Next
              </span>
            </div>

            {facingChoice !== null && (
              <div
                style={{
                  marginTop: 16,
                  padding: 16,
                  borderRadius: 8,
                  background:
                    facingChoice === facingSpot.correct
                      ? 'rgba(74, 222, 128, 0.1)'
                      : 'rgba(248, 113, 113, 0.1)',
                  border: `1px solid ${
                    facingChoice === facingSpot.correct
                      ? 'rgba(74, 222, 128, 0.45)'
                      : 'rgba(248, 113, 113, 0.45)'
                  }`,
                }}
                role="status"
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  {facingChoice === facingSpot.correct ? (
                    <CheckCircle2 size={18} color="#4ADE80" />
                  ) : (
                    <AlertTriangle size={18} color="#F87171" />
                  )}
                  <span style={{ fontWeight: 800, fontSize: 'var(--academy-copy, 1.125rem)', color: '#F8FAFC' }}>
                    {facingChoice === facingSpot.correct ? 'Exact Response · ' : 'Better Preflop Counter · '}
                    {facingSpot.headline}
                  </span>
                </div>
                <p style={{ margin: '0 0 12px', fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.55, color: '#CBD5E1' }}>
                  {facingSpot.explanation}
                </p>
                <button type="button" className="sp-hm-primary-btn" onClick={handleFacingNext}>
                  <span>{facingIdx + 1 < FACING_RAISE_SPOTS.length ? 'Next Facing-Raise Spot' : 'View Final Score'}</span>
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
        )}

        {mode === 'facing' && facingFinished && (
          <div
            style={{
              padding: 24,
              borderRadius: 8,
              background: 'var(--sp-surface-2, #0f172a)',
              border: `1px solid ${facingAccuracyPct >= 70 ? 'rgba(74, 222, 128, 0.5)' : 'rgba(59, 130, 246, 0.5)'}`,
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <Sparkles size={34} color={facingAccuracyPct >= 70 ? '#4ADE80' : '#38BDF8'} />
            <div style={{ fontSize: 28, fontWeight: 900, color: facingAccuracyPct >= 70 ? '#4ADE80' : '#38BDF8' }}>
              {facingCorrect} / {FACING_RAISE_SPOTS.length} ({facingAccuracyPct}%)
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
              Facing-Raise Response Drill Complete
            </div>
            <p style={{ margin: 0, maxWidth: 520, fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.55, color: '#CBD5E1' }}>
              Tighten Up Against Early Opens, Use A 3-Bet-Or-Fold Strategy In The Small Blind, And Leverage Position On The Button To 3-Bet Polarized Bluffs And Smooth-Call Playable Hands.
            </p>
            <button type="button" className="sp-hm-primary-btn" onClick={handleFacingRestart}>
              <RotateCcw size={16} />
              <span>Replay All 10 Facing-Raise Spots</span>
            </button>
          </div>
        )}

        {/* MODE A: EXPLORE SEAT RANGES */}
        {mode === 'explore' && (
          <div>
            {/* Seat Toggle Bar */}
            <div className="sp-hm-seat-row" role="group" aria-label="Select table seat">
              {SEAT_CONFIGS.map((seat) => {
                const active = seat.id === activeSeat.id;
                return (
                  <button
                    key={seat.id}
                    type="button"
                    className="sp-hm-seat-btn"
                    onClick={() => setSelectedSeatId(seat.id)}
                    style={{
                      borderColor: active ? seat.accent : undefined,
                      background: active ? `${seat.accent}20` : undefined,
                      color: active ? '#f8fafc' : undefined,
                    }}
                  >
                    <span style={{ fontSize: 'var(--academy-copy, 1.125rem)', fontWeight: 800, color: active ? seat.accent : '#e2e8f0' }}>
                      {seat.label} ({seat.targetLabel})
                    </span>
                    <span style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94a3b8' }}>{seat.subtitle}</span>
                  </button>
                );
              })}
            </div>

            {/* Active Seat Banner */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: '10px 14px',
                borderRadius: 8,
                background: 'var(--sp-surface-2, #111A2E)',
                border: `1px solid ${activeSeat.accent}55`,
                marginBottom: 14,
              }}
            >
              <div style={{ flex: '1 1 280px', fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.45, color: '#CBD5E1' }}>
                <strong style={{ color: activeSeat.accent }}>{activeSeat.label} Opening Strategy: </strong>
                {activeSeat.summary}
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '6px 12px',
                  borderRadius: 8,
                  background: 'rgba(6, 16, 31, 0.72)',
                  border: '1px solid var(--sp-border, #283654)',
                  whiteSpace: 'nowrap',
                }}
              >
                <div>
                  <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94A3B8', textTransform: 'uppercase' }}>Range</div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: activeSeat.accent }}>
                    {seatComboStats.percentage}%
                  </div>
                </div>
                <div style={{ width: 1, height: 24, background: '#283654' }} />
                <div>
                  <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94A3B8', textTransform: 'uppercase' }}>Combos</div>
                  <div style={{ fontSize: 'var(--academy-copy, 1.125rem)', fontWeight: 700, color: '#F8FAFC' }}>
                    {seatComboStats.combos} / {TOTAL_COMBOS}
                  </div>
                </div>
              </div>
            </div>

            <div className="sp-hm-explore-layout">
              {/* 13x13 Hand Matrix */}
              <div>
                <div
                  role="group"
                  aria-label="Zoom View"
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    marginBottom: 8,
                  }}
                >
                  <span style={{ fontSize: 'var(--academy-detail, 1rem)', fontWeight: 800, color: '#94A3B8' }}>Zoom View:</span>
                  <div style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 6 }}>
                    {[
                      { id: 'pan', label: 'Full 13x13 Pan' },
                      { id: 'top_left', label: 'Top Left (Pairs & Broadways)' },
                    ].map((opt) => {
                      const activeZoom = matrixZoom === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={activeZoom}
                          onClick={() => setMatrixZoom(opt.id)}
                          style={{
                            minHeight: 44,
                            padding: '0 10px',
                            borderRadius: 6,
                            border: activeZoom ? '1px solid #00D4FF' : '1px solid #283654',
                            background: activeZoom ? 'rgba(0, 212, 255, 0.16)' : '#0f172a',
                            color: activeZoom ? '#00D4FF' : '#CBD5E1',
                            fontSize: 'var(--academy-detail, 1rem)',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="sp-hm-grid-pan">
                  <div
                    className="sp-hm-grid"
                    data-zoom={matrixZoom}
                    role="grid"
                    data-allow-small="true"
                    aria-label={
                      matrixZoom === 'top_left'
                        ? 'Top left 7 by 7 pairs and broadways starting hand matrix'
                        : '13 by 13 starting hand matrix'
                    }
                  >
                    {(matrixZoom === 'top_left' ? TOP_LEFT_RANKS : RANKS).map((_, rIdx) =>
                      (matrixZoom === 'top_left' ? TOP_LEFT_RANKS : RANKS).map((__, cIdx) => {
                        const code = getHandCode(rIdx, cIdx);
                        const isOpen = activeSeat.hands.has(code);
                        const isSelected = selectedHand === code;
                        const tier = getHandTier(code);
                        const isPair = rIdx === cIdx;

                        return (
                          <button
                            key={code}
                            type="button"
                            className="sp-hm-cell"
                            onClick={() => setSelectedHand(code)}
                            aria-label={`${code}, ${isOpen ? 'Open' : 'Fold'} from ${activeSeat.id}`}
                            aria-pressed={isSelected}
                            style={{
                              background: isOpen ? tier.bg : 'rgba(15, 23, 42, 0.78)',
                              borderColor: isSelected
                                ? '#00D4FF'
                                : isOpen
                                ? tier.border
                                : 'rgba(30, 41, 59, 0.65)',
                              color: isOpen ? '#f8fafc' : '#52607a',
                              boxShadow: isSelected ? '0 0 0 1px #00D4FF' : 'none',
                              textDecoration: isPair && isOpen ? 'underline' : 'none',
                            }}
                          >
                            {code}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Matrix Orientation Legend */}
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 10,
                    marginTop: 10,
                    fontSize: 'var(--academy-detail, 1rem)',
                    color: '#94a3b8',
                  }}
                >
                  <span>Diagonal: Pocket Pairs (6 Combos)</span>
                  <span>·</span>
                  <span>Upper-Right: Suited &quot;S&quot; (4 Combos)</span>
                  <span>·</span>
                  <span>Lower-Left: Offsuit &quot;O&quot; (12 Combos)</span>
                </div>
              </div>

              {/* Selected Cell Inspector */}
              <div
                style={{
                  background: 'var(--sp-surface-2, #0f172a)',
                  border: '1px solid var(--sp-border-strong, #283654)',
                  borderRadius: 8,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>
                      Selected Starting Hand
                    </div>
                    <div style={{ fontSize: 28, fontWeight: 900, color: '#f8fafc', lineHeight: 1.1 }}>
                      {inspectedDetails.code}
                    </div>
                  </div>
                  <div
                    style={{
                      padding: '6px 12px',
                      borderRadius: 6,
                      fontSize: 'var(--academy-detail, 1rem)',
                      fontWeight: 800,
                      background: inspectedDetails.isOpen
                        ? 'rgba(74, 222, 128, 0.16)'
                        : 'rgba(248, 113, 113, 0.16)',
                      border: `1px solid ${
                        inspectedDetails.isOpen ? 'rgba(74, 222, 128, 0.5)' : 'rgba(248, 113, 113, 0.5)'
                      }`,
                      color: inspectedDetails.isOpen ? '#4ADE80' : '#F87171',
                    }}
                  >
                    {inspectedDetails.isOpen ? `OPEN · ${activeSeat.id}` : `FOLD · ${activeSeat.id}`}
                  </div>
                </div>

                {/* Tier & Combos Row */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <span
                    style={{
                      fontSize: 'var(--academy-detail, 1rem)',
                      fontWeight: 700,
                      padding: '4px 10px',
                      borderRadius: 8,
                      background: inspectedDetails.tierInfo.bg,
                      border: `1px solid ${inspectedDetails.tierInfo.border}`,
                      color: inspectedDetails.tierInfo.color,
                    }}
                  >
                    {inspectedDetails.tierInfo.tier}
                  </span>
                  <span
                    style={{
                      fontSize: 'var(--academy-detail, 1rem)',
                      fontWeight: 700,
                      padding: '4px 10px',
                      borderRadius: 8,
                      background: 'rgba(15, 23, 42, 0.65)',
                      border: '1px solid var(--sp-border, #1e293b)',
                      color: '#cbd5e1',
                    }}
                  >
                    {inspectedDetails.combos} Combos
                  </span>
                </div>

                <div
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    background: 'rgba(6, 16, 31, 0.65)',
                    border: '1px solid var(--sp-border, #283654)',
                    fontSize: 'var(--academy-copy, 1.125rem)',
                    lineHeight: 1.5,
                    color: '#E2E8F0',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#00D4FF', marginBottom: 4 }}>
                    <Info size={14} />
                    <span>Why {inspectedDetails.isOpen ? 'Open' : 'Fold'} From {activeSeat.id}</span>
                  </div>
                  {inspectedDetails.openReason}
                </div>

                <div style={{ fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.5, color: '#CBD5E1' }}>
                  <strong style={{ color: '#F8FAFC' }}>Playability: </strong>
                  {inspectedDetails.playability}
                </div>

                <div
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    background: 'rgba(59, 130, 246, 0.08)',
                    border: '1px solid rgba(59, 130, 246, 0.32)',
                    fontSize: 'var(--academy-detail, 1rem)',
                    lineHeight: 1.5,
                    color: '#BAE6FD',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800, color: '#60A5FA', marginBottom: 3 }}>
                    <ShieldAlert size={14} />
                    <span>Domination &amp; Reverse Implied Odds</span>
                  </div>
                  {inspectedDetails.dominanceNote}
                </div>

                <button
                  type="button"
                  className="sp-hm-primary-btn"
                  onClick={() => setMode('quiz')}
                  style={{ width: '100%', marginTop: 2 }}
                >
                  <Target size={16} />
                  <span>Test Yourself: Spot Dominated Traps</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODE B: SORT & SPOT DOMINATED TRAPS QUIZ */}
        {mode === 'quiz' && !quizFinished && (
          <div>
            {/* Progress Bar */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                marginBottom: 10,
                fontSize: 'var(--academy-copy, 1.125rem)',
              }}
            >
              <span style={{ fontWeight: 700, color: '#cbd5e1' }}>
                Hand {quizIndex + 1} Of {QUIZ_HANDS.length}
              </span>
              <span style={{ fontWeight: 700, color: '#4ADE80' }}>
                Accuracy: {correctCount} / {quizIndex + (selectedAnswer !== null ? 1 : 0)}
              </span>
            </div>
            <div
              style={{
                height: 6,
                borderRadius: 6,
                background: 'var(--sp-surface-2, #0f172a)',
                overflow: 'hidden',
                marginBottom: 18,
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${((quizIndex + (selectedAnswer !== null ? 1 : 0)) / QUIZ_HANDS.length) * 100}%`,
                  background: 'linear-gradient(90deg, #00D4FF, #4ADE80)',
                  transition: 'width 0.25s ease',
                }}
              />
            </div>

            {/* Dealt Hand Display */}
            <div
              style={{
                background:
                  arenaTheme?.feltLayers ||
                  'radial-gradient(circle at top, #132A2E, #06101F)',
                border: '1px solid var(--sp-border-strong, #283654)',
                borderRadius: 8,
                padding: '20px 16px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                gap: 14,
              }}
            >
              <div style={{ fontSize: 'var(--academy-detail, 1rem)', fontWeight: 700, color: '#E2E8F0', letterSpacing: '0.04em' }}>
                {currentQuestion.context}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
                {currentQuestion.cards.map((c) => (
                  <Card
                    key={`${currentQuestion.id}-${c.rank}${c.suit}`}
                    rank={c.rank}
                    suit={c.suit}
                    size="large"
                    animate="deal"
                    fourColorDeck={prefs.fourColorDeck}
                    colorBlind={Boolean(prefs.colorBlindDeck)}
                    deckStyle={deckStyle}
                    cardBackUrl={arenaTheme?.cardBackUrl}
                  />
                ))}
              </div>

              <div
                style={{
                  fontSize: 22,
                  fontWeight: 900,
                  color: '#f8fafc',
                  letterSpacing: '0.03em',
                }}
              >
                {currentQuestion.code}
              </div>
            </div>

            {/* Classification Buttons */}
            <div className="sp-hm-quiz-options">
              {QUIZ_OPTIONS.map((opt, idx) => {
                const isChosen = selectedAnswer === opt.id;
                const isCorrectOpt = currentQuestion.correct === opt.id;
                let borderColor = 'var(--sp-border, #1e293b)';
                let bg = 'var(--sp-surface-2, #0f172a)';

                if (selectedAnswer !== null) {
                  if (isCorrectOpt) {
                    borderColor = '#4ADE80';
                    bg = 'rgba(74, 222, 128, 0.16)';
                  } else if (isChosen && !isCorrectOpt) {
                    borderColor = '#F87171';
                    bg = 'rgba(248, 113, 113, 0.16)';
                  }
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    className="sp-hm-quiz-btn"
                    disabled={selectedAnswer !== null}
                    onClick={() => handleQuizSelect(opt.id)}
                    style={{ borderColor, background: bg }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: 'var(--academy-copy, 1.125rem)', fontWeight: 800, color: opt.color }}>
                        <span style={{ color: '#94A3B8', fontSize: 'var(--academy-detail, 1rem)', marginRight: 6 }}>[{idx + 1}]</span>
                        {opt.label}
                      </span>
                      {selectedAnswer !== null && isCorrectOpt && <CheckCircle2 size={17} color="#4ADE80" />}
                      {selectedAnswer !== null && isChosen && !isCorrectOpt && <XCircle size={17} color="#F87171" />}
                    </div>
                    <span style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94a3b8' }}>{opt.sub}</span>
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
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
                Keys: 1-3 Pick Tier · Enter / Right Arrow Next
              </span>
            </div>

            {/* Instant Reverse Implied Odds Feedback */}
            {selectedAnswer !== null && (
              <div
                style={{
                  marginTop: 16,
                  padding: 16,
                  borderRadius: 8,
                  background:
                    selectedAnswer === currentQuestion.correct
                      ? 'rgba(74, 222, 128, 0.1)'
                      : 'rgba(248, 113, 113, 0.1)',
                  border: `1px solid ${
                    selectedAnswer === currentQuestion.correct
                      ? 'rgba(74, 222, 128, 0.45)'
                      : 'rgba(248, 113, 113, 0.45)'
                  }`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  {selectedAnswer === currentQuestion.correct ? (
                    <CheckCircle2 size={18} color="#4ADE80" />
                  ) : (
                    <AlertTriangle size={18} color="#F87171" />
                  )}
                  <span style={{ fontWeight: 800, fontSize: 'var(--academy-copy, 1.125rem)', color: '#f8fafc' }}>
                    {selectedAnswer === currentQuestion.correct ? 'Spot On · ' : 'Watch That Domination · '}
                    {currentQuestion.headline}
                  </span>
                </div>

                <p style={{ margin: '0 0 12px', fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.55, color: '#cbd5e1' }}>
                  {currentQuestion.explanation}
                </p>

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 6,
                    marginBottom: 14,
                  }}
                >
                  <span style={{ fontSize: 'var(--academy-detail, 1rem)', fontWeight: 800, color: '#60A5FA', textTransform: 'uppercase' }}>
                    Reverse Implied Odds Watchlist:
                  </span>
                  {currentQuestion.dominatedBy.map((dom) => (
                    <span
                      key={dom}
                      style={{
                        fontSize: 'var(--academy-detail, 1rem)',
                        fontWeight: 700,
                        padding: '3px 8px',
                        borderRadius: 6,
                        background: 'rgba(59, 130, 246, 0.14)',
                        border: '1px solid rgba(59, 130, 246, 0.35)',
                        color: '#BFDBFE',
                      }}
                    >
                      {dom}
                    </span>
                  ))}
                </div>

                <button type="button" className="sp-hm-primary-btn" onClick={handleQuizNext}>
                  <span>{quizIndex + 1 < QUIZ_HANDS.length ? 'Next Hand' : 'View Final Score'}</span>
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* MODE B SUMMARY */}
        {mode === 'quiz' && quizFinished && (
          <div
            style={{
              padding: 24,
              borderRadius: 8,
              background: 'var(--sp-surface-2, #0f172a)',
              border: `1px solid ${finalScorePct >= 70 ? 'rgba(74, 222, 128, 0.5)' : 'rgba(59, 130, 246, 0.5)'}`,
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
            }}
          >
            {finalScorePct >= 70 ? (
              <Sparkles size={34} color="#4ADE80" />
            ) : (
              <ShieldAlert size={34} color="#60A5FA" />
            )}

            <div style={{ fontSize: 28, fontWeight: 900, color: finalScorePct >= 70 ? '#4ADE80' : '#60A5FA' }}>
              {correctCount} / {QUIZ_HANDS.length} ({finalScorePct}%)
            </div>

            <div style={{ fontSize: 16, fontWeight: 800, color: '#f8fafc' }}>
              {finalScorePct >= 70
                ? 'Domination Radar Locked In - Lab 6 Complete'
                : 'Score 70% or Higher to Complete Lab 6'}
            </div>

            <p style={{ margin: 0, maxWidth: 520, fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.55, color: '#cbd5e1' }}>
              {finalScorePct >= 70
                ? 'You can now separate high-equity opens, late-position steals, and dominated offsuit traps before risking a single chip postflop.'
                : 'Review the 13×13 seat ranges in Explore mode, focus on why offsuit weak Kings/Queens/Aces suffer Reverse Implied Odds, and run the 10-hand drill again.'}
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 6 }}>
              <button type="button" className="sp-hm-primary-btn" onClick={handleQuizRestart}>
                <RotateCcw size={16} />
                <span>Replay 10-Hand Drill</span>
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('explore')}
                style={{
                  minHeight: 46,
                  borderRadius: 8,
                  border: '1px solid var(--sp-border-strong, #283654)',
                  background: 'transparent',
                  color: '#E2E8F0',
                  fontWeight: 700,
                  fontSize: 'var(--academy-copy, 1.125rem)',
                  padding: '10px 16px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <Grid3X3 size={16} />
                <span>Back To 13×13 Matrix</span>
              </button>
            </div>
          </div>
        )}

        {/* MODE C: ENDLESS 169-HAND SNAP DRILL */}
        {mode === 'snap' && (
          <div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                marginBottom: 14,
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <span
                  className="sp-hm-stat-pill"
                  style={{ color: '#00D4FF', borderColor: 'rgba(0, 212, 255, 0.4)' }}
                >
                  <Zap size={14} />
                  {countLabel(snapRound, 'Hand')} - All 169 Combos
                </span>
                <span
                  className="sp-hm-stat-pill"
                  style={{
                    color: snapSpot.seatCfg.accent,
                    borderColor: `${snapSpot.seatCfg.accent}66`,
                  }}
                >
                  Seat: {snapSpot.seatCfg.label} ({snapSpot.seatCfg.targetLabel})
                </span>
              </div>

              <button
                type="button"
                onClick={handleSnapReset}
                style={{
                  minHeight: 44,
                  borderRadius: 8,
                  border: '1px solid #283654',
                  background: '#111A2E',
                  color: '#CBD5E1',
                  fontSize: 'var(--academy-detail, 1rem)',
                  fontWeight: 700,
                  padding: '6px 12px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <RotateCcw size={14} />
                <span>Reset Drill ({countLabel(snapAnswered, 'Hand')})</span>
              </button>
            </div>

            <div
              style={{
                background:
                  arenaTheme?.feltLayers ||
                  'radial-gradient(circle at top, #132A2E, #06101F)',
                border: '1px solid #283654',
                borderRadius: 8,
                padding: '20px 16px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                gap: 12,
              }}
            >
              <div
                style={{
                  fontSize: 'var(--academy-detail, 1rem)',
                  fontWeight: 800,
                  color: '#38BDF8',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                }}
              >
                6-Max Cash - Folded To You In {snapSpot.seatCfg.label} ({snapSpot.seatCfg.subtitle})
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
                {snapSpot.cards.map((c) => (
                  <Card
                    key={`${snapSpot.id}-${c.rank}${c.suit}`}
                    rank={c.rank}
                    suit={c.suit}
                    size="large"
                    animate="deal"
                    fourColorDeck={prefs.fourColorDeck}
                    colorBlind={Boolean(prefs.colorBlindDeck)}
                    deckStyle={deckStyle}
                    cardBackUrl={arenaTheme?.cardBackUrl}
                  />
                ))}
              </div>

              <div
                style={{
                  fontSize: 22,
                  fontWeight: 900,
                  color: '#F8FAFC',
                  letterSpacing: '0.03em',
                }}
              >
                {snapSpot.code} From {snapSpot.seatCfg.label}
              </div>
              <div style={{ fontSize: 'var(--academy-copy, 1.125rem)', color: '#94A3B8' }}>
                Pick The Clean Beginner Preflop Decision Against Standard 6-Max Ranges:
              </div>
            </div>

            <div className="sp-hm-snap-options" role="group" aria-label="169-hand snap drill decisions">
              {getSnapDrillOptions(snapSpot.seatCfg.id).map((opt, idx) => {
                const isChosen = snapChoice === opt.id;
                const isCorrectOpt = snapSpot.correct === opt.id;
                let borderColor = '#283654';
                let bg = '#111A2E';

                if (snapChoice !== null) {
                  if (isCorrectOpt) {
                    borderColor = '#4ADE80';
                    bg = 'rgba(74, 222, 128, 0.16)';
                  } else if (isChosen && !isCorrectOpt) {
                    borderColor = '#F87171';
                    bg = 'rgba(248, 113, 113, 0.16)';
                  }
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    className="sp-hm-quiz-btn"
                    disabled={snapChoice !== null}
                    onClick={() => handleSnapSelect(opt.id)}
                    style={{ borderColor, background: bg }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: 'var(--academy-copy, 1.125rem)', fontWeight: 800, color: opt.color }}>
                        <span style={{ color: '#94A3B8', fontSize: 'var(--academy-detail, 1rem)', marginRight: 6 }}>[{idx + 1}]</span>
                        {opt.label}
                      </span>
                      {snapChoice !== null && isCorrectOpt && <CheckCircle2 size={17} color="#4ADE80" />}
                      {snapChoice !== null && isChosen && !isCorrectOpt && <XCircle size={17} color="#F87171" />}
                    </div>
                    <span style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94A3B8' }}>{opt.sub}</span>
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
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
                Keys: 1-4 Pick Action · Enter / Right Arrow Next
              </span>
            </div>

            {snapChoice !== null && (
              <div
                style={{
                  marginTop: 16,
                  padding: 16,
                  borderRadius: 8,
                  background:
                    snapChoice === snapSpot.correct
                      ? 'rgba(74, 222, 128, 0.1)'
                      : 'rgba(248, 113, 113, 0.1)',
                  border: `1px solid ${
                    snapChoice === snapSpot.correct
                      ? 'rgba(74, 222, 128, 0.45)'
                      : 'rgba(248, 113, 113, 0.45)'
                  }`,
                }}
                role="status"
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  {snapChoice === snapSpot.correct ? (
                    <CheckCircle2 size={18} color="#4ADE80" />
                  ) : (
                    <AlertTriangle size={18} color="#F87171" />
                  )}
                  <span style={{ fontWeight: 800, fontSize: 'var(--academy-copy, 1.125rem)', color: '#F8FAFC' }}>
                    {snapChoice === snapSpot.correct ? 'Clean Read - ' : 'Range Check - '}
                    {snapSpot.headline}
                  </span>
                </div>

                <p style={{ margin: '0 0 8px', fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.55, color: '#CBD5E1' }}>
                  {snapChoice === 'limp_trap'
                    ? `Never open-limp first in! Limping sacrifices fold equity and invites multiway pots out of position. ${snapSpot.details.openReason}`
                    : snapSpot.details.openReason}
                </p>

                <p style={{ margin: '0 0 12px', fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.5, color: '#94A3B8' }}>
                  {snapSpot.details.dominanceNote}
                </p>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 14 }}>
                  <span
                    style={{
                      fontSize: 'var(--academy-detail, 1rem)',
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: 6,
                      background: snapSpot.details.tierInfo.bg,
                      border: `1px solid ${snapSpot.details.tierInfo.border}`,
                      color: snapSpot.details.tierInfo.color,
                    }}
                  >
                    {snapSpot.details.tierInfo.tier}
                  </span>
                  <span
                    style={{
                      fontSize: 'var(--academy-detail, 1rem)',
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: 6,
                      background: 'rgba(6, 16, 31, 0.6)',
                      border: '1px solid #283654',
                      color: '#CBD5E1',
                    }}
                  >
                    {countLabel(snapSpot.details.combos, 'Combo')}
                  </span>
                  <span
                    style={{
                      fontSize: 'var(--academy-detail, 1rem)',
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: 6,
                      background: 'rgba(56, 189, 248, 0.12)',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                      color: '#BAE6FD',
                    }}
                  >
                    {snapSpot.openSeats.length > 0
                      ? `Opens From: ${snapSpot.openSeats.join(', ')}`
                      : 'Opens From: None (Fold All Seats)'}
                  </span>
                </div>

                <button type="button" className="sp-hm-primary-btn" onClick={handleSnapNext}>
                  <span>Deal Next Random Hand</span>
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
