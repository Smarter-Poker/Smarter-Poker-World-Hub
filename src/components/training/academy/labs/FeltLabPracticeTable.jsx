import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ShieldCheck,
  Eye,
  EyeOff,
  Award,
  CheckCircle2,
  XCircle,
  ChevronRight,
  RotateCcw,
  Calculator,
  Layers,
  MessageSquare,
  HelpCircle,
  Sparkles,
  Scale,
  User,
  Target,
  Copy,
  FileText,
  BookmarkCheck,
  Trophy,
  Volume2,
  VolumeX,
  Palette,
  Compass,
  Users,
  Infinity as InfinityIcon,
  Save,
  RefreshCw,
  Megaphone,
  ClipboardPaste,
  BookOpen,
  Flame,
  Gavel,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import Card from '../../Card';
import Chip, { ChipStack } from '../../Chip';
import {
  requiredEquity,
  priceOfCall,
  hitByRiver,
  hitOnRiver,
  pct,
} from '../../../../lib/learn/pokerMath';
import { authedFetch, getAccessToken } from '../../../../lib/authUtils';
import {
  useAcademyPrefs,
  getSuitPalette,
  recordGuestFeltLabHand,
} from '../../../../lib/academy/academyPrefs';
import { countLabel } from '../../../../lib/format/countLabel.mjs';
import { useHaptics } from '../../../../hooks/useHaptics';
import { trainingSounds } from '../../../../utils/trainingSounds';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';
import {
  ARENA_BACKGROUND_SIZE,
  ARENA_BACKGROUND_REPEAT,
  ARENA_BACKDROP_COLOR,
} from '../../../../lib/clubArenaTheme';
import InlineLingoHighlighter from '../InlineLingoHighlighter';
import { recordAcademyFunnelEvent } from '../../../../lib/academy/academyTelemetry';
import {
  AI_PERSONAS,
  AI_PLAYER_ORDER,
  FELT_LAB_TIERS,
  CURATED_HANDS,
  ORBIT_SEAT_ORDER,
  generateProceduralTier6Hand,
  buildFullOrbitHands,
} from './feltLabHands';
import {
  NINE_MAX_SEAT_ORDER,
  SIX_MAX_SEAT_ORDER,
  FELT_LAB_VARIANTS,
  FELT_LAB_A11Y_EVENT,
  loadFeltLabA11yPrefs,
  saveFeltLabA11yPrefs,
  getColorBlindSuitPalette,
  isHeroInPosition,
  computePloPotLimitMax,
  evaluateBestPloHand,
  buildHandsForVariantMode,
  resolveLessonFeltSpot,
} from './feltLabVariantsData';

const FeltLabReplayScrubber = dynamic(() => import('./FeltLabReplayScrubber'), {
  ssr: false,
});
const FeltLabScoutDrawer = dynamic(() => import('./FeltLabScoutDrawer'), {
  ssr: false,
});
const FeltLabThemePicker = dynamic(() => import('./FeltLabThemePicker'), {
  ssr: false,
});
const FeltLabHandImportModal = dynamic(() => import('./FeltLabHandImportModal'), {
  ssr: false,
});

// Re-export hand dataset & Tier 6 / Orbit generators for downstream consumers & tests.
// Verified forensic card anchors in feltLabHands.js:
// { id: 'h3', river: { rank: '3', suit: 'c' } }, { id: 'h5', hero: [{ rank: 'Q', suit: 'd' }, { rank: '9', suit: 'c' }] }
export {
  CURATED_HANDS,
  AI_PERSONAS,
  AI_PLAYER_ORDER,
  FELT_LAB_TIERS,
  ORBIT_SEAT_ORDER,
  generateProceduralTier6Hand,
  buildFullOrbitHands,
};

// ============================================================================
// REAL 5-CARD / 7-CARD TEXAS HOLDEM HAND EVALUATOR (TABLE HUD)
// ============================================================================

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

function getStraightHigh(sortedDescUniqueVals) {
  if (sortedDescUniqueVals.length < 5) return 0;
  for (let i = 0; i <= sortedDescUniqueVals.length - 5; i += 1) {
    if (sortedDescUniqueVals[i] - sortedDescUniqueVals[i + 4] === 4) {
      return sortedDescUniqueVals[i];
    }
  }
  if (
    sortedDescUniqueVals.includes(14) &&
    sortedDescUniqueVals.includes(5) &&
    sortedDescUniqueVals.includes(4) &&
    sortedDescUniqueVals.includes(3) &&
    sortedDescUniqueVals.includes(2)
  ) {
    return 5;
  }
  return 0;
}

function evaluateFiveCards(cards) {
  const vals = cards.map((c) => RANK_VAL[c.rank]).sort((a, b) => b - a);
  const suits = cards.map((c) => c.suit);
  const isFlush = suits.every((s) => s === suits[0]);

  const counts = {};
  vals.forEach((v) => {
    counts[v] = (counts[v] || 0) + 1;
  });

  const groups = Object.entries(counts)
    .map(([v, cnt]) => ({ val: Number(v), cnt }))
    .sort((a, b) => (b.cnt !== a.cnt ? b.cnt - a.cnt : b.val - a.val));

  const uniqueVals = Array.from(new Set(vals)).sort((a, b) => b - a);
  const straightHigh = getStraightHigh(uniqueVals);

  if (isFlush && straightHigh > 0) {
    if (straightHigh === 14) {
      return {
        category: 9,
        score: [9, 14],
        label: 'Royal Flush',
        detail: 'Unbeatable Ace-High Straight Flush',
      };
    }
    return {
      category: 8,
      score: [8, straightHigh],
      label: `Straight Flush (${VAL_NAME[straightHigh]} High)`,
      detail: `${VAL_NAME[straightHigh]}-high straight flush`,
    };
  }

  if (groups[0].cnt === 4) {
    return {
      category: 7,
      score: [7, groups[0].val, groups[1].val],
      label: `Four of a Kind, ${VAL_PLURAL[groups[0].val]}`,
      detail: `${VAL_NAME[groups[1].val]} kicker`,
    };
  }

  if (groups[0].cnt === 3 && groups[1].cnt === 2) {
    return {
      category: 6,
      score: [6, groups[0].val, groups[1].val],
      label: `Full House, ${VAL_PLURAL[groups[0].val]} full of ${VAL_PLURAL[groups[1].val]}`,
      detail: 'Boat',
    };
  }

  if (isFlush) {
    return {
      category: 5,
      score: [5, ...vals],
      label: `Flush, ${VAL_NAME[vals[0]]} High`,
      detail: `${VAL_NAME[vals[0]]}-${VAL_NAME[vals[1]]} flush`,
    };
  }

  if (straightHigh > 0) {
    return {
      category: 4,
      score: [4, straightHigh],
      label: `Straight, ${VAL_NAME[straightHigh]} High`,
      detail:
        straightHigh === 5
          ? 'Wheel straight (5-4-3-2-A)'
          : `${VAL_NAME[straightHigh]}-high straight`,
    };
  }

  if (groups[0].cnt === 3) {
    const kickers = groups.slice(1).map((g) => g.val);
    return {
      category: 3,
      score: [3, groups[0].val, ...kickers],
      label: `Three of a Kind, ${VAL_PLURAL[groups[0].val]}`,
      detail: `${VAL_NAME[kickers[0]]} kicker`,
    };
  }

  if (groups[0].cnt === 2 && groups[1].cnt === 2) {
    return {
      category: 2,
      score: [2, groups[0].val, groups[1].val, groups[2].val],
      label: `Two Pair, ${VAL_PLURAL[groups[0].val]} & ${VAL_PLURAL[groups[1].val]}`,
      detail: `${VAL_NAME[groups[2].val]} kicker`,
    };
  }

  if (groups[0].cnt === 2) {
    const kickers = groups.slice(1).map((g) => g.val);
    return {
      category: 1,
      score: [1, groups[0].val, ...kickers],
      label: `One Pair, ${VAL_PLURAL[groups[0].val]}`,
      detail: `${VAL_NAME[kickers[0]]} kicker`,
      pairVal: groups[0].val,
      topKicker: kickers[0],
    };
  }

  return {
    category: 0,
    score: [0, ...vals],
    label: `High Card, ${VAL_NAME[vals[0]]}`,
    detail: `${VAL_NAME[vals[1]]} kicker`,
  };
}

function evaluateBestHand(holeCards, boardCards) {
  const all = [...holeCards, ...boardCards];
  if (all.length < 5) {
    const v1 = RANK_VAL[holeCards[0].rank];
    const v2 = RANK_VAL[holeCards[1].rank];
    const hi = Math.max(v1, v2);
    const lo = Math.min(v1, v2);
    if (v1 === v2) {
      return {
        category: 1,
        score: [1, hi],
        label: `Pocket ${VAL_PLURAL[hi]}`,
        detail: 'Made pair preflop',
      };
    }
    const suited = holeCards[0].suit === holeCards[1].suit ? 'Suited' : 'Offsuit';
    return {
      category: 0,
      score: [0, hi, lo],
      label: `${VAL_NAME[hi]}-${VAL_NAME[lo]} High (${suited})`,
      detail: 'Unpaired starting hand',
    };
  }

  let best = null;
  const n = all.length;
  for (let a = 0; a < n - 4; a += 1) {
    for (let b = a + 1; b < n - 3; b += 1) {
      for (let c = b + 1; c < n - 2; c += 1) {
        for (let d = c + 1; d < n - 1; d += 1) {
          for (let e = d + 1; e < n; e += 1) {
            const candidate = evaluateFiveCards([all[a], all[b], all[c], all[d], all[e]]);
            if (!best || compareScoreVectors(candidate.score, best.score) > 0) {
              best = candidate;
            }
          }
        }
      }
    }
  }

  if (best && best.category === 1 && boardCards.length >= 3) {
    const boardVals = boardCards.map((c) => RANK_VAL[c.rank]).sort((a, b) => b - a);
    const heroVals = holeCards.map((c) => RANK_VAL[c.rank]);
    const isPocketPair = heroVals[0] === heroVals[1] && heroVals[0] === best.pairVal;
    const kickerName = VAL_NAME[best.topKicker];
    if (isPocketPair && best.pairVal > boardVals[0]) {
      best.label = `Overpair, ${VAL_PLURAL[best.pairVal]}`;
    } else if (best.pairVal === boardVals[0] && heroVals.includes(best.pairVal)) {
      best.label = `Top Pair, ${VAL_PLURAL[best.pairVal]} - ${kickerName} Kicker`;
    } else if (best.pairVal === boardVals[1] && heroVals.includes(best.pairVal)) {
      best.label = `Second Pair, ${VAL_PLURAL[best.pairVal]} - ${kickerName} Kicker`;
    }
  }

  return best;
}

function classifyBoardTexture(boardCards) {
  if (boardCards.length < 3) {
    return { label: 'Preflop', color: '#94a3b8', note: 'No community cards dealt yet' };
  }
  const suits = {};
  const ranks = {};
  const vals = [];
  boardCards.forEach((c) => {
    suits[c.suit] = (suits[c.suit] || 0) + 1;
    ranks[c.rank] = (ranks[c.rank] || 0) + 1;
    vals.push(RANK_VAL[c.rank]);
  });

  const maxSuit = Math.max(...Object.values(suits));
  const maxRank = Math.max(...Object.values(ranks));
  const uniqueSorted = Array.from(new Set(vals)).sort((a, b) => a - b);

  let connectedCount = 0;
  for (let i = 0; i < uniqueSorted.length - 1; i += 1) {
    if (uniqueSorted[i + 1] - uniqueSorted[i] <= 2) {
      connectedCount += 1;
    }
  }

  if (maxSuit >= 3) {
    return {
      label: 'Monotone / Flush-Heavy',
      color: '#22D3EE',
      note: '3+ cards of the same suit - watch for made flushes & blocker dynamics.',
    };
  }
  if (maxRank >= 2) {
    return {
      label: 'Paired',
      color: '#38BDF8',
      note: 'Paired community card - fewer combos hit, full houses possible.',
    };
  }
  if (connectedCount >= 2 || (maxSuit === 2 && connectedCount >= 1)) {
    return {
      label: 'Wet / Dynamic',
      color: '#60A5FA',
      note: 'Multiple straight and/or flush draws present - protect strong hands.',
    };
  }
  return {
    label: 'Dry / Static',
    color: '#00D4FF',
    note: 'Disconnected rainbow texture - hand equities change slowly across streets.',
  };
}

function estimateHeroOuts(holeCards, boardCards, heroEval) {
  if (boardCards.length < 3 || boardCards.length >= 5) {
    return { outs: 0, label: 'No draws remaining' };
  }
  if (heroEval && heroEval.category >= 4) {
    return { outs: 0, label: 'Already a made Straight or better' };
  }

  const all = [...holeCards, ...boardCards];
  const suitCounts = {};
  all.forEach((c) => {
    suitCounts[c.suit] = (suitCounts[c.suit] || 0) + 1;
  });

  let flushOuts = 0;
  let flushSuit = null;
  Object.entries(suitCounts).forEach(([s, cnt]) => {
    if (cnt === 4 && holeCards.some((c) => c.suit === s)) {
      flushOuts = 9;
      flushSuit = s;
    }
  });

  const seenKeys = new Set(all.map((c) => `${c.rank}${c.suit}`));
  const uniqueVals = new Set(all.map((c) => RANK_VAL[c.rank]));
  const straightRanks = new Set();

  for (let v = 2; v <= 14; v += 1) {
    if (uniqueVals.has(v)) continue;
    const testVals = Array.from(new Set([...uniqueVals, v])).sort((a, b) => b - a);
    if (getStraightHigh(testVals) > 0) {
      straightRanks.add(v);
    }
  }

  let straightOuts = 0;
  const valToRank = Object.fromEntries(Object.entries(RANK_VAL).map(([k, v]) => [v, k]));
  straightRanks.forEach((v) => {
    const r = valToRank[v];
    ['s', 'h', 'd', 'c'].forEach((s) => {
      if (s === flushSuit) return;
      if (!seenKeys.has(`${r}${s}`)) {
        straightOuts += 1;
      }
    });
  });

  if (flushOuts > 0 && straightOuts > 0) {
    return { outs: flushOuts + straightOuts, label: 'Combo Flush + Straight Draw' };
  }
  if (flushOuts > 0) {
    return { outs: flushOuts, label: 'Flush Draw' };
  }
  if (straightOuts >= 8) {
    return { outs: straightOuts, label: 'Open-Ended Straight Draw' };
  }
  if (straightOuts >= 4) {
    return { outs: straightOuts, label: 'Gutshot Straight Draw' };
  }

  const boardMax = Math.max(...boardCards.map((c) => RANK_VAL[c.rank]));
  const heroVals = holeCards.map((c) => RANK_VAL[c.rank]);
  if (heroEval && heroEval.category === 0) {
    const overcards = heroVals.filter((v) => v > boardMax).length;
    if (overcards === 2) return { outs: 6, label: 'Two Overcards' };
    if (overcards === 1) return { outs: 3, label: 'One Overcard' };
  }
  if (heroEval && heroEval.category === 1 && heroVals[0] === heroVals[1] && heroVals[0] < boardMax) {
    return { outs: 2, label: 'Set Draw (2 Outs)' };
  }

  return { outs: 0, label: 'Made hand / Value showdown' };
}

const STREET_ORDER = ['preflop', 'flop', 'turn', 'river'];
const STREET_LABELS = {
  preflop: 'Preflop',
  flop: 'Flop',
  turn: 'Turn',
  river: 'River',
  showdown: 'Showdown',
};
const BIG_BLIND = 2;
const STARTING_STACK = 200;
const PA_PREFILL_STORAGE_KEY = 'sp_pa_prefill_hand_v1';

const RANK_SPOKEN = {
  '2': 'Two',
  '3': 'Three',
  '4': 'Four',
  '5': 'Five',
  '6': 'Six',
  '7': 'Seven',
  '8': 'Eight',
  '9': 'Nine',
  T: 'Ten',
  J: 'Jack',
  Q: 'Queen',
  K: 'King',
  A: 'Ace',
};

const SUIT_SPOKEN = {
  s: 'Spades',
  h: 'Hearts',
  d: 'Diamonds',
  c: 'Clubs',
};

function describeCardsForDealerVoice(cards = []) {
  return cards
    .map((c) => `${RANK_SPOKEN[c.rank] || c.rank} of ${SUIT_SPOKEN[c.suit] || c.suit}`)
    .join(', ');
}

function FeltCard({
  rank,
  suit,
  faceDown = false,
  size = 'medium',
  cardBack = 'blue',
  cardBackUrl,
  fourColorDeck = false,
  colorBlindHighContrast = false,
  reducedMotion = false,
}) {
  const palette = colorBlindHighContrast
    ? getColorBlindSuitPalette(suit, false)
    : getSuitPalette(suit, fourColorDeck, false);
  const showSuitAccent = !faceDown && (fourColorDeck || colorBlindHighContrast);
  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: -12, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: reducedMotion ? 0 : 0.22, ease: 'easeOut' }}
      style={{
        position: 'relative',
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 3,
      }}
    >
      <div
        style={{
          borderRadius: 6,
          padding: showSuitAccent ? 2 : 0,
          border: showSuitAccent ? `2px solid ${palette.border}` : '2px solid transparent',
          background: showSuitAccent ? palette.bg : 'transparent',
          transition: 'border-color 0.15s ease, background 0.15s ease',
        }}
      >
        <Card
          rank={rank}
          suit={suit}
          faceDown={faceDown}
          size={size}
          cardBack={cardBack}
          cardBackUrl={cardBackUrl}
          fourColorDeck={fourColorDeck || colorBlindHighContrast}
        />
      </div>
      {!faceDown && (
        <span
          aria-hidden="true"
          style={{
            fontSize: 12,
            fontWeight: 900,
            lineHeight: 1,
            padding: '2px 5px',
            borderRadius: 4,
            color: palette.fg,
            background: showSuitAccent ? palette.bg : 'rgba(6, 16, 31, 0.88)',
            border: `1px solid ${showSuitAccent ? palette.border : 'rgba(148, 163, 184, 0.28)'}`,
            letterSpacing: '0.02em',
          }}
        >
          {rank}
          {palette.symbol}
        </span>
      )}
    </motion.div>
  );
}

function DealerButtonPuck({ dealerButton }) {
  return (
    <span
      title="Dealer Button"
      aria-label="Dealer Button"
      className="sp-fl-dealer-puck"
      style={{
        background:
          dealerButton?.bg ||
          'linear-gradient(145deg, #ffffff 0%, #e8e8e8 50%, #d0d0d0 100%)',
        color: dealerButton?.color || '#111111',
      }}
    >
      D
    </span>
  );
}

export default function FeltLabPracticeTable({
  initialTier = 1,
  initialSpotLessonId = null,
  onComplete,
}) {
  const router = useRouter();
  const haptic = useHaptics();
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [prefs, updatePrefs] = useAcademyPrefs();
  const [a11yPrefs, setA11yPrefs] = useState({
    colorBlindHighContrast: false,
    spokenDealerCalls: false,
  });
  const arenaTheme = useClubArenaTableTheme('NLH');
  const clampedInit = Math.min(6, Math.max(1, Number(initialTier) || 1));
  const [tier, setTier] = useState(clampedInit);
  const [isOrbitMode, setIsOrbitMode] = useState(false);
  const [variantMode, setVariantMode] = useState(null); // null | 'nine_max' | 'multiway' | 'plo' | 'bubble' | 'rules'
  const [importedHand, setImportedHand] = useState(null);
  const [importedMatchedLessons, setImportedMatchedLessons] = useState([]);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [activeLessonSpot, setActiveLessonSpot] = useState(null);
  const [orbitSeedOffset, setOrbitSeedOffset] = useState(0);
  const [orbitAutoRebuyCount, setOrbitAutoRebuyCount] = useState(0);
  const [orbitAutoRebuyNote, setOrbitAutoRebuyNote] = useState(null);
  const [orbitHandResults, setOrbitHandResults] = useState([]);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const [trainingWheelsHelperOn, setTrainingWheelsHelperOn] = useState(clampedInit <= 4);
  const [stackUnit, setStackUnit] = useState('dollars'); // 'dollars' | 'bb'
  const [endlessSeedOffset, setEndlessSeedOffset] = useState(0);
  const [endlessHandsCompleted, setEndlessHandsCompleted] = useState(0);
  const [endlessSavedCount, setEndlessSavedCount] = useState(0);
  const [endlessSaving, setEndlessSaving] = useState(false);
  const [customBetAmount, setCustomBetAmount] = useState(null);
  const [heroStreetBet, setHeroStreetBet] = useState(0);
  const [streetSnapshots, setStreetSnapshots] = useState([]);
  const [replayScrubberOpen, setReplayScrubberOpen] = useState(false);
  const [replayScrubberIdx, setReplayScrubberIdx] = useState(0);
  const soundTimersRef = useRef([]);
  const prevInitialTierRef = useRef(clampedInit);
  const loadedSpotRef = useRef(null);

  useEffect(() => {
    setA11yPrefs(loadFeltLabA11yPrefs());
    if (typeof window === 'undefined') return undefined;
    const handleSync = (e) => {
      if (e?.detail) setA11yPrefs(e.detail);
      else setA11yPrefs(loadFeltLabA11yPrefs());
    };
    window.addEventListener(FELT_LAB_A11Y_EVENT, handleSync);
    return () => window.removeEventListener(FELT_LAB_A11Y_EVENT, handleSync);
  }, []);

  const colorBlindHighContrast =
    typeof prefs?.colorBlindHighContrast === 'boolean'
      ? prefs.colorBlindHighContrast
      : Boolean(a11yPrefs.colorBlindHighContrast);
  const spokenDealerCalls =
    typeof prefs?.spokenDealerCalls === 'boolean'
      ? prefs.spokenDealerCalls
      : Boolean(a11yPrefs.spokenDealerCalls);

  const cancelDealerSpeech = useCallback(() => {
    if (typeof window === 'undefined') return;
    try {
      if (window.speechSynthesis && typeof window.speechSynthesis.cancel === 'function') {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Ignore speech synthesis errors in restricted webviews
    }
  }, []);

  const speakDealerCall = useCallback(
    (message) => {
      if (!spokenDealerCalls || !message || typeof window === 'undefined') return;
      try {
        if (!('speechSynthesis' in window) || typeof window.SpeechSynthesisUtterance === 'undefined') {
          return;
        }
        window.speechSynthesis.cancel();
        const utter = new window.SpeechSynthesisUtterance(String(message));
        utter.rate = 1.03;
        utter.pitch = 1.0;
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignore restricted Web Speech errors
      }
    },
    [spokenDealerCalls]
  );

  useEffect(() => {
    if (!spokenDealerCalls) {
      cancelDealerSpeech();
    }
  }, [spokenDealerCalls, cancelDealerSpeech]);

  useEffect(() => () => cancelDealerSpeech(), [cancelDealerSpeech]);

  const toggleSpokenDealerCalls = useCallback(() => {
    haptic('light');
    const nextVal = !spokenDealerCalls;
    const nextA11y = saveFeltLabA11yPrefs({ spokenDealerCalls: nextVal });
    setA11yPrefs(nextA11y);
    updatePrefs({ spokenDealerCalls: nextVal });
    if (!nextVal) {
      cancelDealerSpeech();
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utter = new window.SpeechSynthesisUtterance('Spoken Dealer Calls On.');
        utter.rate = 1.03;
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignore Web Speech errors
      }
    }
  }, [haptic, spokenDealerCalls, updatePrefs, cancelDealerSpeech]);

  const clearSoundTimers = useCallback(() => {
    soundTimersRef.current.forEach((id) => clearTimeout(id));
    soundTimersRef.current = [];
  }, []);

  useEffect(() => () => clearSoundTimers(), [clearSoundTimers]);

  const playCue = useCallback(
    (cueName, delayMs = 0) => {
      if (prefs.soundMuted) return;
      const trigger = () => {
        try {
          trainingSounds.play(cueName);
        } catch {
          // Ignore audio context errors in restricted webviews
        }
      };
      if (delayMs > 0) {
        const timerId = setTimeout(trigger, delayMs);
        soundTimersRef.current.push(timerId);
      } else {
        trigger();
      }
    },
    [prefs.soundMuted]
  );

  const [handIdx, setHandIdx] = useState(0);
  const [street, setStreet] = useState('preflop'); // 'preflop' | 'flop' | 'turn' | 'river' | 'showdown'
  const [foldedOnStreet, setFoldedOnStreet] = useState(null);
  const [pot, setPot] = useState(CURATED_HANDS[0].streets.preflop.pot);
  const [heroStack, setHeroStack] = useState(STARTING_STACK);
  const [villainStack, setVillainStack] = useState(STARTING_STACK);
  const [handStartStacks, setHandStartStacks] = useState({
    hero: STARTING_STACK,
    villain: STARTING_STACK,
  });
  const [scoredEndStacks, setScoredEndStacks] = useState(null);
  const [isPracticeReplay, setIsPracticeReplay] = useState(false);
  const [replayDecisionLog, setReplayDecisionLog] = useState([]);
  const [inspectedArchetype, setInspectedArchetype] = useState(null);
  const [betIntent, setBetIntent] = useState('value'); // 'value' | 'bluff' (Phase 4 wheel)
  const [lastFeedback, setLastFeedback] = useState(null);
  const [handOutcome, setHandOutcome] = useState(null);
  const [decisionLog, setDecisionLog] = useState([]);
  const [matchFinished, setMatchFinished] = useState(false);
  const [completionFired, setCompletionFired] = useState(false);
  const [copiedHandLog, setCopiedHandLog] = useState(false);
  const [savedToNotes, setSavedToNotes] = useState(false);
  const [championBadgeAwarded, setChampionBadgeAwarded] = useState(null);

  const orbitHands = useMemo(() => buildFullOrbitHands(orbitSeedOffset), [orbitSeedOffset]);
  const variantHands = useMemo(
    () => (variantMode ? buildHandsForVariantMode(variantMode) : []),
    [variantMode]
  );
  const activeVariantMeta = useMemo(
    () => FELT_LAB_VARIANTS.find((v) => v.id === variantMode) || null,
    [variantMode]
  );
  const isEndlessTier = !isOrbitMode && !variantMode && !importedHand && !activeLessonSpot && tier === 6;
  const matchLength = importedHand || activeLessonSpot
    ? 1
    : variantMode
    ? variantHands.length
    : isOrbitMode
    ? orbitHands.length
    : tier === 5
    ? 10
    : 5;

  const hand = useMemo(() => {
    if (importedHand) return importedHand;
    if (activeLessonSpot?.hand) return activeLessonSpot.hand;
    if (variantMode && variantHands.length > 0) {
      return variantHands[handIdx % variantHands.length];
    }
    if (isOrbitMode) {
      return orbitHands[handIdx % orbitHands.length];
    }
    if (isEndlessTier) {
      return generateProceduralTier6Hand(handIdx + 1, endlessSeedOffset);
    }
    return CURATED_HANDS[handIdx % CURATED_HANDS.length];
  }, [
    importedHand,
    activeLessonSpot,
    variantMode,
    variantHands,
    isOrbitMode,
    orbitHands,
    isEndlessTier,
    handIdx,
    endlessSeedOffset,
  ]);

  const activeBigBlind = Number(hand?.bigBlind) || BIG_BLIND;
  const activeStartingStack = Number(hand?.startingStack) || STARTING_STACK;
  const activeButtonPos = hand.buttonPos || 'BTN';

  const villain = AI_PERSONAS[hand.villainId] || AI_PERSONAS.sam;
  const inspectedPlayer = inspectedArchetype ? AI_PERSONAS[inspectedArchetype] || null : null;
  const streetCfg = street !== 'showdown' ? hand.streets[street] : null;
  const arenaControls = arenaTheme?.actionControls || null;

  const formatAmount = useCallback(
    (dollars) => {
      const safe = Math.max(0, Number(dollars) || 0);
      if (stackUnit === 'bb') {
        const bbVal = safe / activeBigBlind;
        return `${Number.isInteger(bbVal) ? bbVal : bbVal.toFixed(1)} BB`;
      }
      if (hand?.isMttBubble) {
        return `${safe.toLocaleString('en-US')}`;
      }
      return `$${safe}`;
    },
    [stackUnit, activeBigBlind, hand?.isMttBubble]
  );

  const toggleStackUnit = useCallback(() => {
    haptic('light');
    setStackUnit((prev) => (prev === 'dollars' ? 'bb' : 'dollars'));
  }, [haptic]);

  const toggleInspectArchetype = (archetypeId) => {
    if (!archetypeId || !AI_PERSONAS[archetypeId]) return;
    haptic('light');
    setInspectedArchetype((prev) => (prev === archetypeId ? null : archetypeId));
  };

  const visibleBoard = useMemo(() => {
    const effectiveStreet = street === 'showdown' && foldedOnStreet ? foldedOnStreet : street;
    if (effectiveStreet === 'preflop') return [];
    if (effectiveStreet === 'flop') return hand.board.slice(0, 3);
    if (effectiveStreet === 'turn') return hand.board.slice(0, 4);
    return hand.board;
  }, [hand, street, foldedOnStreet]);

  const heroEval = useMemo(
    () =>
      hand?.isPlo
        ? evaluateBestPloHand(hand.hero, visibleBoard)
        : evaluateBestHand(hand.hero, visibleBoard),
    [hand?.isPlo, hand.hero, visibleBoard]
  );

  const boardTexture = useMemo(() => classifyBoardTexture(visibleBoard), [visibleBoard]);

  const outsInfo = useMemo(
    () => estimateHeroOuts(hand.hero, visibleBoard, heroEval),
    [hand.hero, visibleBoard, heroEval]
  );

  const potOddsHud = useMemo(() => {
    if (!streetCfg || !streetCfg.facingBet || street === 'preflop' || street === 'river') {
      return null;
    }
    const callAmt = streetCfg.facingBet;
    const potBeforeBet = Math.max(1, pot - callAmt);
    const req = requiredEquity(callAmt, potBeforeBet);
    const price = priceOfCall(callAmt, pot);
    const drawEq = street === 'flop' ? hitByRiver(outsInfo.outs) : hitOnRiver(outsInfo.outs);
    return {
      callAmt,
      req,
      price,
      drawEq,
      outs: outsInfo.outs,
      outsLabel: outsInfo.label,
      isProfitableDraw: outsInfo.outs > 0 && drawEq >= req,
    };
  }, [streetCfg, street, pot, outsInfo]);

  const heroIsInPosition = useMemo(
    () => isHeroInPosition(hand.heroPos, hand.villainPos),
    [hand.heroPos, hand.villainPos]
  );

  const effectiveSpr = useMemo(() => {
    const effectiveStack = Math.min(heroStack, villainStack);
    return Number((effectiveStack / Math.max(1, pot)).toFixed(1));
  }, [heroStack, villainStack, pot]);

  const sprZoneLabel =
    effectiveSpr <= 3 ? 'Low SPR (Commit Zone)' : effectiveSpr <= 7 ? 'Mid SPR' : 'Deep SPR';

  const isTier5Graduation =
    !isOrbitMode && !variantMode && !importedHand && !activeLessonSpot && tier === 5;

  const trainingWheelsHelper = useMemo(() => {
    if (isTier5Graduation || !trainingWheelsHelperOn || !streetCfg || street === 'showdown') {
      return null;
    }
    const callAmt = Number(streetCfg.facingBet || 0);
    const potSize = Number(pot || 0);
    const reqEquityPct =
      callAmt > 0 && potSize + callAmt > 0 ? (callAmt / (potSize + callAmt)) * 100 : 0;
    const roundedReq = Math.round(reqEquityPct);
    const drawEqPct =
      outsInfo.outs > 0 && (street === 'flop' || street === 'turn')
        ? Math.round(
            (street === 'flop' ? hitByRiver(outsInfo.outs) : hitOnRiver(outsInfo.outs)) * 100
          )
        : null;
    return {
      facingBet: callAmt > 0,
      potSize,
      callAmt,
      reqEquityPct,
      roundedReq,
      outs: outsInfo.outs,
      outsLabel: outsInfo.label,
      drawEqPct,
      spr: effectiveSpr,
      sprZoneLabel,
      inPosition: heroIsInPosition,
      guidance:
        callAmt > 0
          ? `Need ${roundedReq}% Equity To Call`
          : 'No Bet To Call - Free Check Available',
    };
  }, [
    isTier5Graduation,
    trainingWheelsHelperOn,
    streetCfg,
    street,
    pot,
    outsInfo,
    effectiveSpr,
    sprZoneLabel,
    heroIsInPosition,
  ]);

  const ploMaxWager = useMemo(() => {
    if (!hand?.isPlo || !streetCfg) return null;
    return computePloPotLimitMax(pot, streetCfg.facingBet || 0);
  }, [hand?.isPlo, pot, streetCfg]);

  const defaultAggroSize = useMemo(() => {
    if (!streetCfg) return activeBigBlind * 4;
    const raw =
      streetCfg.facingBet > 0
        ? streetCfg.raiseSize || streetCfg.facingBet * 3
        : streetCfg.betSize || activeBigBlind * 4;
    if (ploMaxWager !== null) {
      return Math.min(raw, ploMaxWager);
    }
    return raw;
  }, [streetCfg, activeBigBlind, ploMaxWager]);

  const activeAggroSize = useMemo(() => {
    const cap = ploMaxWager !== null ? Math.min(heroStack, ploMaxWager) : heroStack;
    if (customBetAmount !== null) {
      return Math.max(activeBigBlind, Math.min(cap, customBetAmount));
    }
    return Math.max(activeBigBlind, Math.min(cap, defaultAggroSize));
  }, [customBetAmount, defaultAggroSize, heroStack, ploMaxWager, activeBigBlind]);

  const potFractionPresets = useMemo(() => {
    if (!streetCfg || street === 'showdown') return [];
    const minAggro =
      streetCfg.facingBet > 0
        ? Math.max(streetCfg.facingBet * 2, activeBigBlind * 2)
        : activeBigBlind;
    const basePot = Math.max(pot + (streetCfg.facingBet || 0), activeBigBlind * 3);

    if (hand?.isPlo && ploMaxWager !== null) {
      const ploCap = Math.min(heroStack, ploMaxWager);
      const clampPlo = (val) => Math.max(Math.min(minAggro, ploCap), Math.min(ploCap, Math.round(val)));
      return [
        { id: 'half-pot', label: 'Half-Pot', amount: clampPlo(ploMaxWager * 0.5) },
        { id: '75-pot', label: '75% Pot', amount: clampPlo(ploMaxWager * 0.75) },
        { id: 'pot-max', label: 'Pot (Max)', amount: clampPlo(ploMaxWager) },
      ];
    }

    const clampAmt = (val) => Math.max(Math.min(minAggro, heroStack), Math.min(heroStack, Math.round(val)));
    return [
      { id: '33', label: '33%', amount: clampAmt(basePot * 0.33) },
      { id: '50', label: '50%', amount: clampAmt(basePot * 0.5) },
      { id: '75', label: '75%', amount: clampAmt(basePot * 0.75) },
      { id: 'pot', label: 'Pot', amount: clampAmt(basePot) },
      { id: 'allin', label: 'All-In', amount: Math.max(Math.min(minAggro, heroStack), heroStack) },
    ];
  }, [streetCfg, street, pot, heroStack, activeBigBlind, hand?.isPlo, ploMaxWager]);

  const computeStreakStats = useCallback((logArr) => {
    const totalDecisions = logArr.length;
    const decisionsCorrect = logArr.filter((d) => d.isCorrect).length;
    const pctScore = totalDecisions > 0 ? Math.round((decisionsCorrect / totalDecisions) * 100) : 0;
    let runBestStreak = 0;
    let curStreak = 0;
    logArr.forEach((d) => {
      if (d.isCorrect) {
        curStreak += 1;
        if (curStreak > runBestStreak) runBestStreak = curStreak;
      } else {
        curStreak = 0;
      }
    });
    return { totalDecisions, decisionsCorrect, pctScore, runBestStreak };
  }, []);

  const persistEndlessTier6Session = useCallback(
    async (handsCount, logSnapshot, finalHeroStack) => {
      if (handsCount <= 0 || endlessSaving) return;
      setEndlessSaving(true);
      const { totalDecisions, decisionsCorrect, pctScore, runBestStreak } =
        computeStreakStats(logSnapshot);
      try {
        if (getAccessToken()) {
          await authedFetch('/api/training/academy/lab-run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              labId: 'felt-lab',
              mode: 'endless_tier6',
              tier: null,
              correctCount: decisionsCorrect,
              totalCount: totalDecisions,
              accuracyPct: pctScore,
              bestStreak: runBestStreak,
              metadata: {
                tier: 6,
                handsPlayed: handsCount,
                finalStack: finalHeroStack,
              },
            }),
          });
        }
        recordAcademyFunnelEvent({
          eventType: 'lab_complete',
          labId: 'felt-lab',
          phaseId: 'tier-6',
          result: `${pctScore}pct`,
        });
        setEndlessSavedCount(handsCount);
      } catch {
        // Preserve completion notification even on network failure
      } finally {
        setEndlessSaving(false);
        onComplete?.({
          handsPlayed: handsCount,
          decisionsCorrect,
          totalDecisions,
          mode: 'endless_tier6',
        });
      }
    },
    [computeStreakStats, endlessSaving, onComplete]
  );

  const resetTableForTier = useCallback(
    (nextTier, options = {}) => {
      const nextSeed = nextTier === 6 ? endlessSeedOffset + 1 : endlessSeedOffset;
      const firstHand =
        nextTier === 6
          ? generateProceduralTier6Hand(1, nextSeed)
          : CURATED_HANDS[0];
      if (nextTier === 6) {
        setEndlessSeedOffset(nextSeed);
      }
      setIsOrbitMode(false);
      setVariantMode(null);
      setImportedHand(null);
      setImportedMatchedLessons([]);
      setActiveLessonSpot(null);
      setOrbitAutoRebuyCount(0);
      setOrbitAutoRebuyNote(null);
      setOrbitHandResults([]);
      setTier(nextTier);
      setStackUnit('dollars');
      setTrainingWheelsHelperOn(nextTier <= 4);
      setHandIdx(0);
      setStreet('preflop');
      setFoldedOnStreet(null);
      setPot(firstHand.streets.preflop.pot);
      setHeroStack(STARTING_STACK);
      setVillainStack(STARTING_STACK);
      setHandStartStacks({ hero: STARTING_STACK, villain: STARTING_STACK, preBlindHero: STARTING_STACK });
      setScoredEndStacks(null);
      setIsPracticeReplay(false);
      setReplayDecisionLog([]);
      setInspectedArchetype(null);
      setBetIntent('value');
      setCustomBetAmount(null);
      setHeroStreetBet(0);
      setStreetSnapshots([]);
      setReplayScrubberOpen(false);
      setReplayScrubberIdx(0);
      setLastFeedback(null);
      setHandOutcome(null);
      setDecisionLog([]);
      setMatchFinished(false);
      setCompletionFired(false);
      setCopiedHandLog(false);
      setSavedToNotes(false);
      setChampionBadgeAwarded(null);
      setEndlessHandsCompleted(0);
      setEndlessSavedCount(0);
      if (!options.silent) {
        playCue('deal');
        speakDealerCall(`New hand dealt. Action is on Hero in ${firstHand.heroPos}.`);
      }
    },
    [endlessSeedOffset, playCue, speakDealerCall]
  );

  const startOrbitMode = useCallback(
    (options = {}) => {
      const nextSeed = orbitSeedOffset + 1;
      const nextOrbitHands = buildFullOrbitHands(nextSeed);
      const firstHand = nextOrbitHands[0];
      const heroBlind = firstHand?.blindsPosted?.heroBlind || 0;
      const villainBlind =
        firstHand?.villainPos === 'BB' ? 2 : firstHand?.villainPos === 'SB' ? 1 : 0;
      const startHero = Math.max(0, STARTING_STACK - heroBlind);
      const startVillain = Math.max(0, STARTING_STACK - villainBlind);

      setOrbitSeedOffset(nextSeed);
      setIsOrbitMode(true);
      setVariantMode(null);
      setImportedHand(null);
      setImportedMatchedLessons([]);
      setActiveLessonSpot(null);
      setStackUnit('dollars');
      setOrbitAutoRebuyCount(0);
      setOrbitAutoRebuyNote(null);
      setOrbitHandResults([]);
      setTrainingWheelsHelperOn(false);
      setHandIdx(0);
      setStreet('preflop');
      setFoldedOnStreet(null);
      setPot(firstHand.streets.preflop.pot);
      setHeroStack(startHero);
      setVillainStack(startVillain);
      setHandStartStacks({
        hero: startHero,
        villain: startVillain,
        preBlindHero: STARTING_STACK,
      });
      setScoredEndStacks(null);
      setIsPracticeReplay(false);
      setReplayDecisionLog([]);
      setInspectedArchetype(null);
      setBetIntent('value');
      setCustomBetAmount(null);
      setHeroStreetBet(0);
      setStreetSnapshots([]);
      setReplayScrubberOpen(false);
      setReplayScrubberIdx(0);
      setLastFeedback(null);
      setHandOutcome(null);
      setDecisionLog([]);
      setMatchFinished(false);
      setCompletionFired(false);
      setCopiedHandLog(false);
      setSavedToNotes(false);
      setChampionBadgeAwarded(null);
      if (!options.silent) {
        playCue('deal');
        speakDealerCall(`Orbit hand 1 dealt. Hero is on the ${firstHand.heroPos}.`);
      }
    },
    [orbitSeedOffset, playCue, speakDealerCall]
  );

  const startVariantMode = useCallback(
    (nextVariantId, options = {}) => {
      const nextHands = buildHandsForVariantMode(nextVariantId);
      const firstHand = nextHands[0];
      if (!firstHand) return;
      const startHero = Number(firstHand.startingStack) || STARTING_STACK;
      const startVillain = Number(firstHand.villainStartingStack) || startHero;

      haptic('light');
      setIsOrbitMode(false);
      setImportedHand(null);
      setImportedMatchedLessons([]);
      setActiveLessonSpot(null);
      setVariantMode(nextVariantId);
      setStackUnit(nextVariantId === 'bubble' ? 'bb' : 'dollars');
      setTrainingWheelsHelperOn(true);
      setHandIdx(0);
      setStreet('preflop');
      setFoldedOnStreet(null);
      setPot(firstHand.streets.preflop.pot);
      setHeroStack(startHero);
      setVillainStack(startVillain);
      setHandStartStacks({ hero: startHero, villain: startVillain, preBlindHero: startHero });
      setScoredEndStacks(null);
      setIsPracticeReplay(false);
      setReplayDecisionLog([]);
      setInspectedArchetype(null);
      setBetIntent('value');
      setCustomBetAmount(null);
      setHeroStreetBet(0);
      setStreetSnapshots([]);
      setReplayScrubberOpen(false);
      setReplayScrubberIdx(0);
      setLastFeedback(null);
      setHandOutcome(null);
      setDecisionLog([]);
      setMatchFinished(false);
      setCompletionFired(false);
      setCopiedHandLog(false);
      setSavedToNotes(false);
      setChampionBadgeAwarded(null);
      if (!options.silent) {
        playCue('deal');
        const modeMeta = FELT_LAB_VARIANTS.find((v) => v.id === nextVariantId);
        speakDealerCall(
          `${modeMeta?.shortLabel || 'Live Table'} started. ${firstHand.title}. Action is on Hero.`
        );
      }
    },
    [haptic, playCue, speakDealerCall]
  );

  const handleLoadImportedHand = useCallback(
    (parsedHand, matchedLessons = []) => {
      if (!parsedHand) return;
      const startHero = Number(parsedHand.startingStack) || STARTING_STACK;
      setIsOrbitMode(false);
      setVariantMode(null);
      setActiveLessonSpot(null);
      setImportedHand(parsedHand);
      setImportedMatchedLessons(Array.isArray(matchedLessons) ? matchedLessons : []);
      setStackUnit(parsedHand.isMttBubble ? 'bb' : 'dollars');
      setTrainingWheelsHelperOn(true);
      setHandIdx(0);
      setStreet('preflop');
      setFoldedOnStreet(null);
      setPot(parsedHand.streets.preflop.pot);
      setHeroStack(startHero);
      setVillainStack(startHero);
      setHandStartStacks({ hero: startHero, villain: startHero, preBlindHero: startHero });
      setScoredEndStacks(null);
      setIsPracticeReplay(false);
      setReplayDecisionLog([]);
      setInspectedArchetype(null);
      setBetIntent('value');
      setCustomBetAmount(null);
      setHeroStreetBet(0);
      setStreetSnapshots([]);
      setReplayScrubberOpen(false);
      setReplayScrubberIdx(0);
      setLastFeedback(null);
      setHandOutcome(null);
      setDecisionLog([]);
      setMatchFinished(false);
      setCompletionFired(false);
      setCopiedHandLog(false);
      setSavedToNotes(false);
      setChampionBadgeAwarded(null);
      playCue('deal');
      speakDealerCall(`Imported hand loaded. Hero in ${parsedHand.heroPos}. Action is on you.`);
    },
    [playCue, speakDealerCall]
  );

  useEffect(() => {
    const rawQuerySpot = Array.isArray(router.query?.spot)
      ? router.query.spot[0]
      : router.query?.spot;
    const effectiveSpotId = initialSpotLessonId || (rawQuerySpot ? String(rawQuerySpot).trim() : null);
    if (!effectiveSpotId || loadedSpotRef.current === effectiveSpotId) return;
    const resolved = resolveLessonFeltSpot(effectiveSpotId);
    if (!resolved || !resolved.hand) return;

    loadedSpotRef.current = effectiveSpotId;
    const spotHand = resolved.hand;
    const startHero = Number(spotHand.startingStack) || STARTING_STACK;
    const startVillain = Number(spotHand.villainStartingStack) || startHero;

    setIsOrbitMode(false);
    setImportedHand(null);
    setImportedMatchedLessons([]);
    setVariantMode(resolved.variantMode || null);
    setTier(resolved.tier || 1);
    setActiveLessonSpot(resolved);
    setStackUnit(spotHand.isMttBubble ? 'bb' : 'dollars');
    setTrainingWheelsHelperOn(true);
    setHandIdx(0);
    setStreet('preflop');
    setFoldedOnStreet(null);
    setPot(spotHand.streets.preflop.pot);
    setHeroStack(startHero);
    setVillainStack(startVillain);
    setHandStartStacks({ hero: startHero, villain: startVillain, preBlindHero: startHero });
    setScoredEndStacks(null);
    setIsPracticeReplay(false);
    setReplayDecisionLog([]);
    setInspectedArchetype(null);
    setBetIntent('value');
    setCustomBetAmount(null);
    setHeroStreetBet(0);
    setStreetSnapshots([]);
    setReplayScrubberOpen(false);
    setReplayScrubberIdx(0);
    setLastFeedback(null);
    setHandOutcome(null);
    setDecisionLog([]);
    setMatchFinished(false);
    setCompletionFired(false);
  }, [initialSpotLessonId, router.query?.spot]);

  useEffect(() => {
    const next = Math.min(6, Math.max(1, Number(initialTier) || 1));
    if (next !== prevInitialTierRef.current && !activeLessonSpot && !importedHand) {
      prevInitialTierRef.current = next;
      resetTableForTier(next, { silent: true });
    }
  }, [initialTier, activeLessonSpot, importedHand, resetTableForTier]);

  const loadHandAt = (nextIdx, nextStacksOverride = null) => {
    const nextHand = variantMode && variantHands.length > 0
      ? variantHands[nextIdx % variantHands.length]
      : isOrbitMode
      ? orbitHands[nextIdx % orbitHands.length]
      : isEndlessTier
      ? generateProceduralTier6Hand(nextIdx + 1, endlessSeedOffset)
      : CURATED_HANDS[nextIdx % CURATED_HANDS.length];

    const nextBaseHero = Number(nextHand?.startingStack) || STARTING_STACK;
    const nextBaseVillain = Number(nextHand?.villainStartingStack) || nextBaseHero;
    const nextBb = Number(nextHand?.bigBlind) || BIG_BLIND;

    let startHero;
    let startVillain;
    let preBlindHero;

    if (isOrbitMode) {
      const carryHero = nextStacksOverride ? nextStacksOverride.hero : heroStack;
      if (carryHero < 10) {
        preBlindHero = STARTING_STACK;
        setOrbitAutoRebuyCount((prev) => prev + 1);
        setOrbitAutoRebuyNote('Auto-Topped Up To $200');
      } else {
        preBlindHero = carryHero;
        setOrbitAutoRebuyNote(null);
      }
      const heroBlind = nextHand?.blindsPosted?.heroBlind || 0;
      startHero = Math.max(0, preBlindHero - heroBlind);

      const carryVillain = nextStacksOverride ? nextStacksOverride.villain : villainStack;
      const preBlindVillain = carryVillain < 10 ? STARTING_STACK : carryVillain;
      const villainBlind =
        nextHand?.villainPos === 'BB' ? 2 : nextHand?.villainPos === 'SB' ? 1 : 0;
      startVillain = Math.max(0, preBlindVillain - villainBlind);

      setHeroStack(startHero);
      setVillainStack(startVillain);
    } else if (variantMode) {
      startHero = nextBaseHero;
      startVillain = nextBaseVillain;
      preBlindHero = startHero;
      setHeroStack(startHero);
      setVillainStack(startVillain);
    } else {
      startHero = nextStacksOverride
        ? nextStacksOverride.hero < nextBb * 10
          ? nextBaseHero
          : nextStacksOverride.hero
        : heroStack;
      startVillain = nextStacksOverride
        ? nextStacksOverride.villain < nextBb * 10
          ? nextBaseVillain
          : nextStacksOverride.villain
        : villainStack;
      preBlindHero = startHero;
      if (nextStacksOverride) {
        setHeroStack(startHero);
        setVillainStack(startVillain);
      }
    }

    setHandStartStacks({ hero: startHero, villain: startVillain, preBlindHero });
    setScoredEndStacks(null);
    setIsPracticeReplay(false);
    setReplayDecisionLog([]);
    setHandIdx(nextIdx);
    setStreet('preflop');
    setFoldedOnStreet(null);
    setPot(nextHand.streets.preflop.pot);
    setBetIntent('value');
    setCustomBetAmount(null);
    setHeroStreetBet(0);
    setStreetSnapshots([]);
    setReplayScrubberOpen(false);
    setReplayScrubberIdx(0);
    setLastFeedback(null);
    setHandOutcome(null);
    setCopiedHandLog(false);
    setSavedToNotes(false);
    playCue('deal');
    speakDealerCall(
      `Hand ${nextIdx + 1} dealt. Hero in ${nextHand.heroPos}. ${
        nextHand.streets.preflop.facingBet > 0 ? 'Facing a bet.' : 'Action is on you.'
      }`
    );
  };

  const handleReplayCurrentHand = () => {
    haptic('light');
    setIsPracticeReplay(true);
    setStreet('preflop');
    setFoldedOnStreet(null);
    setPot(hand.streets.preflop.pot);
    setHeroStack(handStartStacks.hero);
    setVillainStack(handStartStacks.villain);
    setBetIntent('value');
    setCustomBetAmount(null);
    setHeroStreetBet(0);
    setStreetSnapshots([]);
    setReplayScrubberOpen(false);
    setReplayScrubberIdx(0);
    setLastFeedback(null);
    setHandOutcome(null);
    setReplayDecisionLog([]);
    setCopiedHandLog(false);
    setSavedToNotes(false);
    playCue('deal');
    speakDealerCall('Replaying current hand from preflop.');
  };

  const finishHandToShowdown = (
    finalPot,
    reason,
    winnerOverride = null,
    prePotHeroStack = heroStack,
    prePotVillainStack = villainStack,
    handWasCorrect = true,
    foldStreet = null,
    updatedSnapshots = streetSnapshots,
    updatedDecisionLog = decisionLog
  ) => {
    setFoldedOnStreet(foldStreet);
    setStreet('showdown');
    setCustomBetAmount(null);
    setHeroStreetBet(0);
    const dealtBoard =
      foldStreet === 'preflop'
        ? []
        : foldStreet === 'flop'
        ? hand.board.slice(0, 3)
        : foldStreet === 'turn'
        ? hand.board.slice(0, 4)
        : hand.board;
    const hFinal = hand?.isPlo
      ? evaluateBestPloHand(hand.hero, dealtBoard)
      : evaluateBestHand(hand.hero, dealtBoard);
    const vFinal = hand?.isPlo
      ? evaluateBestPloHand(hand.villain, dealtBoard)
      : evaluateBestHand(hand.villain, dealtBoard);
    let winner = winnerOverride;
    if (!winner) {
      const cmp = compareScoreVectors(hFinal.score, vFinal.score);
      winner = cmp > 0 ? 'hero' : cmp < 0 ? 'villain' : 'split';
    }

    let endHero = prePotHeroStack;
    let endVillain = prePotVillainStack;
    if (winner === 'hero') {
      endHero += finalPot;
    } else if (winner === 'villain') {
      endVillain += finalPot;
    } else {
      endHero += Math.floor(finalPot / 2);
      endVillain += Math.ceil(finalPot / 2);
    }

    setHeroStack(endHero);
    setVillainStack(endVillain);

    const showdownSnapshot = {
      street: 'showdown',
      label: 'Showdown',
      board: dealtBoard,
      pot: finalPot,
      heroStack: endHero,
      villainStack: endVillain,
      action:
        winner === 'hero'
          ? 'Hero Wins Pot'
          : winner === 'split'
          ? 'Split Pot'
          : `${villain.name} Wins`,
      actionAmount: finalPot,
      isCorrect: handWasCorrect,
      coachNote: hand.processOverResultsNote || reason,
    };
    const finalSnapshots = [...updatedSnapshots, showdownSnapshot];
    setStreetSnapshots(finalSnapshots);
    setReplayScrubberIdx(finalSnapshots.length - 1);

    if (!isPracticeReplay) {
      setScoredEndStacks({ hero: endHero, villain: endVillain });
      if (!getAccessToken()) {
        recordGuestFeltLabHand({ correct: Boolean(handWasCorrect) });
      }
      if (isOrbitMode) {
        const currentOrbitIdx = hand.orbitIndex || handIdx + 1;
        const handDecisions = updatedDecisionLog.filter((d) => d.handNumber === handIdx + 1);
        const handCorrect = handDecisions.filter((d) => d.isCorrect).length;
        const handTotal = handDecisions.length;
        const preBlindStart =
          handStartStacks.preBlindHero !== undefined
            ? handStartStacks.preBlindHero
            : handStartStacks.hero;
        const seatResult = {
          orbitIndex: currentOrbitIdx,
          heroPos: hand.heroPos,
          startStack: preBlindStart,
          endStack: endHero,
          netDelta: endHero - preBlindStart,
          decisionsCorrect: handCorrect,
          decisionsTotal: handTotal,
          accuracyPct: handTotal > 0 ? Math.round((handCorrect / handTotal) * 100) : 100,
          winner,
        };
        setOrbitHandResults((prev) => {
          const filtered = prev.filter((item) => item.orbitIndex !== currentOrbitIdx);
          return [...filtered, seatResult].sort((a, b) => a.orbitIndex - b.orbitIndex);
        });
      } else if (isEndlessTier) {
        const nextCompleted = endlessHandsCompleted + 1;
        setEndlessHandsCompleted(nextCompleted);
        if (nextCompleted % 5 === 0) {
          persistEndlessTier6Session(nextCompleted, updatedDecisionLog, endHero);
        }
      }
    }

    speakDealerCall(
      winner === 'hero'
        ? `Hero wins the pot with ${hFinal.label}.`
        : winner === 'split'
        ? 'Split pot.'
        : `${villain.name} takes the pot.`
    );

    setHandOutcome({
      winner,
      reason,
      finalPot,
      heroLabel: hFinal.label,
      villainLabel: vFinal.label,
      processNote: hand.processOverResultsNote,
      isReplay: isPracticeReplay,
    });
  };

  const handleHeroAction = (actionType) => {
    if (!streetCfg || street === 'showdown') return;

    haptic('light');
    const isGoodAction = streetCfg.goodActions.includes(actionType);
    const intentMismatch =
      !isOrbitMode &&
      !variantMode &&
      !importedHand &&
      tier === 4 &&
      (actionType === 'bet' || actionType === 'raise') &&
      streetCfg.goodIntent &&
      betIntent !== streetCfg.goodIntent;

    const isCorrect = isGoodAction && !intentMismatch;
    const prevHandDecisions = decisionLog.filter((d) => d.handNumber === handIdx + 1);
    const handWasCorrect = isCorrect && prevHandDecisions.every((d) => d.isCorrect);

    playCue('chipClick');
    if (tier < 5 || tier === 6 || isOrbitMode || variantMode || importedHand || activeLessonSpot || isPracticeReplay) {
      playCue(isCorrect ? 'correct' : 'incorrect', 85);
    }

    let feedbackText = isGoodAction ? streetCfg.feedbackGood : streetCfg.feedbackBad;
    if (intentMismatch) {
      feedbackText = `Right action, check your intent! Here you are betting for ${
        streetCfg.goodIntent === 'value'
          ? 'VALUE (getting called by worse)'
          : 'a BLUFF / SEMI-BLUFF (folding out better)'
      }.`;
    }

    const actionAmt =
      actionType === 'call'
        ? streetCfg.facingBet || 0
        : actionType === 'bet' || actionType === 'raise'
        ? activeAggroSize
        : 0;

    const logEntry = {
      handNumber: handIdx + 1,
      handTitle: hand.title,
      street,
      action: actionType,
      amount: actionAmt,
      isCorrect,
      feedback: feedbackText,
      hadBadBeat: Boolean(hand.processOverResultsNote),
    };

    const nextDecisionLog = isPracticeReplay ? decisionLog : [...decisionLog, logEntry];
    if (isPracticeReplay) {
      setReplayDecisionLog((prev) => [...prev, logEntry]);
      setLastFeedback({ isCorrect, text: feedbackText });
    } else {
      setDecisionLog(nextDecisionLog);
      if (!isTier5Graduation) {
        setLastFeedback({ isCorrect, text: feedbackText });
      }
    }

    const currentStreetBoard =
      street === 'preflop'
        ? []
        : street === 'flop'
        ? hand.board.slice(0, 3)
        : street === 'turn'
        ? hand.board.slice(0, 4)
        : hand.board;

    let nextPot = pot;
    let nextHeroStack = heroStack;
    let nextVillainStack = villainStack;

    if (actionType === 'call') {
      const amt = Math.min(nextHeroStack, streetCfg.facingBet || 0);
      nextHeroStack = Math.max(0, nextHeroStack - amt);
      nextPot += amt;
    } else if (actionType === 'bet' || actionType === 'raise') {
      const amt = Math.min(nextHeroStack, activeAggroSize);
      nextHeroStack = Math.max(0, nextHeroStack - amt);
      nextPot += amt;
      setHeroStreetBet(amt);
    }

    const streetSnapshot = {
      street,
      label: STREET_LABELS[street] || street,
      board: currentStreetBoard,
      pot: nextPot,
      heroStack: nextHeroStack,
      villainStack: nextVillainStack,
      action: actionType.toUpperCase(),
      actionAmount: actionAmt,
      isCorrect,
      coachNote: feedbackText,
    };
    const nextSnapshots = [...streetSnapshots, streetSnapshot];
    setStreetSnapshots(nextSnapshots);

    if (actionType === 'fold') {
      finishHandToShowdown(
        nextPot,
        `You folded on the ${street}.`,
        'villain',
        nextHeroStack,
        nextVillainStack,
        handWasCorrect,
        street,
        nextSnapshots,
        nextDecisionLog
      );
      return;
    }

    if (actionType === 'bet' || actionType === 'raise') {
      if (streetCfg.villainResponseOnAggro === 'fold') {
        setPot(nextPot);
        finishHandToShowdown(
          nextPot,
          `${villain.name} folded to your ${street} aggression!`,
          'hero',
          nextHeroStack,
          nextVillainStack,
          handWasCorrect,
          street,
          nextSnapshots,
          nextDecisionLog
        );
        return;
      }

      const villainCall = Math.min(
        nextVillainStack,
        Math.max(0, actionAmt - (streetCfg.facingBet || 0))
      );
      nextVillainStack = Math.max(0, nextVillainStack - villainCall);
      nextPot += villainCall;
    }

    // Advance street
    const curPos = STREET_ORDER.indexOf(street);
    if (curPos < STREET_ORDER.length - 1) {
      const nextStreet = STREET_ORDER[curPos + 1];
      const nextStreetCfg = hand.streets[nextStreet];
      const vBet = Math.min(nextVillainStack, nextStreetCfg?.facingBet || 0);
      if (vBet > 0) {
        nextVillainStack = Math.max(0, nextVillainStack - vBet);
        nextPot += vBet;
      }
      setHeroStack(nextHeroStack);
      setVillainStack(nextVillainStack);
      setPot(nextPot);
      setCustomBetAmount(null);
      setHeroStreetBet(0);
      setStreet(nextStreet);
      playCue('deal', 170);

      const newCards =
        nextStreet === 'flop'
          ? hand.board.slice(0, 3)
          : nextStreet === 'turn'
          ? [hand.board[3]]
          : [hand.board[4]];
      const heroSpoken =
        actionType === 'check'
          ? 'Hero checks.'
          : actionType === 'call'
          ? `Hero calls ${formatAmount(actionAmt)}.`
          : `Hero ${actionType === 'raise' ? 'raises to' : 'bets'} ${formatAmount(actionAmt)}.`;
      const villainSpoken =
        vBet > 0 ? `${villain.name} bets ${formatAmount(vBet)}.` : `${villain.name} checks.`;
      speakDealerCall(
        `${heroSpoken} ${STREET_LABELS[nextStreet]} dealt: ${describeCardsForDealerVoice(
          newCards
        )}. ${villainSpoken}`
      );
    } else {
      setPot(nextPot);
      finishHandToShowdown(
        nextPot,
        hand?.isPlo
          ? 'Showdown reached - best 2-hole plus 3-board PLO hand wins the pot!'
          : 'Showdown reached - best 5-card hand wins the pot!',
        null,
        nextHeroStack,
        nextVillainStack,
        handWasCorrect,
        null,
        nextSnapshots,
        nextDecisionLog
      );
    }
  };

  const handleContinueAfterHand = () => {
    haptic('light');
    const authoritativeStacks = scoredEndStacks || { hero: heroStack, villain: villainStack };
    if (importedHand) {
      handleReplayCurrentHand();
      return;
    }
    if (activeLessonSpot) {
      const nextVariant = activeLessonSpot.variantMode;
      const nextTier = activeLessonSpot.tier || 1;
      setActiveLessonSpot(null);
      if (nextVariant) {
        startVariantMode(nextVariant);
      } else {
        resetTableForTier(nextTier);
      }
      return;
    }
    if (isEndlessTier) {
      loadHandAt(handIdx + 1, authoritativeStacks);
      return;
    }
    if (handIdx + 1 >= matchLength) {
      setHeroStack(authoritativeStacks.hero);
      setVillainStack(authoritativeStacks.villain);
      setIsPracticeReplay(false);
      setMatchFinished(true);
      if (!completionFired) {
        setCompletionFired(true);
        const { totalDecisions, decisionsCorrect, pctScore, runBestStreak } =
          computeStreakStats(decisionLog);
        playCue(pctScore >= 80 ? 'mastery' : 'levelUp', 60);

        const persistFeltLabRun = async () => {
          try {
            if (variantMode && activeVariantMeta) {
              if (getAccessToken()) {
                await authedFetch('/api/training/academy/lab-run', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    labId: activeVariantMeta.labId,
                    mode: variantMode,
                    tier: null,
                    correctCount: decisionsCorrect,
                    totalCount: totalDecisions,
                    accuracyPct: pctScore,
                    bestStreak: runBestStreak,
                    metadata: {
                      variantMode,
                      handsPlayed: matchLength,
                      finalStack: authoritativeStacks.hero,
                    },
                  }),
                });
              }
              recordAcademyFunnelEvent({
                eventType: 'lab_complete',
                labId: activeVariantMeta.labId,
                phaseId: variantMode,
                result: `${pctScore}pct`,
              });
            } else if (isOrbitMode) {
              const orbitNetDollars = orbitHandResults.reduce(
                (sum, r) => sum + (Number(r.netDelta) || 0),
                0
              );
              const orbitNetBb = Number((orbitNetDollars / BIG_BLIND).toFixed(1));
              if (getAccessToken()) {
                await authedFetch('/api/training/academy/lab-run', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    labId: 'felt-lab-orbit',
                    mode: 'full_orbit',
                    tier: null,
                    correctCount: decisionsCorrect,
                    totalCount: totalDecisions,
                    accuracyPct: pctScore,
                    bestStreak: runBestStreak,
                    metadata: {
                      handsPlayed: 6,
                      finalStack: authoritativeStacks.hero,
                      netDollars: orbitNetDollars,
                      netBb: orbitNetBb,
                      autoRebuyCount: orbitAutoRebuyCount,
                      seatsCompleted: orbitHandResults.map((r) => r.heroPos),
                    },
                  }),
                });
              }
              recordAcademyFunnelEvent({
                eventType: 'lab_complete',
                labId: 'felt-lab-orbit',
                phaseId: 'full-orbit',
                result: `${pctScore}pct`,
              });
            } else {
              if (getAccessToken()) {
                const res = await authedFetch('/api/training/academy/lab-run', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    labId: 'felt-lab',
                    mode: `tier_${tier}`,
                    tier,
                    correctCount: decisionsCorrect,
                    totalCount: totalDecisions,
                    accuracyPct: pctScore,
                    bestStreak: runBestStreak,
                    metadata: { handsPlayed: matchLength, finalStack: authoritativeStacks.hero },
                  }),
                });
                const data = res && res.ok ? await res.json() : null;
                if (data?.badgeAwarded) {
                  setChampionBadgeAwarded(data.badgeAwarded);
                }
              }
              recordAcademyFunnelEvent({
                eventType: 'lab_complete',
                labId: 'felt-lab',
                phaseId: `tier-${tier}`,
                result: `${pctScore}pct`,
              });
            }
          } catch {
            // Preserve completion notification even on network failure
          } finally {
            onComplete?.(
              variantMode && activeVariantMeta
                ? {
                    labId: activeVariantMeta.labId,
                    mode: variantMode,
                    handsPlayed: matchLength,
                    decisionsCorrect,
                    totalDecisions,
                  }
                : isOrbitMode
                ? {
                    labId: 'felt-lab-orbit',
                    mode: 'full_orbit',
                    handsPlayed: 6,
                    decisionsCorrect,
                    totalDecisions,
                  }
                : {
                    handsPlayed: matchLength,
                    decisionsCorrect,
                    totalDecisions,
                  }
            );
          }
        };
        persistFeltLabRun();
      }
    } else {
      loadHandAt(handIdx + 1, authoritativeStacks);
    }
  };

  const formatCardListText = (cards) =>
    (cards || []).map((c) => (typeof c === 'string' ? c : `${c.rank}${c.suit}`)).join(' ');

  const buildHandSummaryText = () => {
    if (!handOutcome) return '';
    return [
      `[Smarter.Poker 15-Sec Hand Log] Felt Lab Tier ${tier} - $1/$2 6-Max`,
      `Seat: Hero (${hand.heroPos || 'BTN'}) vs ${villain.name} (${villain.style})`,
      `Hero Hand: ${formatCardListText(hand.hero)} | Board: ${formatCardListText(visibleBoard) || 'Preflop Fold'}`,
      `Final Pot: $${handOutcome.finalPot} | Result: ${handOutcome.heroLabel}`,
      `Coach Note: ${handOutcome.processNote || handOutcome.reason}`,
    ].join('\n');
  };

  const handleAnalyzeInPersonalAssistant = () => {
    if (!handOutcome) return;
    const summaryText = buildHandSummaryText();
    const payload = {
      source: 'academy_felt_lab',
      tier,
      handTitle: hand.title,
      heroPosition: hand.heroPos || 'BTN',
      villainName: villain.name,
      villainStyle: villain.style,
      heroCards: formatCardListText(hand.hero),
      boardCards: formatCardListText(visibleBoard) || 'Preflop Fold',
      finalPot: handOutcome.finalPot,
      heroLabel: handOutcome.heroLabel,
      coachNote: handOutcome.processNote || handOutcome.reason,
      summaryText,
      createdAt: new Date().toISOString(),
    };
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(PA_PREFILL_STORAGE_KEY, JSON.stringify(payload));
      }
    } catch {
      // Ignore private-browsing storage restrictions
    }
    router.push('/hub/personal-assistant/review');
  };

  const handleSaveToSessionNotes = () => {
    if (!handOutcome) return;
    const heroCardsText = formatCardListText(hand.hero);
    const boardCardsText = formatCardListText(visibleBoard) || 'Preflop Fold';
    const handDecisions = decisionLog.filter((d) => d.handNumber === handIdx + 1);
    const handCorrect = handDecisions.filter((d) => d.isCorrect).length;
    const handPct =
      handDecisions.length > 0
        ? Math.round((handCorrect / handDecisions.length) * 100)
        : scorecardStats.pctScore;

    const wentWell =
      handOutcome.winner === 'hero'
        ? `Felt Lab Tier ${tier} (${hand.title}): Won $${handOutcome.finalPot} pot with ${handOutcome.heroLabel} (${heroCardsText}) vs ${villain.name}.`
        : `Felt Lab Tier ${tier} (${hand.title}): Practiced decision discipline (${heroCardsText}) vs ${villain.name} (${villain.style}).`;
    const toImprove = handOutcome.processNote || handOutcome.reason;
    const freeText = [
      `[Smarter.Poker 15-Sec Hand Log] Felt Lab Tier ${tier} - $1/$2 6-Max`,
      `Seat: Hero (${hand.heroPos || 'BTN'}) vs ${villain.name} (${villain.style})`,
      `Hero Hand: ${heroCardsText} | Board: ${boardCardsText}`,
      `Final Pot: $${handOutcome.finalPot} | Best 5: ${handOutcome.heroLabel}`,
      `Coach Note: ${toImprove}`,
    ].join('\n');

    const newNote = {
      id: `note-${Date.now()}`,
      wentWell,
      toImprove,
      mood: 'focused',
      freeText,
      tags: ['Academy', 'Felt Lab'],
      pinned: false,
      accuracy: handPct,
      createdAt: Date.now(),
    };

    let updated = [newNote];
    try {
      const raw = typeof window !== 'undefined' ? localStorage.getItem('session-notes') : null;
      const existing = raw ? JSON.parse(raw) : [];
      if (Array.isArray(existing)) {
        updated = [newNote, ...existing];
      }
      if (typeof window !== 'undefined') {
        localStorage.setItem('session-notes', JSON.stringify(updated));
      }
    } catch (_) {
      // Ignore storage errors
    }

    if (getAccessToken()) {
      authedFetch('/api/training/tool-records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tool_id: 'session-notes',
          record_key: 'notes_snapshot',
          record_type: 'notes_snapshot',
          title: `Session Notes (${updated.length})`,
          summary: 'Academy Felt Lab Hand Log',
          payload: { notes: updated },
        }),
      }).catch(() => {});
    }

    setSavedToNotes(true);
  };

  const scorecardStats = useMemo(() => {
    const total = decisionLog.length;
    const correct = decisionLog.filter((d) => d.isCorrect).length;
    const pctScore = total > 0 ? Math.round((correct / total) * 100) : 0;
    const badBeatHandsCorrect = decisionLog.filter((d) => d.hadBadBeat && d.isCorrect).length;
    const streetBreakdown = STREET_ORDER.map((st) => {
      const entries = decisionLog.filter((d) => (d.street || 'preflop') === st);
      const stCorrect = entries.filter((d) => d.isCorrect).length;
      const stTotal = entries.length;
      const stPct = stTotal > 0 ? Math.round((stCorrect / stTotal) * 100) : null;
      const label = st.charAt(0).toUpperCase() + st.slice(1);
      return { id: st, label, correct: stCorrect, total: stTotal, pct: stPct };
    });
    return { total, correct, pctScore, badBeatHandsCorrect, streetBreakdown };
  }, [decisionLog]);

  const orbitScorecard = useMemo(() => {
    const netDollars = orbitHandResults.reduce((sum, r) => sum + (Number(r.netDelta) || 0), 0);
    const netBb = Number((netDollars / BIG_BLIND).toFixed(1));
    const rankedByBest = [...orbitHandResults].sort((a, b) => {
      if (b.accuracyPct !== a.accuracyPct) return b.accuracyPct - a.accuracyPct;
      return b.netDelta - a.netDelta;
    });
    const bestSeat = rankedByBest[0] || null;
    const worstSeat = rankedByBest.length > 0 ? rankedByBest[rankedByBest.length - 1] : null;
    return {
      netDollars,
      netBb,
      bestSeat,
      worstSeat,
      seatRows: orbitHandResults,
    };
  }, [orbitHandResults]);

  const currentHandDecisions = useMemo(
    () =>
      isPracticeReplay
        ? replayDecisionLog
        : decisionLog.filter((d) => d.handNumber === handIdx + 1),
    [isPracticeReplay, replayDecisionLog, decisionLog, handIdx]
  );

  const currentHandMistakes = useMemo(
    () => currentHandDecisions.filter((d) => !d.isCorrect),
    [currentHandDecisions]
  );

  const keyHandlerRef = useRef(null);
  keyHandlerRef.current = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || importModalOpen) return;
    if (e.key === 'Escape' && (inspectedArchetype || themePickerOpen)) {
      e.preventDefault();
      if (inspectedArchetype) setInspectedArchetype(null);
      if (themePickerOpen) setThemePickerOpen(false);
      return;
    }
    if (
      e.target &&
      (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable)
    ) {
      return;
    }
    if (matchFinished) return;

    const lower = e.key.toLowerCase();
    if (street !== 'showdown' && streetCfg) {
      if (lower === 'f' || e.key === '1') {
        e.preventDefault();
        handleHeroAction('fold');
      } else if (lower === 'c' || e.key === '2') {
        e.preventDefault();
        handleHeroAction(streetCfg.facingBet > 0 ? 'call' : 'check');
      } else if (lower === 'r' || e.key === '3') {
        e.preventDefault();
        handleHeroAction(streetCfg.facingBet > 0 ? 'raise' : 'bet');
      }
    } else if (street === 'showdown' && handOutcome) {
      if (e.key === 'Enter' || lower === 'n') {
        e.preventDefault();
        setCopiedHandLog(false);
        setSavedToNotes(false);
        handleContinueAfterHand();
      }
    }
  };

  useEffect(() => {
    const onKeyDown = (e) => keyHandlerRef.current?.(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const showPhase1Wheels =
    !isOrbitMode && !variantMode && !importedHand && !activeLessonSpot && tier === 1;
  const showPhase2Wheels =
    !isOrbitMode && !variantMode && !importedHand && !activeLessonSpot && tier === 2;
  const showPhase3Wheels =
    !isOrbitMode && !variantMode && !importedHand && !activeLessonSpot && tier === 3;
  const showPhase4Wheels =
    !isOrbitMode && !variantMode && !importedHand && !activeLessonSpot && tier === 4;
  const isWheelsOff = isTier5Graduation;

  const isNineMaxTable = Array.isArray(hand?.seatOrder) && hand.seatOrder.length === 9;

  const seatRing = useMemo(() => {
    const seats =
      Array.isArray(hand?.seatOrder) && hand.seatOrder.length >= 6
        ? hand.seatOrder
        : SIX_MAX_SEAT_ORDER;
    const multiwayVillainByPos = new Map(
      Array.isArray(hand?.activeVillains)
        ? hand.activeVillains.map((v) => [v.pos, v])
        : []
    );
    const remainingAiIds = AI_PLAYER_ORDER.filter((id) => id !== villain.id);
    const otherSeats = seats.filter((s) => s !== hand.heroPos && s !== hand.villainPos);
    const nonBtnOther = otherSeats.filter((s) => s !== activeButtonPos);
    const openSeat =
      seats.length === 6 && multiwayVillainByPos.size === 0
        ? nonBtnOther.includes('SB')
          ? 'SB'
          : nonBtnOther[nonBtnOther.length - 1] || otherSeats[otherSeats.length - 1] || null
        : null;
    let nextAiCursor = 0;

    return seats.map((seat) => {
      const multiEntry = multiwayVillainByPos.get(seat) || null;
      const isStraddleSeat = Boolean(hand?.straddleSeat && hand.straddleSeat === seat);
      if (seat === hand.heroPos) {
        return {
          seat,
          label: 'YOU',
          initials: 'YOU',
          isHero: true,
          isVillain: false,
          isMultiwayActive: false,
          multiRole: isStraddleSeat ? `Hero $${hand.straddleAmount} Straddle` : null,
          isStraddleSeat,
          isOpen: false,
          aiId: null,
          accent: '#00D4FF',
          stack: heroStack,
        };
      }
      if (seat === hand.villainPos) {
        return {
          seat,
          label: villain.name,
          initials: villain.initials || 'AI',
          isHero: false,
          isVillain: true,
          isMultiwayActive: true,
          multiRole: multiEntry?.role || (isStraddleSeat ? `UTG $${hand.straddleAmount} Straddle` : null),
          isStraddleSeat,
          isOpen: false,
          aiId: villain.id,
          accent: villain.accent,
          stack: villainStack,
        };
      }
      if (multiEntry) {
        const ai = AI_PERSONAS[multiEntry.id] || AI_PERSONAS.pete;
        return {
          seat,
          label: ai.name,
          initials: ai.initials || 'AI',
          isHero: false,
          isVillain: false,
          isMultiwayActive: true,
          multiRole: multiEntry.role || 'Active Caller',
          isStraddleSeat,
          isOpen: false,
          aiId: ai.id,
          accent: ai.accent,
          stack: activeStartingStack,
        };
      }
      if (seat === openSeat) {
        return {
          seat,
          label: 'Open Seat',
          initials: '--',
          isOpen: true,
          isHero: false,
          isVillain: false,
          isMultiwayActive: false,
          multiRole: null,
          isStraddleSeat: false,
          aiId: null,
          accent: '#64748B',
          stack: 0,
        };
      }
      const aiId = remainingAiIds[nextAiCursor % remainingAiIds.length];
      nextAiCursor += 1;
      const ai = AI_PERSONAS[aiId];
      return {
        seat,
        label: seats.length === 9 ? `${ai.name.split(' ')[1] || ai.name}` : ai.name,
        initials: ai.initials || 'AI',
        isHero: false,
        isVillain: false,
        isMultiwayActive: false,
        multiRole: isStraddleSeat ? `UTG $${hand.straddleAmount} Straddle` : null,
        isStraddleSeat,
        isOpen: false,
        aiId,
        accent: ai.accent,
        stack: activeStartingStack,
      };
    });
  }, [
    hand?.seatOrder,
    hand?.activeVillains,
    hand?.straddleSeat,
    hand?.straddleAmount,
    hand.heroPos,
    hand.villainPos,
    activeButtonPos,
    villain,
    heroStack,
    villainStack,
    activeStartingStack,
  ]);

  // Arrange non-hero seats clockwise around the arena oval for 1:1 6-max or 9-max visual layout
  const opponentSeatsOrdered = useMemo(() => {
    const heroSeatIndex = seatRing.findIndex((s) => s.isHero);
    const ordered = [];
    for (let offset = 1; offset < seatRing.length; offset += 1) {
      ordered.push(seatRing[(heroSeatIndex + offset) % seatRing.length]);
    }
    return ordered;
  }, [seatRing]);

  const activeTierMeta = importedHand
    ? {
        tier: 'imported',
        name: 'Custom Hand Replay',
        title: importedHand.title,
        summary:
          'Replay your pasted hand street-by-street on the 1:1 Club Arena felt with Live Pot Odds, SPR, Position, and Auto-Matched Academy Lessons.',
      }
    : activeLessonSpot
    ? {
        tier: 'lesson-spot',
        name: 'Lesson Spot Drill',
        title: activeLessonSpot.lessonTitle,
        summary: activeLessonSpot.spotlightNote,
      }
    : activeVariantMeta
    ? {
        tier: activeVariantMeta.id,
        name: activeVariantMeta.shortLabel,
        title: activeVariantMeta.title,
        summary: activeVariantMeta.summary,
      }
    : isOrbitMode
    ? {
        tier: 'orbit',
        name: 'Orbit Mode',
        title: '6-Max Rotating Orbit (BTN -> SB)',
        summary:
          'Play 6 consecutive hands rotating clockwise through BTN, CO, HJ, UTG, BB, and SB with carryover stack and auto-posted $1/$2 blinds.',
      }
    : FELT_LAB_TIERS[tier - 1] || FELT_LAB_TIERS[0];

  const getArenaButtonStyle = (paintKey) => {
    const paint = arenaControls?.paints?.[paintKey];
    const overlay = arenaControls?.overlay;
    const fallbackBg =
      paintKey === 'fold'
        ? 'linear-gradient(180deg, #dc2626 0%, #991b1b 100%)'
        : paintKey === 'call'
        ? 'linear-gradient(180deg, #0284c7 0%, #0369a1 100%)'
        : 'linear-gradient(180deg, #22c55e 0%, #15803d 100%)';
    return {
      background: overlay && paint ? `${overlay}, ${paint}` : paint || fallbackBg,
      border: arenaControls?.border || '1px solid rgba(255, 255, 255, 0.22)',
      boxShadow: arenaControls?.inset || 'inset 0 1px rgba(255, 255, 255, 0.3)',
      letterSpacing: arenaControls?.letterSpacing || '0.04em',
      borderRadius: arenaControls?.radius || '8px',
      color: '#F8FAFC',
    };
  };

  return (
    <div className="sp-fl-root">
      <style
        dangerouslySetInnerHTML={{
          __html: `
        .sp-fl-root {
          width: 100%;
          max-width: 1020px;
          margin: 0 auto;
          color: var(--sp-text-primary, #f1f5f9);
          font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          box-sizing: border-box;
        }
        .sp-fl-root * {
          box-sizing: border-box;
        }
        .sp-fl-root button:focus-visible {
          outline: 2px solid #00D4FF;
          outline-offset: 2px;
        }
        .sp-fl-shell {
          background: rgba(11, 18, 32, 0.94);
          border: 1px solid rgba(56, 189, 248, 0.24);
          border-radius: 8px;
          padding: 16px;
        }
        .sp-fl-tier-bar {
          display: grid;
          grid-template-columns: repeat(7, minmax(0, 1fr));
          gap: 6px;
          margin-bottom: 10px;
        }
        .sp-fl-variant-bar {
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 6px;
          margin-bottom: 14px;
        }
        @media (max-width: 900px) {
          .sp-fl-tier-bar {
            grid-template-columns: repeat(4, minmax(0, 1fr));
          }
          .sp-fl-variant-bar {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }
        @media (max-width: 768px) {
          .sp-fl-tier-bar {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
          .sp-fl-variant-bar {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 600px) {
          .sp-fl-tier-bar {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .sp-fl-variant-bar {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .sp-fl-orbit-grid {
          display: grid;
          grid-template-columns: repeat(6, minmax(0, 1fr));
          gap: 8px;
        }
        @media (max-width: 768px) {
          .sp-fl-orbit-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }
        @media (max-width: 600px) {
          .sp-fl-orbit-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        .sp-fl-tier-btn {
          min-height: 48px;
          border-radius: 6px;
          border: 1px solid var(--sp-border, #2f2f44);
          background: var(--sp-surface-2, #1c1c2e);
          color: #94a3b8;
          padding: 6px 8px;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 2px;
          font-size: 12px;
          font-weight: 700;
        }
        .sp-fl-arena-room {
          position: relative;
          border-radius: 8px;
          border: 1px solid rgba(56, 189, 248, 0.34);
          padding: 18px 14px;
          overflow: hidden;
        }
        .sp-fl-arena-felt {
          position: relative;
          border-radius: 42% / 26%;
          border: 6px solid #1E293B;
          box-shadow: inset 0 0 42px rgba(0, 0, 0, 0.62), 0 8px 28px rgba(0, 0, 0, 0.5);
          padding: 18px 16px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        @media (max-width: 768px) {
          .sp-fl-arena-felt {
            border-radius: 8px;
            padding: 14px 10px;
          }
        }
        .sp-fl-opp-row {
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 8px;
          align-items: start;
        }
        .sp-fl-opp-row-9max {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 8px;
          align-items: start;
        }
        @media (max-width: 768px) {
          .sp-fl-opp-row,
          .sp-fl-opp-row-9max {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }
        @media (max-width: 600px) {
          .sp-fl-opp-row,
          .sp-fl-opp-row-9max {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        .sp-fl-seat-pod {
          position: relative;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 6px;
          padding: 8px 6px;
          border-radius: 8px;
          background: rgba(6, 16, 31, 0.84);
          border: 1px solid rgba(148, 163, 184, 0.28);
          backdrop-filter: blur(6px);
          transition: opacity 0.16s ease, box-shadow 0.16s ease;
        }
        .sp-fl-seat-active {
          box-shadow: 0 0 0 2px #00D4FF, 0 0 18px rgba(0, 212, 255, 0.42);
          border-color: #00D4FF;
        }
        .sp-fl-seat-dim {
          opacity: 0.48;
        }
        .sp-fl-avatar-circle {
          width: 40px;
          height: 40px;
          border-radius: 50%;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 13px;
          font-weight: 900;
          flex-shrink: 0;
        }
        .sp-fl-dealer-puck {
          width: 24px;
          height: 24px;
          border-radius: 50%;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 12px;
          font-weight: 900;
          border: 1px solid rgba(15, 23, 42, 0.55);
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45);
          flex-shrink: 0;
        }
        .sp-fl-stack-toggle {
          min-height: 28px;
          padding: 2px 8px;
          border-radius: 6px;
          border: 1px solid rgba(56, 189, 248, 0.35);
          background: rgba(15, 23, 42, 0.9);
          color: #4ADE80;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
          white-space: nowrap;
        }
        .sp-fl-bet-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 3px 9px;
          border-radius: 6px;
          background: rgba(6, 16, 31, 0.9);
          border: 1px solid rgba(0, 212, 255, 0.45);
          color: #E0F2FE;
          font-size: 12px;
          font-weight: 800;
        }
        .sp-fl-seat-ring {
          display: grid;
          grid-template-columns: repeat(6, minmax(0, 1fr));
          gap: 6px;
        }
        @media (max-width: 768px) {
          .sp-fl-seat-ring {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }
        .sp-fl-actions-row {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 10px;
        }
        @media (max-width: 600px) {
          .sp-fl-actions-row {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .sp-fl-street-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 8px;
        }
        @media (max-width: 600px) {
          .sp-fl-street-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        .sp-fl-action-btn {
          min-height: 54px;
          font-size: 14px;
          font-weight: 800;
          padding: 10px 14px;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 2px;
          text-transform: uppercase;
          transition: transform 0.12s ease, opacity 0.12s ease;
        }
        .sp-fl-action-btn:hover {
          transform: translateY(-1px);
        }
        .sp-fl-primary-btn {
          min-height: 46px;
          border-radius: 8px;
          border: none;
          background: linear-gradient(135deg, #00D4FF, #0284C7);
          color: #04131c;
          font-weight: 800;
          font-size: 14px;
          padding: 10px 18px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
        }
        .sp-fl-scout-strip {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 10px 12px;
          border-radius: 8px;
          background: #06101F;
          border: 1px solid rgba(56, 189, 248, 0.32);
        }
        .sp-fl-scout-pills {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .sp-fl-scout-btn {
          min-height: 44px;
          padding: 6px 10px;
          border-radius: 6px;
          border: 1px solid rgba(148, 163, 184, 0.3);
          background: #0B1220;
          color: #CBD5E1;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          white-space: nowrap;
        }
        .sp-fl-scout-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 10px;
        }
        @media (max-width: 768px) {
          .sp-fl-scout-grid {
            grid-template-columns: minmax(0, 1fr);
          }
        }
      `,
        }}
      />

      <div className="sp-fl-shell">
        {/* Top Header + Play Credits Compliance Badge */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Target size={18} color="#00D4FF" aria-hidden="true" />
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: '#00D4FF',
                }}
              >
                {isNineMaxTable
                  ? 'The Felt Lab · 1:1 Club Arena 9-Max Ring'
                  : hand?.isPlo
                  ? 'The Felt Lab · 1:1 Club Arena 4-Card PLO'
                  : hand?.isMttBubble
                  ? 'The Felt Lab · 1:1 Club Arena MTT Bubble'
                  : 'The Felt Lab · 1:1 Club Arena 6-Max Table'}
              </span>
            </div>
            <h3 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: '#f8fafc' }}>
              {activeTierMeta.name}: {activeTierMeta.title}
            </h3>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              aria-pressed={stackUnit === 'bb'}
              onClick={toggleStackUnit}
              style={{
                minHeight: 38,
                padding: '5px 10px',
                borderRadius: 6,
                border: '1px solid rgba(0, 212, 255, 0.45)',
                background: 'rgba(0, 212, 255, 0.14)',
                color: '#BAE6FD',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span>Stacks: {stackUnit === 'bb' ? 'BB View' : hand?.isMttBubble ? 'Chips View' : '$ View'}</span>
            </button>

            <button
              type="button"
              aria-pressed={!prefs.soundMuted}
              aria-label={
                prefs.soundMuted ? 'Unmute Felt Lab Audio Cues' : 'Mute Felt Lab Audio Cues'
              }
              onClick={() => updatePrefs({ soundMuted: !prefs.soundMuted })}
              style={{
                minHeight: 38,
                padding: '5px 10px',
                borderRadius: 6,
                border: prefs.soundMuted
                  ? '1px solid rgba(148, 163, 184, 0.32)'
                  : '1px solid rgba(0, 212, 255, 0.45)',
                background: prefs.soundMuted
                  ? 'rgba(15, 23, 42, 0.7)'
                  : 'rgba(0, 212, 255, 0.14)',
                color: prefs.soundMuted ? '#94A3B8' : '#BAE6FD',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {prefs.soundMuted ? (
                <VolumeX size={14} aria-hidden="true" />
              ) : (
                <Volume2 size={14} color="#00D4FF" aria-hidden="true" />
              )}
              <span>{prefs.soundMuted ? 'Sound Off' : 'Sound On'}</span>
            </button>

            <button
              type="button"
              aria-pressed={spokenDealerCalls}
              aria-label={
                spokenDealerCalls ? 'Turn Off Spoken Dealer Calls' : 'Turn On Spoken Dealer Calls'
              }
              onClick={toggleSpokenDealerCalls}
              style={{
                minHeight: 38,
                padding: '5px 10px',
                borderRadius: 6,
                border: spokenDealerCalls
                  ? '1px solid rgba(74, 222, 128, 0.55)'
                  : '1px solid rgba(148, 163, 184, 0.32)',
                background: spokenDealerCalls
                  ? 'rgba(74, 222, 128, 0.16)'
                  : 'rgba(15, 23, 42, 0.7)',
                color: spokenDealerCalls ? '#86EFAC' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Megaphone
                size={14}
                color={spokenDealerCalls ? '#4ADE80' : '#94A3B8'}
                aria-hidden="true"
              />
              <span>{spokenDealerCalls ? 'Dealer Voice: ON' : 'Dealer Voice'}</span>
            </button>

            <button
              type="button"
              aria-label="Replay My Hand Modal"
              onClick={() => {
                haptic('light');
                setImportModalOpen(true);
              }}
              style={{
                minHeight: 38,
                padding: '5px 10px',
                borderRadius: 6,
                border: importedHand
                  ? '1px solid #00D4FF'
                  : '1px solid rgba(0, 212, 255, 0.48)',
                background: importedHand
                  ? 'rgba(0, 212, 255, 0.22)'
                  : 'rgba(0, 212, 255, 0.12)',
                color: '#E0F2FE',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <ClipboardPaste size={14} color="#00D4FF" aria-hidden="true" />
              <span>Replay My Hand</span>
            </button>

            <button
              type="button"
              aria-expanded={themePickerOpen}
              aria-label="Toggle Table Look Theme Picker"
              onClick={() => setThemePickerOpen((prev) => !prev)}
              style={{
                minHeight: 38,
                padding: '5px 10px',
                borderRadius: 6,
                border: themePickerOpen
                  ? '1px solid #00D4FF'
                  : '1px solid rgba(56, 189, 248, 0.45)',
                background: themePickerOpen
                  ? 'rgba(0, 212, 255, 0.2)'
                  : 'rgba(15, 23, 42, 0.7)',
                color: themePickerOpen ? '#F8FAFC' : '#BAE6FD',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Palette
                size={14}
                color={themePickerOpen ? '#00D4FF' : '#38BDF8'}
                aria-hidden="true"
              />
              <span>{colorBlindHighContrast ? 'Table Look · High-Contrast' : 'Table Look'}</span>
            </button>

            <button
              type="button"
              aria-pressed={prefs.fourColorDeck}
              aria-label="Toggle 4-Color Deck"
              onClick={() => updatePrefs({ fourColorDeck: !prefs.fourColorDeck })}
              style={{
                minHeight: 38,
                padding: '5px 10px',
                borderRadius: 6,
                border: prefs.fourColorDeck
                  ? '1px solid rgba(74, 222, 128, 0.5)'
                  : '1px solid rgba(148, 163, 184, 0.32)',
                background: prefs.fourColorDeck
                  ? 'rgba(74, 222, 128, 0.14)'
                  : 'rgba(15, 23, 42, 0.7)',
                color: prefs.fourColorDeck ? '#86EFAC' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Palette
                size={14}
                color={prefs.fourColorDeck ? '#4ADE80' : '#94A3B8'}
                aria-hidden="true"
              />
              <span>{prefs.fourColorDeck ? '4-Color Deck: ON' : '4-Color Deck'}</span>
            </button>

            {!isTier5Graduation ? (
              <button
                type="button"
                aria-pressed={trainingWheelsHelperOn}
                onClick={() => {
                  haptic('light');
                  setTrainingWheelsHelperOn((prev) => !prev);
                }}
                style={{
                  minHeight: 38,
                  padding: '5px 10px',
                  borderRadius: 6,
                  border: trainingWheelsHelperOn
                    ? '1px solid rgba(56, 189, 248, 0.55)'
                    : '1px solid rgba(148, 163, 184, 0.32)',
                  background: trainingWheelsHelperOn
                    ? 'rgba(56, 189, 248, 0.16)'
                    : 'rgba(15, 23, 42, 0.7)',
                  color: trainingWheelsHelperOn ? '#BAE6FD' : '#94A3B8',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Calculator
                  size={14}
                  color={trainingWheelsHelperOn ? '#38BDF8' : '#94A3B8'}
                  aria-hidden="true"
                />
                <span>
                  Live Math HUD ({trainingWheelsHelperOn ? 'ON' : 'OFF'})
                </span>
              </button>
            ) : (
              <span
                style={{
                  minHeight: 38,
                  padding: '5px 10px',
                  borderRadius: 6,
                  background: 'rgba(15, 23, 42, 0.5)',
                  border: '1px solid rgba(148, 163, 184, 0.24)',
                  color: '#94A3B8',
                  fontSize: 12,
                  fontWeight: 700,
                  opacity: 0.8,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <EyeOff size={13} aria-hidden="true" />
                <span>Training Wheels Off (Pro Tier)</span>
              </span>
            )}

            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                padding: '5px 10px',
                borderRadius: 6,
                background: 'rgba(148, 163, 184, 0.12)',
                border: '1px solid rgba(148, 163, 184, 0.3)',
                color: '#cbd5e1',
              }}
            >
              Authored Teaching Simulation · Play Credits Only
            </span>
          </div>
        </div>

        {/* Collapsible Live Club Arena Table Look Picker (Lazy Loaded) */}
        {themePickerOpen && (
          <FeltLabThemePicker
            arenaTheme={arenaTheme}
            colorBlindHighContrast={colorBlindHighContrast}
            onClose={() => setThemePickerOpen(false)}
          />
        )}

        {/* Phase Tier Selector (Tiers 1-5 + Tier 6 Endless Arena + 6-Hand Orbit Mode) */}
        <div className="sp-fl-tier-bar" role="tablist" aria-label="Training Wheels Phase Tier">
          {FELT_LAB_TIERS.map((pt) => {
            const active =
              !isOrbitMode && !variantMode && !importedHand && !activeLessonSpot && pt.tier === tier;
            const isTier6 = pt.tier === 6;
            return (
              <button
                key={pt.tier}
                type="button"
                role="tab"
                aria-selected={active}
                className="sp-fl-tier-btn"
                onClick={() => resetTableForTier(pt.tier)}
                style={{
                  borderColor: active
                    ? isTier6
                      ? '#4ADE80'
                      : pt.tier === 5
                      ? '#38BDF8'
                      : '#00D4FF'
                    : isTier6
                    ? 'rgba(74, 222, 128, 0.35)'
                    : undefined,
                  background: active
                    ? isTier6
                      ? 'rgba(74, 222, 128, 0.16)'
                      : pt.tier === 5
                      ? 'rgba(56, 189, 248, 0.16)'
                      : 'rgba(0, 212, 255, 0.16)'
                    : undefined,
                  color: active
                    ? isTier6
                      ? '#4ADE80'
                      : pt.tier === 5
                      ? '#38BDF8'
                      : '#00D4FF'
                    : undefined,
                }}
              >
                <span style={{ fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {isTier6 && <InfinityIcon size={13} aria-hidden="true" />}
                  <span>{isTier6 ? 'Endless Arena' : pt.name}</span>
                </span>
                <span style={{ fontSize: 12, color: active ? '#e2e8f0' : '#94a3b8' }}>
                  {isTier6
                    ? 'Tier 6 Infinite'
                    : pt.tier === 5
                    ? 'Wheels OFF'
                    : `Wheels #${pt.tier}`}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            role="tab"
            aria-selected={isOrbitMode}
            className="sp-fl-tier-btn"
            onClick={() => startOrbitMode()}
            style={{
              borderColor: isOrbitMode ? '#00D4FF' : 'rgba(0, 212, 255, 0.38)',
              background: isOrbitMode ? 'rgba(0, 212, 255, 0.18)' : undefined,
              color: isOrbitMode ? '#00D4FF' : '#BAE6FD',
            }}
          >
            <span style={{ fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <RefreshCw size={13} aria-hidden="true" />
              <span>Orbit Mode</span>
            </span>
            <span style={{ fontSize: 12, color: isOrbitMode ? '#e2e8f0' : '#94a3b8' }}>
              6-Hand Rotation
            </span>
          </button>
        </div>

        {/* Live Table Variants Bar (5 New 1:1 Club Arena Modes) */}
        <div
          className="sp-fl-variant-bar"
          role="tablist"
          aria-label="Live Table Variant Modes"
        >
          {FELT_LAB_VARIANTS.map((v) => {
            const active = !importedHand && !activeLessonSpot && variantMode === v.id;
            return (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={active}
                className="sp-fl-tier-btn"
                onClick={() => startVariantMode(v.id)}
                style={{
                  borderColor: active ? '#4ADE80' : 'rgba(56, 189, 248, 0.34)',
                  background: active ? 'rgba(74, 222, 128, 0.16)' : 'rgba(6, 16, 31, 0.85)',
                  color: active ? '#86EFAC' : '#CBD5E1',
                }}
              >
                <span style={{ fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  {v.id === 'bubble' ? (
                    <Flame size={13} aria-hidden="true" />
                  ) : v.id === 'rules' ? (
                    <Gavel size={13} aria-hidden="true" />
                  ) : v.id === 'nine_max' ? (
                    <Users size={13} aria-hidden="true" />
                  ) : (
                    <Layers size={13} aria-hidden="true" />
                  )}
                  <span>{v.shortLabel}</span>
                </span>
                <span style={{ fontSize: 12, color: active ? '#E2E8F0' : '#94A3B8' }}>
                  {v.badge}
                </span>
              </button>
            );
          })}
        </div>

        {/* Lesson ?spot= Banner */}
        {activeLessonSpot && (
          <div
            role="status"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '10px 14px',
              borderRadius: 8,
              background: 'rgba(0, 212, 255, 0.12)',
              border: '1px solid rgba(0, 212, 255, 0.5)',
              marginBottom: 14,
              fontSize: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#E0F2FE' }}>
              <BookOpen size={16} color="#00D4FF" aria-hidden="true" />
              <div>
                <strong style={{ color: '#00D4FF' }}>Practicing Lesson Spot On The Felt:</strong>{' '}
                <span>{activeLessonSpot.lessonTitle}</span>
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <Link
                href={activeLessonSpot.lessonHref}
                style={{
                  minHeight: 34,
                  padding: '4px 10px',
                  borderRadius: 6,
                  border: '1px solid rgba(0, 212, 255, 0.5)',
                  background: '#06101F',
                  color: '#BAE6FD',
                  fontSize: 12,
                  fontWeight: 800,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <span>Back To Lesson</span>
                <ExternalLink size={12} aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => {
                  setActiveLessonSpot(null);
                  resetTableForTier(activeLessonSpot.tier || 1);
                }}
                style={{
                  minHeight: 34,
                  padding: '4px 10px',
                  borderRadius: 6,
                  border: '1px solid rgba(148, 163, 184, 0.38)',
                  background: '#0B1220',
                  color: '#CBD5E1',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Exit Spot Mode
              </button>
            </div>
          </div>
        )}

        {/* Custom Imported Hand Banner + Auto-Matched Academy Lessons */}
        {importedHand && (
          <div
            role="region"
            aria-label="Custom Imported Hand Details"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              padding: '10px 14px',
              borderRadius: 8,
              background: 'rgba(74, 222, 128, 0.1)',
              border: '1px solid rgba(74, 222, 128, 0.45)',
              marginBottom: 14,
              fontSize: 12,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#DCFCE7' }}>
                <ClipboardPaste size={15} color="#4ADE80" aria-hidden="true" />
                <strong style={{ color: '#86EFAC' }}>Custom Imported Hand:</strong>
                <span>{importedHand.title}</span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  style={{
                    minHeight: 32,
                    padding: '4px 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(0, 212, 255, 0.48)',
                    background: '#06101F',
                    color: '#BAE6FD',
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  Paste Another Hand
                </button>
                <button
                  type="button"
                  onClick={() => resetTableForTier(tier)}
                  style={{
                    minHeight: 32,
                    padding: '4px 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(148, 163, 184, 0.35)',
                    background: '#0B1220',
                    color: '#CBD5E1',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Return To Felt Lab
                </button>
              </div>
            </div>
            {importedMatchedLessons.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                <span style={{ fontWeight: 800, color: '#38BDF8' }}>Matched Lessons:</span>
                {importedMatchedLessons.map((lesson) => (
                  <Link
                    key={lesson.lessonId}
                    href={lesson.href}
                    style={{
                      padding: '4px 9px',
                      borderRadius: 6,
                      background: '#06101F',
                      border: '1px solid rgba(56, 189, 248, 0.42)',
                      color: '#BAE6FD',
                      fontSize: 12,
                      fontWeight: 700,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <BookOpen size={12} aria-hidden="true" />
                    <span>{lesson.title}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Active Tier Info Banner OR Live Orbit Tracker Banner */}
        {isOrbitMode ? (
          <div
            role="region"
            aria-label="6-Max Rotating Orbit Tracker"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              padding: '10px 12px',
              borderRadius: 8,
              background: 'rgba(0, 212, 255, 0.1)',
              border: '1px solid rgba(0, 212, 255, 0.45)',
              marginBottom: 14,
              fontSize: 12,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#E0F2FE' }}>
                <RefreshCw size={15} color="#00D4FF" aria-hidden="true" />
                <strong style={{ color: '#F8FAFC' }}>
                  Orbit Hand {Math.min((hand.orbitIndex || handIdx + 1), 6)}/6 · Your Seat:{' '}
                  {hand.heroPos} · Blinds Auto-Posted ($1/$2) · Carryover Stack: ${heroStack}
                </strong>
              </div>
              {orbitAutoRebuyNote && (
                <span
                  role="status"
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    padding: '3px 8px',
                    borderRadius: 6,
                    background: 'rgba(74, 222, 128, 0.16)',
                    border: '1px solid rgba(74, 222, 128, 0.5)',
                    color: '#86EFAC',
                  }}
                >
                  {orbitAutoRebuyNote}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
              {ORBIT_SEAT_ORDER.map((seatCode, idx) => {
                const isDone = orbitHandResults.some((r) => r.orbitIndex === idx + 1);
                const isCurrent = !matchFinished && idx === handIdx;
                return (
                  <span
                    key={seatCode}
                    style={{
                      fontSize: 12,
                      fontWeight: 800,
                      padding: '3px 8px',
                      borderRadius: 4,
                      background: isCurrent
                        ? 'rgba(0, 212, 255, 0.22)'
                        : isDone
                        ? 'rgba(74, 222, 128, 0.14)'
                        : 'rgba(15, 23, 42, 0.72)',
                      border: `1px solid ${
                        isCurrent
                          ? '#00D4FF'
                          : isDone
                          ? 'rgba(74, 222, 128, 0.45)'
                          : 'rgba(148, 163, 184, 0.28)'
                      }`,
                      color: isCurrent ? '#00D4FF' : isDone ? '#86EFAC' : '#94A3B8',
                    }}
                  >
                    {idx + 1}. {seatCode}
                    {seatCode === 'BTN' ? ' (D)' : ''}
                  </span>
                );
              })}
            </div>
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              padding: '8px 12px',
              borderRadius: 8,
              background: isEndlessTier
                ? 'rgba(74, 222, 128, 0.08)'
                : isWheelsOff
                ? 'rgba(56, 189, 248, 0.08)'
                : 'var(--sp-surface-2, #1c1c2e)',
              border: `1px solid ${
                isEndlessTier
                  ? 'rgba(74, 222, 128, 0.42)'
                  : isWheelsOff
                  ? 'rgba(56, 189, 248, 0.4)'
                  : 'var(--sp-border, #2f2f44)'
              }`,
              marginBottom: 14,
              fontSize: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#e2e8f0' }}>
              {isEndlessTier ? (
                <InfinityIcon size={15} color="#4ADE80" aria-hidden="true" />
              ) : isWheelsOff ? (
                <EyeOff size={15} color="#38BDF8" aria-hidden="true" />
              ) : (
                <ShieldCheck size={15} color="#00D4FF" aria-hidden="true" />
              )}
              <span>{activeTierMeta.summary}</span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <span style={{ fontWeight: 800, color: isEndlessTier ? '#4ADE80' : '#00D4FF' }}>
                {isEndlessTier
                  ? `Procedural Hand #${handIdx + 1} · Accuracy ${scorecardStats.pctScore}%`
                  : `Hand ${Math.min(handIdx + 1, matchLength)} / ${matchLength}`}
              </span>

              {isEndlessTier && (
                <button
                  type="button"
                  disabled={endlessHandsCompleted === 0 || endlessSaving}
                  onClick={() =>
                    persistEndlessTier6Session(endlessHandsCompleted, decisionLog, heroStack)
                  }
                  style={{
                    minHeight: 34,
                    padding: '4px 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(74, 222, 128, 0.5)',
                    background:
                      endlessHandsCompleted === 0
                        ? 'rgba(15, 23, 42, 0.5)'
                        : 'rgba(74, 222, 128, 0.16)',
                    color: endlessHandsCompleted === 0 ? '#64748B' : '#86EFAC',
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: endlessHandsCompleted === 0 || endlessSaving ? 'default' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <Save size={13} aria-hidden="true" />
                  <span>
                    {endlessSaving
                      ? 'Saving Session...'
                      : endlessSavedCount > 0 && endlessSavedCount === endlessHandsCompleted
                      ? `Saved Endless Session (${endlessSavedCount})`
                      : 'Save Endless Session'}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* PLAYABLE 1:1 CLUB ARENA 6-MAX TABLE */}
        {!matchFinished && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Phase 1 Wheel: Position Seat Ring */}
            {showPhase1Wheels && (
              <div className="sp-fl-seat-ring" aria-label="6-Max Position Seat Ring">
                {seatRing.map((s) => {
                  const isInspected = Boolean(s.aiId && inspectedArchetype === s.aiId);
                  const seatStyle = {
                    padding: '6px 8px',
                    borderRadius: 6,
                    border: `1px solid ${
                      isInspected
                        ? '#00D4FF'
                        : s.isHero
                        ? '#00D4FF'
                        : s.isVillain
                        ? villain.accent
                        : 'var(--sp-border, #2f2f44)'
                    }`,
                    background: isInspected
                      ? 'rgba(0, 212, 255, 0.16)'
                      : s.isHero
                      ? 'rgba(0, 212, 255, 0.14)'
                      : s.isVillain
                      ? `${villain.accent}18`
                      : 'var(--sp-surface-2, #1c1c2e)',
                    textAlign: 'center',
                    width: '100%',
                    cursor: s.aiId ? 'pointer' : 'default',
                  };
                  const seatInner = (
                    <>
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 900,
                          color: s.isHero ? '#00D4FF' : s.isVillain ? villain.accent : '#94A3B8',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <span>{s.seat}</span>
                        {s.seat === activeButtonPos && (
                          <DealerButtonPuck dealerButton={arenaTheme?.dealerButton} />
                        )}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: s.isOpen ? '#94A3B8' : '#E2E8F0',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {s.label}
                      </div>
                    </>
                  );
                  if (s.aiId) {
                    return (
                      <button
                        key={s.seat}
                        type="button"
                        aria-pressed={isInspected}
                        onClick={() => toggleInspectArchetype(s.aiId)}
                        style={seatStyle}
                      >
                        {seatInner}
                      </button>
                    );
                  }
                  return (
                    <div key={s.seat} style={seatStyle}>
                      {seatInner}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Interactive Scout Opponent Pill Strip */}
            <div className="sp-fl-scout-strip" aria-label="Scout Opponent Archetypes">
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Eye size={15} color="#00D4FF" aria-hidden="true" />
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    color: '#00D4FF',
                  }}
                >
                  Scout Opponent
                </span>
              </div>
              <div className="sp-fl-scout-pills">
                {AI_PLAYER_ORDER.map((pid) => {
                  const p = AI_PERSONAS[pid];
                  const isCurrentVillain = hand.villainId === pid;
                  const isSelected = inspectedArchetype === pid;
                  return (
                    <button
                      key={pid}
                      type="button"
                      className="sp-fl-scout-btn"
                      aria-pressed={isSelected}
                      onClick={() => toggleInspectArchetype(pid)}
                      style={{
                        borderColor: isSelected
                          ? p.accent
                          : isCurrentVillain
                          ? 'rgba(0, 212, 255, 0.55)'
                          : 'rgba(148, 163, 184, 0.28)',
                        background: isSelected
                          ? 'rgba(0, 212, 255, 0.16)'
                          : isCurrentVillain
                          ? 'rgba(56, 189, 248, 0.1)'
                          : '#0B1220',
                        color: isSelected ? '#F8FAFC' : isCurrentVillain ? '#BAE6FD' : '#CBD5E1',
                      }}
                    >
                      <span>{p.name}</span>
                      {isCurrentVillain && (
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 800,
                            padding: '1px 6px',
                            borderRadius: 4,
                            background: 'rgba(0, 212, 255, 0.18)',
                            color: '#00D4FF',
                          }}
                        >
                          Active
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Lazy-Loaded Opponent Archetype Scouting Drawer */}
            {inspectedPlayer && (
              <FeltLabScoutDrawer
                player={inspectedPlayer}
                isCurrentVillain={inspectedPlayer.id === hand.villainId}
                onClose={() => setInspectedArchetype(null)}
              />
            )}

            {/* Practice Replay Mode Banner */}
            {isPracticeReplay && (
              <div
                role="status"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '8px 12px',
                  borderRadius: 6,
                  background: 'rgba(0, 212, 255, 0.12)',
                  border: '1px solid rgba(0, 212, 255, 0.45)',
                  fontSize: 12,
                  color: '#BAE6FD',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <RotateCcw size={14} color="#00D4FF" aria-hidden="true" />
                  <span>
                    <strong style={{ color: '#00D4FF' }}>Practice Replay:</strong> Replaying Hand{' '}
                    {handIdx + 1} To Lock In The Winning Line - Original Score Stays Locked.
                  </span>
                </div>
                {street !== 'showdown' && (
                  <button
                    type="button"
                    onClick={() => {
                      setCopiedHandLog(false);
                      setSavedToNotes(false);
                      handleContinueAfterHand();
                    }}
                    style={{
                      minHeight: 36,
                      padding: '4px 10px',
                      borderRadius: 6,
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: '#06101F',
                      color: '#BAE6FD',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {isEndlessTier
                      ? 'Skip To Next Procedural Hand'
                      : handIdx + 1 < matchLength
                      ? 'Skip To Next Hand'
                      : 'View Scorecard'}
                  </button>
                )}
              </div>
            )}

            {/* Phase 2 Wheel: Live Etiquette Guard & Stack Counter */}
            {showPhase2Wheels && (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'rgba(56, 189, 248, 0.08)',
                  border: '1px solid rgba(56, 189, 248, 0.4)',
                  fontSize: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#BAE6FD' }}>
                  <MessageSquare size={16} color="#38BDF8" aria-hidden="true" />
                  <span>
                    <strong>Etiquette Guard:</strong> Action Is On YOU - Announce &quot;Raise&quot;
                    Verbally Before Pushing Chips To Avoid A String-Bet.
                  </span>
                </div>
                <span style={{ fontWeight: 800, color: '#4ADE80' }}>
                  Your Stack: ${heroStack} ({(heroStack / BIG_BLIND).toFixed(1)} BB)
                </span>
              </div>
            )}

            {/* 1:1 CLUB ARENA ROOM WRAPPER + OVAL FELT SURFACE */}
            <div
              className="sp-fl-arena-room"
              style={{
                background: arenaTheme?.backgroundLayers || ARENA_BACKDROP_COLOR,
                backgroundColor: ARENA_BACKDROP_COLOR,
                backgroundSize: ARENA_BACKGROUND_SIZE,
                backgroundRepeat: ARENA_BACKGROUND_REPEAT,
              }}
            >
              <div
                className="sp-fl-arena-felt"
                style={{
                  background: colorBlindHighContrast
                    ? 'radial-gradient(ellipse at center, #0F2537 0%, #091724 68%, #040B14 100%)'
                    : arenaTheme?.feltLayers ||
                      'radial-gradient(ellipse at center, #114332 0%, #0a291f 68%, #071914 100%)',
                  borderColor: colorBlindHighContrast ? '#38BDF8' : undefined,
                }}
              >
                {/* Variant-Specific Live Felt Header Banners (MTT Bubble / Straddle / Live Rules) */}
                {hand?.isMttBubble && (
                  <div
                    role="region"
                    aria-label="Tournament Bubble Status Banner"
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '8px 12px',
                      borderRadius: 8,
                      background: 'rgba(6, 16, 31, 0.92)',
                      border: '1px solid rgba(251, 146, 60, 0.55)',
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#FED7AA', fontWeight: 800 }}>
                      <Flame size={15} color="#FB923C" aria-hidden="true" />
                      <span>{hand.bubbleStatus || '13 Left · 12 Paid · Stone Bubble'}</span>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: 6,
                          background: 'rgba(0, 212, 255, 0.14)',
                          border: '1px solid rgba(0, 212, 255, 0.45)',
                          color: '#BAE6FD',
                          fontWeight: 800,
                        }}
                      >
                        {hand.blindLevelLabel || 'Level 9 · 500/1000 Ante 1000'}
                      </span>
                      <span style={{ fontWeight: 800, color: '#4ADE80' }}>
                        Hero: {(heroStack / activeBigBlind).toFixed(1)} BB
                      </span>
                    </div>
                  </div>
                )}

                {hand?.straddleAmount > 0 && (
                  <div
                    role="region"
                    aria-label="Live Straddle And Multiway Pot Banner"
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '8px 12px',
                      borderRadius: 8,
                      background: 'rgba(6, 16, 31, 0.92)',
                      border: '1px solid rgba(56, 189, 248, 0.5)',
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#E0F2FE', fontWeight: 800 }}>
                      <Chip amount={hand.straddleAmount} size="small" animate={false} />
                      <span>
                        Live {hand.straddleSeat || 'UTG'} ${hand.straddleAmount} Straddle On · Effective Depth Halved
                      </span>
                    </div>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 6,
                        background: 'rgba(74, 222, 128, 0.14)',
                        border: '1px solid rgba(74, 222, 128, 0.45)',
                        color: '#86EFAC',
                        fontWeight: 800,
                      }}
                    >
                      {countLabel((hand.activeVillains?.length || 1) + 1, 'Active Player')} In Pot
                    </span>
                  </div>
                )}

                {hand?.isLiveRules && (
                  <div
                    role="region"
                    aria-label="Dealer Enforced Live Rule Prompt"
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '8px 12px',
                      borderRadius: 8,
                      background: 'rgba(6, 16, 31, 0.94)',
                      border: '1px solid rgba(0, 212, 255, 0.55)',
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#00D4FF', fontWeight: 900 }}>
                      <Gavel size={15} aria-hidden="true" />
                      <span>{hand.ruleBadge || 'Dealer-Enforced Live Rule'}</span>
                    </div>
                    <span style={{ color: '#E2E8F0', fontWeight: 700 }}>
                      {hand.ruleReference}
                    </span>
                  </div>
                )}

                {/* Opponent Seat Pods Around The Oval Felt (6-Max Or 9-Max Ring) */}
                <div
                  className={isNineMaxTable ? 'sp-fl-opp-row-9max' : 'sp-fl-opp-row'}
                  aria-label={isNineMaxTable ? '9-Max Opponent Seats' : '6-Max Opponent Seats'}
                >
                  {opponentSeatsOrdered.map((s) => {
                    const isActiveVillain = s.isVillain;
                    const isMultiwayLive = Boolean(s.isMultiwayActive && !s.isVillain);
                    const isFoldedOpp =
                      (!isActiveVillain && !isMultiwayLive) ||
                      (handOutcome && handOutcome.winner === 'hero' && handOutcome.reason.includes('folded'));
                    const villainWinsGlow =
                      isActiveVillain && street === 'showdown' && handOutcome?.winner === 'villain';
                    const isBtn = s.seat === activeButtonPos;
                    const oppFaceDown =
                      street !== 'showdown' || (handOutcome && handOutcome.reason.includes('folded'));

                    return (
                      <div
                        key={s.seat}
                        className={`sp-fl-seat-pod ${
                          villainWinsGlow ? 'sp-fl-seat-active' : ''
                        } ${isFoldedOpp ? 'sp-fl-seat-dim' : ''}`}
                        style={{
                          borderColor: isActiveVillain
                            ? `${villain.accent}88`
                            : isMultiwayLive
                            ? `${s.accent}66`
                            : 'rgba(148, 163, 184, 0.24)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <div
                            className="sp-fl-avatar-circle"
                            style={{
                              background: `${s.accent}22`,
                              border: `2px solid ${s.accent}`,
                              color: s.accent,
                            }}
                          >
                            {s.isOpen ? <User size={16} aria-hidden="true" /> : s.initials}
                          </div>
                          {isBtn && <DealerButtonPuck dealerButton={arenaTheme?.dealerButton} />}
                        </div>

                        <div style={{ textAlign: 'center', width: '100%' }}>
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 800,
                              color: '#F8FAFC',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {s.label}
                          </div>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 4,
                              marginTop: 2,
                              flexWrap: 'wrap',
                            }}
                          >
                            <span
                              style={{
                                fontSize: 12,
                                fontWeight: 800,
                                color: isActiveVillain
                                  ? villain.accent
                                  : isMultiwayLive
                                  ? s.accent
                                  : '#94A3B8',
                              }}
                            >
                              {s.seat}
                            </span>
                            {!s.isOpen && (
                              <button
                                type="button"
                                className="sp-fl-stack-toggle"
                                title="Tap To Toggle Dollars And Big Blinds"
                                onClick={toggleStackUnit}
                              >
                                {formatAmount(s.stack)}
                              </button>
                            )}
                          </div>
                        </div>

                        {s.multiRole && (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 12,
                              fontWeight: 800,
                              padding: '2px 7px',
                              borderRadius: 6,
                              background: s.isStraddleSeat
                                ? 'rgba(250, 204, 21, 0.16)'
                                : 'rgba(56, 189, 248, 0.14)',
                              border: `1px solid ${
                                s.isStraddleSeat
                                  ? 'rgba(250, 204, 21, 0.5)'
                                  : 'rgba(56, 189, 248, 0.4)'
                              }`,
                              color: s.isStraddleSeat ? '#FDE047' : '#BAE6FD',
                            }}
                          >
                            {s.isStraddleSeat && (
                              <Chip amount={hand.straddleAmount || 4} size="small" animate={false} />
                            )}
                            <span>{s.multiRole}</span>
                          </span>
                        )}

                        {/* Active Villain Hole Cards + Scout Button + Bet Chip Pill */}
                        {isActiveVillain && (
                          <>
                            <div style={{ display: 'flex', gap: 4, marginTop: 2, flexWrap: 'wrap', justifyContent: 'center' }}>
                              {hand.villain.map((c, idx) => (
                                <FeltCard
                                  key={`${hand.id}-v-${idx}`}
                                  rank={c.rank}
                                  suit={c.suit}
                                  faceDown={oppFaceDown}
                                  size="tiny"
                                  cardBack="blue"
                                  cardBackUrl={arenaTheme?.cardBackUrl}
                                  fourColorDeck={prefs.fourColorDeck}
                                  colorBlindHighContrast={colorBlindHighContrast}
                                  reducedMotion={prefersReducedMotion}
                                />
                              ))}
                            </div>
                            <button
                              type="button"
                              aria-pressed={inspectedArchetype === villain.id}
                              onClick={() => toggleInspectArchetype(villain.id)}
                              style={{
                                minHeight: 30,
                                fontSize: 12,
                                fontWeight: 800,
                                padding: '2px 8px',
                                borderRadius: 6,
                                border: `1px solid ${villain.accent}`,
                                background:
                                  inspectedArchetype === villain.id
                                    ? 'rgba(0, 212, 255, 0.2)'
                                    : `${villain.accent}22`,
                                color: villain.accent,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                            >
                              <Eye size={12} aria-hidden="true" />
                              <span>{villain.style}</span>
                            </button>
                            {street !== 'showdown' && streetCfg?.facingBet > 0 && (
                              <motion.div
                                key={`${hand.id}-${street}-vbet-${streetCfg.facingBet}`}
                                initial={
                                  prefersReducedMotion
                                    ? false
                                    : { opacity: 0, y: -12, scale: 0.94 }
                                }
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                transition={{
                                  duration: prefersReducedMotion ? 0 : 0.22,
                                  ease: 'easeOut',
                                }}
                                className="sp-fl-bet-pill"
                                aria-label="Villain Active Street Bet"
                              >
                                <Chip amount={streetCfg.facingBet} size="small" animate={false} />
                                <span>{formatAmount(streetCfg.facingBet)}</span>
                              </motion.div>
                            )}
                          </>
                        )}

                        {!isActiveVillain && !isMultiwayLive && !s.isOpen && (
                          <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
                            Folded
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Center Arena Pot Pill + Card Deck Stack + 5 Community Cards */}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 10,
                    padding: '6px 0',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      flexWrap: 'wrap',
                      justifyContent: 'center',
                    }}
                  >
                    <button
                      type="button"
                      onClick={toggleStackUnit}
                      title="Tap To Toggle Dollars And Big Blinds"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '6px 14px',
                        borderRadius: 6,
                        background: 'rgba(6, 16, 31, 0.86)',
                        border: '1px solid rgba(0, 212, 255, 0.5)',
                        cursor: 'pointer',
                      }}
                    >
                      <Chip amount={pot} size="small" animate={false} />
                      <span style={{ fontSize: 14, fontWeight: 900, color: '#00D4FF' }}>
                        POT {formatAmount(pot)} ({(pot / activeBigBlind).toFixed(1)} BB)
                      </span>
                    </button>

                    {/* Live Board Texture Badge (Phase 4 & Live Variants) */}
                    {(showPhase4Wheels || variantMode || importedHand) && visibleBoard.length >= 3 && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '5px 10px',
                          borderRadius: 6,
                          background: 'rgba(6, 16, 31, 0.86)',
                          border: `1px solid ${boardTexture.color}`,
                          color: boardTexture.color,
                          fontSize: 12,
                          fontWeight: 800,
                        }}
                      >
                        <Layers size={14} aria-hidden="true" />
                        <span>Texture: {boardTexture.label}</span>
                      </span>
                    )}
                  </div>

                  {/* Card Deck Stack + 5 Board Slots */}
                  <div
                    style={{
                      display: 'flex',
                      gap: 8,
                      justifyContent: 'center',
                      flexWrap: 'wrap',
                      minHeight: 90,
                      alignItems: 'center',
                    }}
                  >
                    <div
                      aria-hidden="true"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        opacity: 0.9,
                        marginRight: 4,
                      }}
                    >
                      <Card
                        faceDown
                        size="tiny"
                        cardBack="blue"
                        cardBackUrl={arenaTheme?.cardBackUrl}
                      />
                    </div>

                    {visibleBoard.length === 0 ? (
                      <div
                        style={{
                          padding: '10px 18px',
                          borderRadius: 8,
                          background: 'rgba(6, 16, 31, 0.65)',
                          border: '1px dashed rgba(203, 213, 225, 0.38)',
                          color: '#E2E8F0',
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        Preflop Action · Flop Coming Next
                      </div>
                    ) : (
                      visibleBoard.map((c) => (
                        <FeltCard
                          key={`${hand.id}-b-${c.rank}${c.suit}`}
                          rank={c.rank}
                          suit={c.suit}
                          size="medium"
                          cardBackUrl={arenaTheme?.cardBackUrl}
                          fourColorDeck={prefs.fourColorDeck}
                          colorBlindHighContrast={colorBlindHighContrast}
                          reducedMotion={prefersReducedMotion}
                        />
                      ))
                    )}
                  </div>

                  {/* Street Prompt Narrative */}
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: '#f1f5f9',
                      textAlign: 'center',
                      padding: '8px 14px',
                      borderRadius: 8,
                      background: 'rgba(6, 16, 31, 0.82)',
                      border: '1px solid rgba(56, 189, 248, 0.25)',
                      maxWidth: 660,
                    }}
                  >
                    {street === 'showdown' && handOutcome
                      ? handOutcome.reason
                      : streetCfg?.villainActionText}
                  </div>
                </div>

                {/* Hero Active Bet Chip Pill Toward Center Pot */}
                {heroStreetBet > 0 && street !== 'showdown' && (
                  <div style={{ display: 'flex', justifyContent: 'center' }}>
                    <motion.div
                      key={`${hand.id}-${street}-hbet-${heroStreetBet}`}
                      initial={
                        prefersReducedMotion ? false : { opacity: 0, y: -12, scale: 0.94 }
                      }
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{
                        duration: prefersReducedMotion ? 0 : 0.22,
                        ease: 'easeOut',
                      }}
                      className="sp-fl-bet-pill"
                      aria-label="Hero Active Street Bet"
                    >
                      <Chip amount={heroStreetBet} size="small" animate={false} />
                      <span>Your Bet: {formatAmount(heroStreetBet)}</span>
                    </motion.div>
                  </div>
                )}

                {/* Hero Club Arena Seat Pod */}
                <div
                  className={`sp-fl-seat-pod ${
                    street !== 'showdown' || handOutcome?.winner === 'hero'
                      ? 'sp-fl-seat-active'
                      : ''
                  } ${foldedOnStreet ? 'sp-fl-seat-dim' : ''}`}
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    padding: '12px 14px',
                    gap: 12,
                    background: 'rgba(6, 16, 31, 0.9)',
                    borderColor: 'rgba(0, 212, 255, 0.55)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div
                        className="sp-fl-avatar-circle"
                        style={{
                          background: 'rgba(0, 212, 255, 0.2)',
                          border: '2px solid #00D4FF',
                          color: '#00D4FF',
                        }}
                      >
                        YOU
                      </div>
                      {hand.heroPos === activeButtonPos && (
                        <DealerButtonPuck dealerButton={arenaTheme?.dealerButton} />
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {hand.hero.map((c) => (
                        <FeltCard
                          key={`${hand.id}-h-${c.rank}${c.suit}`}
                          rank={c.rank}
                          suit={c.suit}
                          size={hand?.isPlo ? 'small' : 'medium'}
                          cardBackUrl={arenaTheme?.cardBackUrl}
                          fourColorDeck={prefs.fourColorDeck}
                          colorBlindHighContrast={colorBlindHighContrast}
                          reducedMotion={prefersReducedMotion}
                        />
                      ))}
                    </div>

                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 15, color: '#00D4FF' }}>
                          HERO ({hand.heroPos})
                        </strong>
                        <button
                          type="button"
                          className="sp-fl-stack-toggle"
                          title="Tap To Toggle Dollars And Big Blinds"
                          onClick={toggleStackUnit}
                        >
                          {formatAmount(heroStack)}
                        </button>
                        {hand?.isPlo && (
                          <span
                            style={{
                              fontSize: 12,
                              fontWeight: 900,
                              padding: '2px 8px',
                              borderRadius: 4,
                              background: 'rgba(250, 204, 21, 0.16)',
                              border: '1px solid rgba(250, 204, 21, 0.55)',
                              color: '#FDE047',
                            }}
                          >
                            Must Use Exactly 2 Hole Cards
                          </span>
                        )}
                        {street !== 'showdown' && (
                          <span
                            style={{
                              fontSize: 12,
                              fontWeight: 800,
                              padding: '2px 8px',
                              borderRadius: 4,
                              background: 'rgba(0, 212, 255, 0.16)',
                              border: '1px solid rgba(0, 212, 255, 0.45)',
                              color: '#00D4FF',
                            }}
                          >
                            Your Turn
                          </span>
                        )}
                      </div>

                      {/* Phase 1 & PLO Live Best-5-Card Evaluator Badge */}
                      {(showPhase1Wheels || hand?.isPlo) && heroEval && (
                        <div
                          style={{
                            marginTop: 6,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '4px 10px',
                            borderRadius: 6,
                            background: 'rgba(74, 222, 128, 0.14)',
                            border: '1px solid rgba(74, 222, 128, 0.45)',
                            color: '#4ADE80',
                            fontSize: 12,
                            fontWeight: 800,
                          }}
                        >
                          <Sparkles size={13} aria-hidden="true" />
                          <span>
                            {hand?.isPlo
                              ? `Legal 2+3 PLO Hand: ${heroEval.label}`
                              : `Current Best Hand: ${heroEval.label}`}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <ChipStack amount={heroStack} maxChips={4} size="small" />
                  </div>
                </div>

                {/* PLO 2-Hole-Card + 3-Board-Card Legal Combo Explainer & 1-Card Illusion Trap Banner */}
                {hand?.isPlo && hand?.ploTwoCardHint && visibleBoard.length >= 3 && (
                  <div
                    role="region"
                    aria-label="PLO Two-Card Legal Hand Explainer"
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: hand.ploTwoCardHint.trapWarning
                        ? 'rgba(248, 113, 113, 0.14)'
                        : 'rgba(6, 16, 31, 0.92)',
                      border: `1px solid ${
                        hand.ploTwoCardHint.trapWarning
                          ? 'rgba(248, 113, 113, 0.55)'
                          : 'rgba(250, 204, 21, 0.45)'
                      }`,
                      fontSize: 12,
                      color: '#F1F5F9',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                      <AlertTriangle
                        size={15}
                        color={hand.ploTwoCardHint.trapWarning ? '#F87171' : '#FACC15'}
                        aria-hidden="true"
                      />
                      <strong style={{ color: hand.ploTwoCardHint.trapWarning ? '#FCA5A5' : '#FDE047' }}>
                        2 Hole Cards ({hand.ploTwoCardHint.holeCardsText}) + 3 Board Cards (
                        {hand.ploTwoCardHint.boardCardsText})
                      </strong>
                    </div>
                    <div style={{ color: '#E2E8F0', lineHeight: 1.45 }}>
                      {hand.ploTwoCardHint.trapWarning || hand.ploTwoCardHint.summary}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Unified Live Math Coaching HUD (Pot Odds %, SPR, IP/OOP, Draw Outs/Equity Across ALL Modes) */}
            {trainingWheelsHelper && (
              <div
                role="region"
                aria-label="Unified Live Math Coaching HUD"
                style={{
                  padding: '10px 14px',
                  borderRadius: 8,
                  background: 'rgba(6, 16, 31, 0.92)',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  fontSize: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Calculator size={16} color="#38BDF8" aria-hidden="true" />
                  <span style={{ fontWeight: 800, color: '#38BDF8' }}>
                    Live Math Coaching HUD
                  </span>
                  <span
                    style={{
                      padding: '2px 7px',
                      borderRadius: 4,
                      background: trainingWheelsHelper.inPosition
                        ? 'rgba(74, 222, 128, 0.16)'
                        : 'rgba(251, 146, 60, 0.16)',
                      border: `1px solid ${
                        trainingWheelsHelper.inPosition
                          ? 'rgba(74, 222, 128, 0.48)'
                          : 'rgba(251, 146, 60, 0.48)'
                      }`,
                      color: trainingWheelsHelper.inPosition ? '#86EFAC' : '#FED7AA',
                      fontWeight: 900,
                    }}
                  >
                    {trainingWheelsHelper.inPosition ? 'IP · In Position' : 'OOP · Out Of Position'}
                  </span>
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 12,
                    color: '#E2E8F0',
                  }}
                >
                  <span>
                    SPR:{' '}
                    <strong style={{ color: '#00D4FF' }}>
                      {trainingWheelsHelper.spr} ({trainingWheelsHelper.sprZoneLabel})
                    </strong>
                  </span>
                  <span>
                    Pot Odds:{' '}
                    <strong style={{ color: '#38BDF8' }}>
                      {trainingWheelsHelper.facingBet
                        ? `${trainingWheelsHelper.reqEquityPct.toFixed(1)}% To Call`
                        : '0% (Free Check)'}
                    </strong>
                  </span>
                  {trainingWheelsHelper.outs > 0 && (
                    <span>
                      Draw Outs:{' '}
                      <strong style={{ color: '#4ADE80' }}>
                        {trainingWheelsHelper.outs} ({trainingWheelsHelper.outsLabel})
                      </strong>
                    </span>
                  )}
                  <span
                    style={{
                      padding: '3px 9px',
                      borderRadius: 6,
                      background: 'rgba(0, 212, 255, 0.14)',
                      border: '1px solid rgba(0, 212, 255, 0.42)',
                      color: '#BAE6FD',
                      fontWeight: 800,
                    }}
                  >
                    {trainingWheelsHelper.guidance}
                    {trainingWheelsHelper.drawEqPct !== null
                      ? ` · Draw Equity Roughly ${trainingWheelsHelper.drawEqPct}%`
                      : ''}
                  </span>
                </div>
              </div>
            )}

            {/* Phase 3 Wheel: Live Pot Odds & Outs HUD */}
            {showPhase3Wheels && street !== 'showdown' && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 8,
                  background: 'var(--sp-surface-2, #1c1c2e)',
                  border: '1px solid rgba(0, 212, 255, 0.45)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  fontSize: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Calculator size={16} color="#00D4FF" aria-hidden="true" />
                  <span style={{ fontWeight: 800, color: '#00D4FF' }}>
                    Live Pot Odds &amp; Outs HUD:
                  </span>
                </div>

                {potOddsHud ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
                    <span>
                      Call <strong>{formatAmount(potOddsHud.callAmt)}</strong> · Break-Even:{' '}
                      <strong style={{ color: '#38BDF8' }}>{pct(potOddsHud.price)}</strong>
                    </span>
                    <span>
                      Clean Outs: <strong style={{ color: '#00D4FF' }}>{potOddsHud.outs}</strong> (
                      {potOddsHud.outsLabel})
                    </span>
                    {potOddsHud.outs > 0 && (
                      <span>
                        Draw Equity:{' '}
                        <strong
                          style={{ color: potOddsHud.isProfitableDraw ? '#4ADE80' : '#F87171' }}
                        >
                          {pct(potOddsHud.drawEq)} (
                          {potOddsHud.isProfitableDraw ? '+EV Call' : '-EV Fold'})
                        </strong>
                      </span>
                    )}
                  </div>
                ) : (
                  <span style={{ color: '#cbd5e1' }}>
                    {outsInfo.outs > 0
                      ? `Live Draw Detected: ${outsInfo.outs} outs (${outsInfo.label}) - facing no bet, consider semi-bluffing or value betting!`
                      : 'No bet to call right now - evaluate whether you are betting for Value or Pot Control.'}
                  </span>
                )}
              </div>
            )}

            {/* Phase 4 Wheel: Bet-Intent Prompt */}
            {showPhase4Wheels && street !== 'showdown' && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 8,
                  background: 'var(--sp-surface-2, #1c1c2e)',
                  border: '1px solid rgba(59, 130, 246, 0.45)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 12, color: '#BFDBFE', fontWeight: 700 }}>
                  Phase 4 Intent Prompt - If You Bet Or Raise, Why Are You Betting?
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setBetIntent('value')}
                    style={{
                      minHeight: 44,
                      padding: '6px 12px',
                      borderRadius: 8,
                      border: `1px solid ${betIntent === 'value' ? '#4ADE80' : '#2f2f44'}`,
                      background: betIntent === 'value' ? 'rgba(74, 222, 128, 0.18)' : '#131321',
                      color: betIntent === 'value' ? '#4ADE80' : '#94a3b8',
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    Betting For Value
                  </button>
                  <button
                    type="button"
                    onClick={() => setBetIntent('bluff')}
                    style={{
                      minHeight: 44,
                      padding: '6px 12px',
                      borderRadius: 8,
                      border: `1px solid ${betIntent === 'bluff' ? '#60A5FA' : '#2f2f44'}`,
                      background: betIntent === 'bluff' ? 'rgba(59, 130, 246, 0.18)' : '#131321',
                      color: betIntent === 'bluff' ? '#60A5FA' : '#94a3b8',
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    Bluff / Semi-Bluff
                  </button>
                </div>
              </div>
            )}

            {/* 1:1 Club Arena Action Dock (Pot-Fraction Presets + Themed Controls) */}
            {street !== 'showdown' && streetCfg && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 8,
                  background: 'rgba(6, 16, 31, 0.92)',
                  border: '1px solid rgba(56, 189, 248, 0.28)',
                }}
              >
                {/* Club Arena Pot-Fraction Quick-Bet Preset Pills (Half-Pot / Pot Cap In PLO) */}
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    marginBottom: 10,
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#94A3B8' }}>
                    {hand?.isPlo && ploMaxWager !== null
                      ? `Pot-Limit Sizing (Max Legal Pot: ${formatAmount(Math.min(heroStack, ploMaxWager))}):`
                      : 'Quick Sizing Presets:'}
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {potFractionPresets.map((preset) => {
                      const selected = activeAggroSize === preset.amount;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => {
                            haptic('light');
                            setCustomBetAmount(preset.amount);
                          }}
                          style={{
                            minHeight: 34,
                            padding: '4px 10px',
                            borderRadius: 6,
                            border: `1px solid ${
                              selected ? '#4ADE80' : 'rgba(148, 163, 184, 0.32)'
                            }`,
                            background: selected
                              ? 'rgba(74, 222, 128, 0.18)'
                              : 'rgba(15, 23, 42, 0.85)',
                            color: selected ? '#86EFAC' : '#CBD5E1',
                            fontSize: 12,
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          {preset.label} ({formatAmount(preset.amount)})
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="sp-fl-actions-row">
                  <button
                    type="button"
                    className="sp-fl-action-btn"
                    onClick={() => handleHeroAction('fold')}
                    style={getArenaButtonStyle('fold')}
                  >
                    <span>{streetCfg.customActionLabels?.fold || 'Fold'}</span>
                    {showPhase1Wheels && (
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: '#F8FAFC',
                          textTransform: 'none',
                          letterSpacing: 'normal',
                        }}
                      >
                        Surrender Hand · Lose $0 More
                      </span>
                    )}
                  </button>

                  {streetCfg.facingBet > 0 ? (
                    <button
                      type="button"
                      className="sp-fl-action-btn"
                      onClick={() => handleHeroAction('call')}
                      style={getArenaButtonStyle('call')}
                    >
                      <span>
                        {streetCfg.customActionLabels?.call ||
                          `Call ${formatAmount(streetCfg.facingBet)}`}
                      </span>
                      {showPhase1Wheels && (
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            color: '#F8FAFC',
                            textTransform: 'none',
                            letterSpacing: 'normal',
                          }}
                        >
                          Match Bet To See Next Card
                        </span>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="sp-fl-action-btn"
                      onClick={() => handleHeroAction('check')}
                      style={getArenaButtonStyle('call')}
                    >
                      <span>{streetCfg.customActionLabels?.call || 'Check'}</span>
                      {showPhase1Wheels && (
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            color: '#F8FAFC',
                            textTransform: 'none',
                            letterSpacing: 'normal',
                          }}
                        >
                          Pass Action Free · Control Pot
                        </span>
                      )}
                    </button>
                  )}

                  {streetCfg.facingBet > 0 ? (
                    <button
                      type="button"
                      className="sp-fl-action-btn"
                      onClick={() => handleHeroAction('raise')}
                      style={getArenaButtonStyle('raise')}
                    >
                      <span>
                        {streetCfg.customActionLabels?.raise ||
                          (hand?.isMttBubble && activeAggroSize >= heroStack
                            ? `All-In Push (${formatAmount(activeAggroSize)})`
                            : `Raise To ${formatAmount(activeAggroSize)}`)}
                      </span>
                      {showPhase1Wheels && (
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            color: '#F8FAFC',
                            textTransform: 'none',
                            letterSpacing: 'normal',
                          }}
                        >
                          Must Be At Least 2x Previous Bet
                        </span>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="sp-fl-action-btn"
                      onClick={() => handleHeroAction('bet')}
                      style={getArenaButtonStyle('raise')}
                    >
                      <span>
                        {streetCfg.customActionLabels?.bet ||
                          `Bet ${formatAmount(activeAggroSize)}`}
                      </span>
                      {showPhase1Wheels && (
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            color: '#F8FAFC',
                            textTransform: 'none',
                            letterSpacing: 'normal',
                          }}
                        >
                          Build Pot For Value Or Bluff
                        </span>
                      )}
                    </button>
                  )}
                </div>

                {/* Keyboard Shortcuts Legend Pill */}
                <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      padding: '4px 10px',
                      borderRadius: 6,
                      background: '#0B1220',
                      border: '1px solid rgba(148, 163, 184, 0.28)',
                      color: '#94A3B8',
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    Keys: F/1 Fold · C/2 Call-Check · R/3 Bet-Raise · Enter Next
                  </span>
                </div>

                {/* Live Coach Feedback Banner Wrapped In InlineLingoHighlighter */}
                {lastFeedback && (!isWheelsOff || isPracticeReplay) && (
                  <div
                    style={{
                      marginTop: 10,
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: lastFeedback.isCorrect
                        ? 'rgba(74, 222, 128, 0.1)'
                        : 'rgba(59, 130, 246, 0.1)',
                      border: `1px solid ${
                        lastFeedback.isCorrect
                          ? 'rgba(74, 222, 128, 0.4)'
                          : 'rgba(59, 130, 246, 0.45)'
                      }`,
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 8,
                      fontSize: 12,
                      lineHeight: 1.5,
                      color: '#e2e8f0',
                    }}
                  >
                    {lastFeedback.isCorrect ? (
                      <CheckCircle2
                        size={16}
                        color="#4ADE80"
                        style={{ flexShrink: 0, marginTop: 2 }}
                        aria-hidden="true"
                      />
                    ) : (
                      <HelpCircle
                        size={16}
                        color="#60A5FA"
                        style={{ flexShrink: 0, marginTop: 2 }}
                        aria-hidden="true"
                      />
                    )}
                    <div style={{ flex: 1 }}>
                      <InlineLingoHighlighter text={lastFeedback.text} />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Showdown / End of Hand Panel */}
            {street === 'showdown' && handOutcome && (
              <div
                style={{
                  padding: 16,
                  borderRadius: 8,
                  background: 'var(--sp-surface-2, #1c1c2e)',
                  border: `1px solid ${
                    handOutcome.winner === 'hero'
                      ? 'rgba(74, 222, 128, 0.5)'
                      : 'rgba(59, 130, 246, 0.5)'
                  }`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                    <strong
                      style={{
                        fontSize: 16,
                        color: handOutcome.winner === 'hero' ? '#4ADE80' : '#60A5FA',
                      }}
                    >
                      {handOutcome.winner === 'hero'
                        ? `You Win ${formatAmount(handOutcome.finalPot)} Pot!`
                        : handOutcome.winner === 'split'
                        ? `Split Pot (${formatAmount(handOutcome.finalPot)})`
                        : `${villain.name} Takes ${formatAmount(handOutcome.finalPot)} Pot`}
                    </strong>
                    {isPracticeReplay && (
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          padding: '3px 8px',
                          borderRadius: 6,
                          background: 'rgba(0, 212, 255, 0.14)',
                          border: '1px solid rgba(0, 212, 255, 0.45)',
                          color: '#00D4FF',
                        }}
                      >
                        Practice Replay
                      </span>
                    )}
                  </div>
                  <span style={{ fontSize: 12, color: '#94a3b8' }}>
                    Your Best 5: <strong style={{ color: '#f8fafc' }}>{handOutcome.heroLabel}</strong>
                    {!handOutcome.reason.includes('folded') && (
                      <>
                        {' '}
                        · {villain.name}:{' '}
                        <strong style={{ color: villain.accent }}>
                          {handOutcome.villainLabel}
                        </strong>
                      </>
                    )}
                  </span>
                </div>

                {/* Jarvis Post-Hand Coaching Feedback */}
                {currentHandDecisions.length > 0 && (
                  <div
                    style={{
                      padding: 12,
                      borderRadius: 8,
                      background: '#06101F',
                      border: `1px solid ${
                        currentHandMistakes.length === 0
                          ? 'rgba(74, 222, 128, 0.35)'
                          : 'rgba(56, 189, 248, 0.45)'
                      }`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                          color: '#00D4FF',
                        }}
                      >
                        {isPracticeReplay ? 'Practice Replay Coaching Recap' : 'Jarvis Hand Coaching'}
                      </span>
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          color: currentHandMistakes.length === 0 ? '#4ADE80' : '#38BDF8',
                        }}
                      >
                        {currentHandMistakes.length === 0
                          ? `Clean +EV Line (${countLabel(currentHandDecisions.length, 'Street')})`
                          : `${countLabel(
                              currentHandMistakes.length,
                              'Suboptimal Decision'
                            )} To Lock In`}
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {currentHandDecisions.map((entry, idx) => (
                        <div
                          key={`${entry.handNumber}-${entry.street}-${idx}`}
                          style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: 8,
                            padding: '8px 10px',
                            borderRadius: 6,
                            background: '#0B1220',
                            border: `1px solid ${
                              entry.isCorrect
                                ? 'rgba(74, 222, 128, 0.28)'
                                : 'rgba(248, 113, 113, 0.38)'
                            }`,
                            fontSize: 12,
                            lineHeight: 1.45,
                            color: '#E2E8F0',
                          }}
                        >
                          {entry.isCorrect ? (
                            <CheckCircle2
                              size={15}
                              color="#4ADE80"
                              style={{ flexShrink: 0, marginTop: 2 }}
                              aria-hidden="true"
                            />
                          ) : (
                            <XCircle
                              size={15}
                              color="#F87171"
                              style={{ flexShrink: 0, marginTop: 2 }}
                              aria-hidden="true"
                            />
                          )}
                          <div>
                            <strong style={{ color: '#F8FAFC' }}>
                              {entry.street.charAt(0).toUpperCase() + entry.street.slice(1)} (
                              {entry.action.toUpperCase()}):{' '}
                            </strong>
                            <span style={{ color: '#CBD5E1' }}>
                              <InlineLingoHighlighter text={entry.feedback} />
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {hand?.icmVerdict && (
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      background: 'rgba(251, 146, 60, 0.12)',
                      border: '1px solid rgba(251, 146, 60, 0.5)',
                      fontSize: 12,
                      lineHeight: 1.5,
                      color: '#FED7AA',
                    }}
                  >
                    <strong style={{ color: '#FB923C' }}>Bubble ICM Verdict: </strong>
                    <InlineLingoHighlighter text={hand.icmVerdict} />
                  </div>
                )}

                {handOutcome.processNote && (
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      background: 'rgba(0, 212, 255, 0.1)',
                      border: '1px solid rgba(0, 212, 255, 0.4)',
                      fontSize: 12,
                      lineHeight: 1.5,
                      color: '#bae6fd',
                    }}
                  >
                    <strong style={{ color: '#00D4FF' }}>Process Over Results: </strong>
                    <InlineLingoHighlighter text={handOutcome.processNote} />
                  </div>
                )}

                {/* Lazy-Loaded Street-By-Street Hand Replay Scrubber Drawer */}
                {streetSnapshots.length > 0 && (
                  <FeltLabReplayScrubber
                    streetSnapshots={streetSnapshots}
                    isOpen={replayScrubberOpen}
                    onToggle={() => setReplayScrubberOpen((prev) => !prev)}
                    activeIdx={replayScrubberIdx}
                    onSelectIdx={setReplayScrubberIdx}
                    villainName={villain.name}
                    formatAmount={formatAmount}
                    cardBackUrl={arenaTheme?.cardBackUrl}
                    fourColorDeck={prefs.fourColorDeck || colorBlindHighContrast}
                  />
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                  <button
                    type="button"
                    className="sp-fl-primary-btn"
                    onClick={() => {
                      setCopiedHandLog(false);
                      setSavedToNotes(false);
                      handleContinueAfterHand();
                    }}
                  >
                    <span>
                      {importedHand
                        ? 'Replay Imported Hand Again'
                        : activeLessonSpot
                        ? 'Continue Full Felt Lab Mode'
                        : isOrbitMode
                        ? handIdx + 1 < matchLength
                          ? `Deal Orbit Hand ${handIdx + 2}/6 (${orbitHands[handIdx + 1]?.heroPos || ''})`
                          : 'View End-Of-Orbit Scorecard'
                        : isEndlessTier
                        ? 'Next Procedural Hand'
                        : handIdx + 1 < matchLength
                        ? `Deal Hand ${handIdx + 2} Of ${matchLength}`
                        : 'View Jarvis Coaching Scorecard'}
                    </span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={handleReplayCurrentHand}
                    style={{
                      minHeight: 44,
                      padding: '0 14px',
                      borderRadius: 6,
                      border:
                        currentHandMistakes.length > 0
                          ? '1px solid #00D4FF'
                          : '1px solid rgba(56, 189, 248, 0.45)',
                      background:
                        currentHandMistakes.length > 0
                          ? 'rgba(0, 212, 255, 0.16)'
                          : 'rgba(56, 189, 248, 0.1)',
                      color: currentHandMistakes.length > 0 ? '#00D4FF' : '#BAE6FD',
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>Replay This Hand</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const summaryText = buildHandSummaryText();
                      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                        navigator.clipboard
                          .writeText(summaryText)
                          .then(() => setCopiedHandLog(true))
                          .catch(() => {});
                      } else {
                        setCopiedHandLog(true);
                      }
                    }}
                    style={{
                      minHeight: 44,
                      padding: '0 14px',
                      borderRadius: 6,
                      border: copiedHandLog
                        ? '1px solid #4ADE80'
                        : '1px solid rgba(56, 189, 248, 0.38)',
                      background: copiedHandLog
                        ? 'rgba(74, 222, 128, 0.14)'
                        : 'rgba(56, 189, 248, 0.1)',
                      color: copiedHandLog ? '#86EFAC' : '#BAE6FD',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Copy size={14} aria-hidden="true" />
                    <span>{copiedHandLog ? '15-Sec Log Copied!' : 'Copy 15-Sec Hand Log'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleAnalyzeInPersonalAssistant}
                    style={{
                      minHeight: 44,
                      padding: '0 14px',
                      borderRadius: 6,
                      border: '1px solid rgba(0, 212, 255, 0.5)',
                      background: 'rgba(0, 212, 255, 0.14)',
                      color: '#E0F2FE',
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Compass size={14} color="#00D4FF" aria-hidden="true" />
                    <span>Analyze In Personal Assistant</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveToSessionNotes}
                    disabled={savedToNotes}
                    style={{
                      minHeight: 44,
                      padding: '0 14px',
                      borderRadius: 6,
                      border: savedToNotes
                        ? '1px solid #4ADE80'
                        : '1px solid rgba(0, 212, 255, 0.45)',
                      background: savedToNotes
                        ? 'rgba(74, 222, 128, 0.16)'
                        : 'rgba(0, 212, 255, 0.12)',
                      color: savedToNotes ? '#86EFAC' : '#00D4FF',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: savedToNotes ? 'default' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <BookmarkCheck size={14} aria-hidden="true" />
                    <span>{savedToNotes ? 'Saved To Session Notes' : 'Save To Session Notes'}</span>
                  </button>

                  {savedToNotes && (
                    <Link
                      href="/hub/training/session-notes"
                      style={{
                        minHeight: 44,
                        padding: '0 14px',
                        borderRadius: 6,
                        border: '1px solid rgba(74, 222, 128, 0.45)',
                        background: 'rgba(74, 222, 128, 0.12)',
                        color: '#86EFAC',
                        fontSize: 12,
                        fontWeight: 700,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <span>View Session Notes</span>
                      <ChevronRight size={14} aria-hidden="true" />
                    </Link>
                  )}

                  <Link
                    href="/hub/training/hand-history-upload"
                    style={{
                      minHeight: 44,
                      padding: '0 14px',
                      borderRadius: 6,
                      border: '1px solid rgba(148,163,184,0.28)',
                      background: 'rgba(255,255,255,0.04)',
                      color: '#E2E8F0',
                      fontSize: 12,
                      fontWeight: 700,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <FileText size={14} aria-hidden="true" />
                    <span>Open Hand History Analyzer</span>
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}

        {/* POST-MATCH JARVIS COACHING SCORECARD */}
        {matchFinished && (
          <div
            style={{
              padding: 20,
              borderRadius: 8,
              background: 'var(--sp-surface-2, #1c1c2e)',
              border: '1px solid rgba(0, 212, 255, 0.45)',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            {championBadgeAwarded && (
              <div
                role="status"
                style={{
                  padding: 16,
                  borderRadius: 8,
                  background:
                    'linear-gradient(135deg, rgba(0, 212, 255, 0.16), rgba(74, 222, 128, 0.16))',
                  border: '1px solid #4ADE80',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 8,
                      background: 'rgba(74, 222, 128, 0.2)',
                      border: '1px solid #4ADE80',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Trophy size={22} color="#4ADE80" aria-hidden="true" />
                  </div>
                  <div>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        letterSpacing: '0.06em',
                        color: '#00D4FF',
                      }}
                    >
                      Tier 5 Graduation Mastery Verified
                    </div>
                    <div style={{ fontSize: 17, fontWeight: 900, color: '#F8FAFC' }}>
                      Felt Lab Champion Badge Unlocked
                    </div>
                  </div>
                </div>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    padding: '6px 10px',
                    borderRadius: 6,
                    background: 'rgba(6, 16, 31, 0.72)',
                    border: '1px solid rgba(74, 222, 128, 0.5)',
                    color: '#86EFAC',
                  }}
                >
                  {championBadgeAwarded.badgeName || 'Felt Lab Champion'}
                </span>
              </div>
            )}

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  {isOrbitMode ? (
                    <RefreshCw size={20} color="#00D4FF" aria-hidden="true" />
                  ) : (
                    <Award size={20} color="#38BDF8" aria-hidden="true" />
                  )}
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 800,
                      color: isOrbitMode ? '#00D4FF' : '#38BDF8',
                      textTransform: 'uppercase',
                    }}
                  >
                    {isOrbitMode
                      ? 'End-Of-Orbit Scorecard · Full 6-Seat Rotation'
                      : 'Jarvis Post-Match Coaching Scorecard'}
                  </span>
                </div>
                <h4 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: '#f8fafc' }}>
                  Decision Quality: {scorecardStats.pctScore}% ({scorecardStats.correct} /{' '}
                  {scorecardStats.total} +EV Choices)
                </h4>
              </div>

              <div
                style={{
                  padding: '8px 14px',
                  borderRadius: 8,
                  background: 'rgba(10, 10, 10, 0.55)',
                  border: '1px solid var(--sp-border, #2f2f44)',
                  textAlign: 'right',
                }}
              >
                <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                  {isOrbitMode ? 'Orbit Net Result ($ / BB)' : 'Final Play Credits'}
                </div>
                {isOrbitMode ? (
                  <div
                    style={{
                      fontSize: 18,
                      fontWeight: 900,
                      color: orbitScorecard.netDollars >= 0 ? '#4ADE80' : '#F87171',
                    }}
                  >
                    {orbitScorecard.netDollars >= 0 ? '+' : '-'}$
                    {Math.abs(orbitScorecard.netDollars)} ({orbitScorecard.netBb >= 0 ? '+' : ''}
                    {orbitScorecard.netBb} BB)
                  </div>
                ) : (
                  <div
                    style={{
                      fontSize: 18,
                      fontWeight: 900,
                      color: heroStack >= STARTING_STACK ? '#4ADE80' : '#60A5FA',
                    }}
                  >
                    ${heroStack} ({heroStack >= STARTING_STACK ? '+' : ''}$
                    {heroStack - STARTING_STACK})
                  </div>
                )}
              </div>
            </div>

            {/* End-Of-Orbit 6-Seat Breakdown & Best/Worst Seat */}
            {isOrbitMode && (
              <div
                role="region"
                aria-label="6-Seat Orbit Rotation Summary"
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background: '#06101F',
                  border: '1px solid rgba(0, 212, 255, 0.42)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      color: '#00D4FF',
                    }}
                  >
                    6-Seat Rotation Breakdown (BTN To SB)
                  </span>
                  <span style={{ fontSize: 12, color: '#CBD5E1', fontWeight: 700 }}>
                    Ending Carryover Stack: ${heroStack}
                    {orbitAutoRebuyCount > 0
                      ? ` · Auto-Topped Up ${orbitAutoRebuyCount}x`
                      : ''}
                  </span>
                </div>

                {(orbitScorecard.bestSeat || orbitScorecard.worstSeat) && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    {orbitScorecard.bestSeat && (
                      <div
                        style={{
                          flex: '1 1 220px',
                          padding: '10px 12px',
                          borderRadius: 6,
                          background: 'rgba(74, 222, 128, 0.1)',
                          border: '1px solid rgba(74, 222, 128, 0.45)',
                        }}
                      >
                        <div
                          style={{
                            fontSize: 12,
                            fontWeight: 800,
                            color: '#86EFAC',
                            textTransform: 'uppercase',
                          }}
                        >
                          Best Seat
                        </div>
                        <div style={{ fontSize: 15, fontWeight: 900, color: '#F8FAFC', marginTop: 2 }}>
                          {orbitScorecard.bestSeat.heroPos} · {orbitScorecard.bestSeat.accuracyPct}%
                          Accuracy ({orbitScorecard.bestSeat.netDelta >= 0 ? '+' : '-'}$
                          {Math.abs(orbitScorecard.bestSeat.netDelta)})
                        </div>
                      </div>
                    )}
                    {orbitScorecard.worstSeat && (
                      <div
                        style={{
                          flex: '1 1 220px',
                          padding: '10px 12px',
                          borderRadius: 6,
                          background: 'rgba(248, 113, 113, 0.1)',
                          border: '1px solid rgba(248, 113, 113, 0.42)',
                        }}
                      >
                        <div
                          style={{
                            fontSize: 12,
                            fontWeight: 800,
                            color: '#FCA5A5',
                            textTransform: 'uppercase',
                          }}
                        >
                          Needs Focus Seat
                        </div>
                        <div style={{ fontSize: 15, fontWeight: 900, color: '#F8FAFC', marginTop: 2 }}>
                          {orbitScorecard.worstSeat.heroPos} · {orbitScorecard.worstSeat.accuracyPct}%
                          Accuracy ({orbitScorecard.worstSeat.netDelta >= 0 ? '+' : '-'}$
                          {Math.abs(orbitScorecard.worstSeat.netDelta)})
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="sp-fl-orbit-grid">
                  {ORBIT_SEAT_ORDER.map((seatCode, idx) => {
                    const row = orbitScorecard.seatRows.find((r) => r.orbitIndex === idx + 1);
                    const delta = row ? row.netDelta : 0;
                    const acc = row ? row.accuracyPct : 0;
                    return (
                      <div
                        key={seatCode}
                        style={{
                          padding: '10px 8px',
                          borderRadius: 6,
                          background: '#0B1220',
                          border: `1px solid ${
                            delta >= 0 ? 'rgba(74, 222, 128, 0.38)' : 'rgba(248, 113, 113, 0.35)'
                          }`,
                          textAlign: 'center',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                        }}
                      >
                        <span style={{ fontSize: 12, fontWeight: 900, color: '#00D4FF' }}>
                          #{idx + 1} {seatCode}
                        </span>
                        <span
                          style={{
                            fontSize: 14,
                            fontWeight: 900,
                            color: delta >= 0 ? '#4ADE80' : '#F87171',
                          }}
                        >
                          {delta >= 0 ? '+' : '-'}${Math.abs(delta)}
                        </span>
                        <span style={{ fontSize: 12, color: '#CBD5E1', fontWeight: 700 }}>
                          {acc}% +EV
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Street-By-Street Accuracy Breakdown */}
            <div
              style={{
                padding: 14,
                borderRadius: 8,
                background: '#06101F',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                }}
              >
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    color: '#00D4FF',
                  }}
                >
                  Street-By-Street Accuracy Breakdown
                </span>
                <span style={{ fontSize: 12, color: '#94A3B8' }}>
                  Spot Which Street Needs Practice
                </span>
              </div>
              <div className="sp-fl-street-grid" aria-label="Street-By-Street Accuracy Breakdown">
                {scorecardStats.streetBreakdown.map((st) => {
                  const accent =
                    st.pct === null
                      ? '#94A3B8'
                      : st.pct >= 80
                      ? '#4ADE80'
                      : st.pct >= 50
                      ? '#38BDF8'
                      : '#F87171';
                  const borderTint =
                    st.pct === null
                      ? 'rgba(148, 163, 184, 0.25)'
                      : st.pct >= 80
                      ? 'rgba(74, 222, 128, 0.45)'
                      : st.pct >= 50
                      ? 'rgba(56, 189, 248, 0.45)'
                      : 'rgba(248, 113, 113, 0.45)';
                  return (
                    <div
                      key={st.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 6,
                        background: '#0B1220',
                        border: `1px solid ${borderTint}`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          color: '#CBD5E1',
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                        }}
                      >
                        {st.label}
                      </span>
                      <span style={{ fontSize: 15, fontWeight: 900, color: accent }}>
                        {st.total > 0 ? `${st.correct}/${st.total} (${st.pct}%)` : '0/0 (-)'}
                      </span>
                      <div
                        style={{
                          height: 6,
                          borderRadius: 4,
                          background: 'rgba(148, 163, 184, 0.16)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            height: '100%',
                            width: `${st.pct !== null ? st.pct : 0}%`,
                            background: accent,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Process Over Results Banner */}
            <div
              style={{
                padding: 14,
                borderRadius: 8,
                background: 'rgba(74, 222, 128, 0.1)',
                border: '1px solid rgba(74, 222, 128, 0.4)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                fontSize: 13,
                lineHeight: 1.55,
                color: '#dcfce7',
              }}
            >
              <Scale size={20} color="#4ADE80" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              <div>
                <strong style={{ color: '#4ADE80' }}>Process Over Results Grade: </strong>
                {scorecardStats.badBeatHandsCorrect > 0
                  ? `You made ${scorecardStats.badBeatHandsCorrect} strong +EV decision(s) even when a 2-outer bad beat hit on the river! Winning players judge every hand by decision EV, never by short-term river luck.`
                  : 'Jarvis grades every street strictly on Expected Value (+EV) decision quality - celebrating disciplined folds, accurate pot-odds calls, and relentless value bets regardless of short-term card variance.'}
              </div>
            </div>

            {/* Decision-by-Decision Coaching Audit */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                maxHeight: 300,
                overflowY: 'auto',
                paddingRight: 4,
              }}
            >
              {decisionLog.map((item, i) => (
                <div
                  key={`${item.handNumber}-${item.street}-${i}`}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'rgba(10, 10, 10, 0.5)',
                    border: `1px solid ${
                      item.isCorrect ? 'rgba(74, 222, 128, 0.3)' : 'rgba(248, 113, 113, 0.35)'
                    }`,
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    fontSize: 12,
                  }}
                >
                  {item.isCorrect ? (
                    <CheckCircle2
                      size={16}
                      color="#4ADE80"
                      style={{ flexShrink: 0, marginTop: 2 }}
                      aria-hidden="true"
                    />
                  ) : (
                    <XCircle
                      size={16}
                      color="#F87171"
                      style={{ flexShrink: 0, marginTop: 2 }}
                      aria-hidden="true"
                    />
                  )}
                  <div>
                    <div style={{ fontWeight: 800, color: '#f1f5f9', marginBottom: 2 }}>
                      Hand {item.handNumber} · {item.street.toUpperCase()} · Action:{' '}
                      {item.action.toUpperCase()}
                    </div>
                    <div style={{ color: '#cbd5e1', lineHeight: 1.45 }}>{item.feedback}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Club Arena Graduation CTA */}
            <div
              style={{
                padding: '14px 16px',
                borderRadius: 8,
                background:
                  'linear-gradient(135deg, rgba(0, 212, 255, 0.12), rgba(74, 222, 128, 0.12))',
                border: '1px solid rgba(74, 222, 128, 0.42)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Users size={18} color="#4ADE80" aria-hidden="true" />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 800, color: '#F8FAFC' }}>
                    Ready For Real Opponents? Play Free Play-Credit Tables In Club Arena
                  </div>
                  <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>
                    Take Your Felt Lab Habits To Live 6-Max And Heads-Up Social Tables Using Free
                    Play Credits.
                  </div>
                </div>
              </div>
              <Link
                href="/hub/club-arena"
                style={{
                  minHeight: 44,
                  padding: '0 16px',
                  borderRadius: 8,
                  background: '#4ADE80',
                  color: '#06101F',
                  fontWeight: 800,
                  fontSize: 13,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  whiteSpace: 'nowrap',
                }}
              >
                <span>Open Club Arena</span>
                <ChevronRight size={15} aria-hidden="true" />
              </Link>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {variantMode && activeVariantMeta ? (
                <>
                  <button
                    type="button"
                    className="sp-fl-primary-btn"
                    onClick={() => startVariantMode(variantMode)}
                  >
                    <RotateCcw size={16} aria-hidden="true" />
                    <span>Replay {activeVariantMeta.shortLabel}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => resetTableForTier(tier)}
                    style={{
                      minHeight: 46,
                      borderRadius: 8,
                      border: '1px solid rgba(56, 189, 248, 0.5)',
                      background: 'rgba(56, 189, 248, 0.14)',
                      color: '#38BDF8',
                      fontWeight: 800,
                      fontSize: 14,
                      padding: '10px 16px',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <span>Return To 6-Max Tiers</span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </>
              ) : isOrbitMode ? (
                <>
                  <button
                    type="button"
                    className="sp-fl-primary-btn"
                    onClick={() => startOrbitMode()}
                  >
                    <RefreshCw size={16} aria-hidden="true" />
                    <span>Play Another Orbit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => resetTableForTier(6)}
                    style={{
                      minHeight: 46,
                      borderRadius: 8,
                      border: '1px solid rgba(56, 189, 248, 0.5)',
                      background: 'rgba(56, 189, 248, 0.14)',
                      color: '#38BDF8',
                      fontWeight: 800,
                      fontSize: 14,
                      padding: '10px 16px',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <span>Enter Tier 6 Endless Arena</span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="sp-fl-primary-btn"
                    onClick={() => resetTableForTier(tier)}
                  >
                    <RotateCcw size={16} aria-hidden="true" />
                    <span>Replay {activeTierMeta.name}</span>
                  </button>
                  {tier < 6 && (
                    <button
                      type="button"
                      onClick={() => resetTableForTier(tier + 1)}
                      style={{
                        minHeight: 46,
                        borderRadius: 8,
                        border: '1px solid rgba(56, 189, 248, 0.5)',
                        background: 'rgba(56, 189, 248, 0.14)',
                        color: '#38BDF8',
                        fontWeight: 800,
                        fontSize: 14,
                        padding: '10px 16px',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <span>
                        {tier === 5
                          ? 'Enter Tier 6 Endless Arena'
                          : `Advance To Phase ${tier + 1}`}
                      </span>
                      <ChevronRight size={16} aria-hidden="true" />
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Lazy-Loaded Hand History Paste & Club Arena Sample Import Modal */}
      {importModalOpen && (
        <FeltLabHandImportModal
          isOpen={importModalOpen}
          onClose={() => setImportModalOpen(false)}
          onLoadHand={handleLoadImportedHand}
          cardBackUrl={arenaTheme?.cardBackUrl}
          fourColorDeck={prefs.fourColorDeck || colorBlindHighContrast}
        />
      )}
    </div>
  );
}
