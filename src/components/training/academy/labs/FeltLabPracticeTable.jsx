import referenceStyles from '../AcademyReference.module.css';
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
  MessageSquare,
  HelpCircle,
  Scale,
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
} from 'lucide-react';
import SandboxPokerTable from '../../../sandbox/SandboxPokerTable';
import { preflopContributions, feltWagerLimits } from '../../../../lib/academy/feltWagers.mjs';
import { hasOpenModalDialog } from '../../../../lib/academy/readerShortcuts.mjs';
import { pct } from '../../../../lib/learn/pokerMath';
import { copyLabText } from './labClipboard.mjs';
import { bestFiveRanks, splitFeltPot } from './feltLabResults.mjs';
import { feltDraw, feltCallGuide, potFractionTotal } from './feltLabDraws.mjs';
import { authedFetch, getAccessToken } from '../../../../lib/authUtils';
import {
  useAcademyPrefs,
  resolveAcademyDeckStyle,
  recordGuestFeltLabHand,
} from '../../../../lib/academy/academyPrefs';
import { trainingSounds } from '../../../../utils/trainingSounds';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';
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
  PRACTICE_PACKS,
  getPracticePack,
  getPracticePackHands,
  isPracticePackId,
  resolveLessonFeltSpot,
  packOpening,
  packWagerLimits,
  packOthersLiveAt,
  packOthersMatching,
  resolvePackShowdown,
  evaluateBestPloHand,
  describePloCardsUsed,
  packStartStreet,
} from './feltLabPracticePacks';
import {
  getPhasePracticePack,
  isPhasePracticePackId,
  phasePracticePackIdFor,
} from './phasePracticePackMeta';

// The end-of-phase sessions' scripted hands and their review load only when a
// session opens, so the Felt Lab page does not ship 80 hands to everyone.
const PhasePracticeReview = dynamic(() => import('../PhasePracticeReview'), { ssr: false });
let phasePracticeHandsModule = null;
function loadPhasePracticeHands() {
  return import('./phasePracticePacks').then((mod) => {
    phasePracticeHandsModule = mod;
    return mod;
  });
}

const FeltLabReplayScrubber = dynamic(() => import('./FeltLabReplayScrubber'), {
  ssr: false,
});
const FeltLabScoutDrawer = dynamic(() => import('./FeltLabScoutDrawer'), {
  ssr: false,
});
const FeltLabThemePicker = dynamic(() => import('./FeltLabThemePicker'), {
  ssr: false,
});
const JarvisBeginnerTutor = dynamic(() => import('../JarvisBeginnerTutor'), {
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
      label: `${VAL_NAME[hi]}-${VAL_NAME[lo]} (${suited})`,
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
    const kickers = best.score.slice(2).map(value => VAL_NAME[value]).join('-');
    if (isPocketPair && best.pairVal > boardVals[0]) {
      best.label = `Overpair, ${VAL_PLURAL[best.pairVal]}`;
    } else if (best.pairVal === boardVals[0] && heroVals.includes(best.pairVal)) {
      best.label = `Top Pair, ${VAL_PLURAL[best.pairVal]} - ${kickers} Kickers`;
    } else if (best.pairVal === boardVals[1] && heroVals.includes(best.pairVal)) {
      best.label = `Second Pair, ${VAL_PLURAL[best.pairVal]} - ${kickers} Kickers`;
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
      label: maxSuit === boardCards.length ? 'Monotone' : 'Flush Possible',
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
  if (connectedCount >= 2 || maxSuit === 2) {
    return {
      label: boardCards.length === 5 ? 'Connected Ranks or Shared Suits' : 'Wet / Dynamic',
      color: '#60A5FA',
      note: 'Multiple straight and/or flush draws present - protect strong hands.',
    };
  }
  return {
    label: 'Dry / Static',
    color: '#00D4FF',
    note: 'Few connected ranks and no two cards of one suit.',
  };
}

function resultLabel(evaluation, folded) {
  if (folded || [4, 6, 8, 9].includes(evaluation.category)) return evaluation.label;
  const handName = evaluation.label.split(' - ')[0];
  return `${handName} (${bestFiveRanks(evaluation.score)})`;
}

function countLabel(n, singular, plural) {
  return `${n} ${Math.abs(n) === 1 ? singular : plural || `${singular}s`}`;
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
const SIX_MAX_SEATS = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];

// Chips already in when a hand starts. Practice pack hands state their own blinds, antes and stacks.
// Felt Lab packs plus the end-of-phase practice sessions share one table.
function getAnyPracticePack(id) {
  return getPracticePack(id) || getPhasePracticePack(id);
}

function getAnyPracticePackHands(id, startHandId = null) {
  if (isPhasePracticePackId(id)) return phasePracticeHandsModule ? phasePracticeHandsModule.getPhasePracticeHands(id) : [];
  return getPracticePackHands(id, startHandId);
}

function openingChips(hand) {
  if (hand.pack) return packOpening(hand);
  return preflopContributions(hand);
}

// Omaha hands must use exactly two hole cards, so they need their own evaluator.
function evaluateHandFor(hand, holeCards, boardCards) {
  return hand.variant === 'plo'
    ? evaluateBestPloHand(holeCards, boardCards)
    : evaluateBestHand(holeCards, boardCards);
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
  initialPack = null,
  initialSpot = null,
  initialSession = null,
  onComplete,
  courseContext,
}) {
  const router = useRouter();
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [prefs, updatePrefs] = useAcademyPrefs();
  const activeDeckStyle = resolveAcademyDeckStyle(prefs);
  const arenaTheme = useClubArenaTableTheme('NLH');
  const clampedInit = Math.min(6, Math.max(1, Number(initialTier) || 1));
  const [tier, setTier] = useState(clampedInit);
  const [isOrbitMode, setIsOrbitMode] = useState(false);
  const [packId, setPackId] = useState(null);
  const [packStartHandId, setPackStartHandId] = useState(null);
  const [packSpotNote, setPackSpotNote] = useState('');
  const [extraInvested, setExtraInvested] = useState({});
  const appliedDeepLinkRef = useRef('');
  const [orbitSeedOffset, setOrbitSeedOffset] = useState(0);
  const [orbitAutoRebuyCount, setOrbitAutoRebuyCount] = useState(0);
  const [orbitAutoRebuyNote, setOrbitAutoRebuyNote] = useState(null);
  const [orbitHandResults, setOrbitHandResults] = useState([]);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const [trainingWheelsHelperOn, setTrainingWheelsHelperOn] = useState(clampedInit <= 2);
  const [stackUnit, setStackUnit] = useState('chips');
  const [endlessSeedOffset, setEndlessSeedOffset] = useState(0);
  const [endlessHandsCompleted, setEndlessHandsCompleted] = useState(0);
  const [endlessSavedCount, setEndlessSavedCount] = useState(0);
  const [endlessSaving, setEndlessSaving] = useState(false);
  const [customBetAmount, setCustomBetAmount] = useState(null);
  const [heroStreetBet, setHeroStreetBet] = useState(0);
  const [streetSnapshots, setStreetSnapshots] = useState([]);
  const [replayScrubberOpen, setReplayScrubberOpen] = useState(false);
  const [replayScrubberIdx, setReplayScrubberIdx] = useState(0);
  const [coachWhyOpen, setCoachWhyOpen] = useState(false);
  const [coachWhyAutoKey, setCoachWhyAutoKey] = useState(null);
  const soundTimersRef = useRef([]);
  const prevInitialTierRef = useRef(clampedInit);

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
  const [firstDeal] = useState(() => clampedInit === 6 ? generateProceduralTier6Hand(1, 0) : CURATED_HANDS[0]);
  const initialBets = preflopContributions(firstDeal);
  const [liveOpponentBet, setLiveOpponentBet] = useState(0);
  const [pot, setPot] = useState(firstDeal.streets.preflop.pot);
  const [heroStack, setHeroStack] = useState(STARTING_STACK - initialBets.hero);
  const [villainStack, setVillainStack] = useState(STARTING_STACK - initialBets.villainPosted);
  const [handStartStacks, setHandStartStacks] = useState({
    hero: STARTING_STACK - initialBets.hero,
    villain: STARTING_STACK - initialBets.villainPosted,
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
  const [copiedSummary, setCopiedSummary] = useState(null);
  const copiedHandLog = handOutcome && copiedSummary?.outcome === handOutcome && copiedSummary.copied;
  const [savedToNotes, setSavedToNotes] = useState(false);
  const [championBadgeAwarded, setChampionBadgeAwarded] = useState(null);

  const orbitHands = useMemo(() => buildFullOrbitHands(orbitSeedOffset), [orbitSeedOffset]);
  const activePack = getAnyPracticePack(packId);
  const isPackMode = Boolean(activePack);
  // End-of-phase practice sessions (Phases 1 to 4): twenty scripted hands and a review.
  const isPhaseSession = isPhasePracticePackId(packId);
  const packHands = useMemo(
    () => getAnyPracticePackHands(packId, packStartHandId),
    [packId, packStartHandId]
  );
  const isEndlessTier = !isOrbitMode && !isPackMode && tier === 6;
  const matchLength = isPackMode
    ? packHands.length
    : isOrbitMode
    ? orbitHands.length
    : tier === 5
    ? 10
    : 5;

  const hand = useMemo(() => {
    if (isPackMode) {
      return packHands[handIdx % packHands.length];
    }
    if (isOrbitMode) {
      return orbitHands[handIdx % orbitHands.length];
    }
    if (isEndlessTier) {
      return generateProceduralTier6Hand(handIdx + 1, endlessSeedOffset);
    }
    return CURATED_HANDS[handIdx % CURATED_HANDS.length];
  }, [isPackMode, packHands, isOrbitMode, orbitHands, isEndlessTier, handIdx, endlessSeedOffset]);

  const activeBigBlind = hand.bigBlind || BIG_BLIND;
  const handStartingStack = hand.startingStack || STARTING_STACK;
  const liveExtras = packOthersLiveAt(hand, street);
  const isPushOrFold = Boolean(hand.pack && street === 'preflop' && hand.streets.preflop?.pushOrFold);
  const isFacingAllIn = Boolean(isPushOrFold && hand.streets.preflop?.facingAllIn);

  const activeButtonPos = hand.buttonPos || 'BTN';

  const villain = AI_PERSONAS[hand.villainId] || AI_PERSONAS.sam;
  const inspectedPlayer = inspectedArchetype ? AI_PERSONAS[inspectedArchetype] || null : null;
  const streetCfg = street !== 'showdown' ? hand.streets[street] : null;
  const preflopBets = openingChips(hand);
  const posted = street === 'preflop' ? preflopBets.hero : (streetCfg?.heroPosted || 0);
  const opponentBet = street === 'preflop' ? preflopBets.opponent : posted + liveOpponentBet;
  const wager = hand.pack
    ? packWagerLimits({ hand, heroStack, villainStack, posted, opponentBet, pot, preflop: street === 'preflop' })
    : feltWagerLimits({ heroStack, villainStack, posted, opponentBet, villainPosted: street === 'preflop' ? preflopBets.villainPosted : opponentBet, preflop: street === 'preflop' });
  const arenaControls = arenaTheme?.actionControls || null;

  const formatAmount = useCallback(
    (dollars) => {
      const safe = Math.max(0, Number(dollars) || 0);
      if (stackUnit === 'bb') {
        const bbVal = safe / activeBigBlind;
        return `${Number.isInteger(bbVal) ? bbVal : bbVal.toFixed(1)} BB`;
      }
      return `${safe} ${safe === 1 ? 'chip' : 'chips'}`;
    },
    [stackUnit, activeBigBlind]
  );

  const toggleStackUnit = useCallback(() => {
    setStackUnit((prev) => (prev === 'chips' ? 'bb' : 'chips'));
  }, []);

  const toggleInspectArchetype = (archetypeId) => {
    if (!archetypeId || !AI_PERSONAS[archetypeId]) return;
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
    () => evaluateHandFor(hand, hand.hero, visibleBoard),
    [hand, visibleBoard]
  );
  const ploCardsUsedText = hand.variant === 'plo' ? describePloCardsUsed(heroEval) : '';

  const boardTexture = useMemo(() => classifyBoardTexture(visibleBoard), [visibleBoard]);

  const outsInfo = useMemo(
    () =>
      hand.pack
        ? { outs: 0, label: 'Practice pack hand' }
        : feltDraw(hand.hero, visibleBoard, heroEval.category),
    [hand, visibleBoard, heroEval]
  );

  // The displayed pot already includes the bet. A price applies on every
  // street, while the chance of hitting a draw only applies before the river.
  const guide = feltCallGuide(street, wager.call, pot, outsInfo.outs);
  const helperVisible = !isOrbitMode && !isPackMode && tier <= 2 && trainingWheelsHelperOn && streetCfg;
  const callGuide = (
    <div style={{ display: 'grid', gap: 6 }} data-felt-price={guide.call}>
      <span>
        Pot <strong>{formatAmount(pot)}</strong> · {guide.call > 0
          ? <>Call <strong>{formatAmount(guide.call)}</strong> · Price <strong>{pct(guide.price)}</strong></>
          : 'You can check for free.'}
      </span>
      {guide.call > 0 && (
        <span>The Price Is The Call Divided By The Pot After Calling. Later Bets Can Change Your Total Cost.</span>
      )}
      {guide.hit !== null && (
        <span>
          {outsInfo.label} · {outsInfo.outs} Possible Improvements · {pct(guide.hit)} On The Next Card.
          {' '}Hitting One Can Still Leave You Behind.
        </span>
      )}
    </div>
  );

  const defaultAggroSize = useMemo(() => {
    if (!streetCfg) return 8;
    return streetCfg.facingBet > 0
      ? streetCfg.raiseSize || streetCfg.facingBet * 3
      : streetCfg.betSize || 8;
  }, [streetCfg]);

  const clampSize = (amount) => Math.min(wager.maximum, Math.max(wager.minimum, Math.round(amount)));
  const activeAggroSize = isPushOrFold
    ? wager.maximum
    : clampSize(customBetAmount ?? defaultAggroSize);
  const heroPush = isPushOrFold && activeAggroSize === heroStack + posted;
  const isPotLimitCapped = wager.potLimitMax != null && wager.maximum === wager.potLimitMax;
  const potFractionPresets = [
    { id: '33', label: '33%', amount: potFractionTotal(pot, posted, wager, 1 / 3) },
    { id: '50', label: '50%', amount: potFractionTotal(pot, posted, wager, 0.5) },
    { id: '75', label: '75%', amount: potFractionTotal(pot, posted, wager, 0.75) },
    { id: 'pot', label: 'Pot', amount: potFractionTotal(pot, posted, wager, 1) },
    { id: 'allin', label: isPotLimitCapped ? 'Pot Limit Max' : wager.maximum === heroStack + posted ? 'All-In' : 'Effective Stack', amount: wager.maximum },
  ];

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

  const [saveNotice, setSaveNotice] = useState('');
  const savingEndlessRef = useRef(false);
  const savePracticeRun = useCallback(async (run, completed) => {
    const payload = { ...run, metadata: { ...courseContext, ...run.metadata, completed } };
    let saveStatus = 'guest';
    let progress = null;
    if (getAccessToken()) {
      try {
        const response = await authedFetch('/api/training/academy/lab-run', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = response.ok ? await response.json() : null;
        if (!data?.success || !data.run?.id) throw new Error('Practice run was not confirmed');
        saveStatus = 'saved';
        progress = data.progress;
        if (data.badgeAwarded) setChampionBadgeAwarded(data.badgeAwarded);
      } catch {
        saveStatus = 'failed';
      }
    }
    setSaveNotice(saveStatus === 'failed' ? 'We Could Not Confirm Your Practice Results Were Saved.' :
      saveStatus === 'guest' ? 'Sign In To Save Your Practice Results.' : 'Practice Results Saved.');
    if (!courseContext) {
      recordAcademyFunnelEvent({
        eventType: 'lab_complete', labId: run.labId, phaseId: run.mode, result: `${run.accuracyPct}pct`,
      });
    }
    onComplete?.({ ...payload, saveStatus, progress, completed });
    return saveStatus;
  }, [courseContext, onComplete]);

  const endlessReceipt = useRef(null);
  const persistEndlessTier6Session = useCallback(
    async (handsCount, logSnapshot, finalHeroStack) => {
      if (handsCount <= endlessSavedCount || savingEndlessRef.current) return;
      savingEndlessRef.current = true;
      setEndlessSaving(true);
      const { totalDecisions, decisionsCorrect, pctScore, runBestStreak } =
        computeStreakStats(logSnapshot);
      try {
        if (endlessReceipt.current?.hands !== handsCount) {
          endlessReceipt.current = { hands: handsCount, id: crypto.randomUUID() };
        }
        const status = await savePracticeRun({
          clientRunId: endlessReceipt.current.id,
          labId: 'felt-lab', mode: 'endless_tier6', tier: null,
          correctCount: decisionsCorrect, totalCount: totalDecisions,
          accuracyPct: pctScore, bestStreak: runBestStreak,
          metadata: { tier: 6, handsPlayed: handsCount, finalStack: finalHeroStack },
        }, false);
        if (status === 'saved') setEndlessSavedCount(handsCount);
      } finally {
        savingEndlessRef.current = false;
        setEndlessSaving(false);
      }
    },
    [computeStreakStats, endlessSavedCount, savePracticeRun]
  );

  const resetTableForTier = useCallback(
    (nextTier, options = {}) => {
      endlessReceipt.current = null;
      const nextSeed = nextTier === 6 ? endlessSeedOffset + 1 : endlessSeedOffset;
      const firstHand =
        nextTier === 6
          ? generateProceduralTier6Hand(1, nextSeed)
          : CURATED_HANDS[0];
      if (nextTier === 6) {
        setEndlessSeedOffset(nextSeed);
      }
      setIsOrbitMode(false);
      setPackId(null);
      setPackStartHandId(null);
      setPackSpotNote('');
      setExtraInvested({});
      setOrbitAutoRebuyCount(0);
      setOrbitAutoRebuyNote(null);
      setOrbitHandResults([]);
      setTier(nextTier);
      setTrainingWheelsHelperOn(nextTier <= 2);
      setHandIdx(0);
      setStreet('preflop');
      setFoldedOnStreet(null);
      setPot(firstHand.streets.preflop.pot);
      const opening = preflopContributions(firstHand);
      setHeroStack(STARTING_STACK - opening.hero);
      setVillainStack(STARTING_STACK - opening.villainPosted);
      setHandStartStacks({ hero: STARTING_STACK - opening.hero, villain: STARTING_STACK - opening.villainPosted, preBlindHero: STARTING_STACK });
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
      setSaveNotice('');
      setMatchFinished(false);
      setCompletionFired(false);
      setCopiedSummary(null);
      setSavedToNotes(false);
      setChampionBadgeAwarded(null);
      setEndlessHandsCompleted(0);
      setEndlessSavedCount(0);
      if (!options.silent) {
        playCue('deal');
      }
    },
    [endlessSeedOffset, playCue]
  );

  const startOrbitMode = useCallback(
    (options = {}) => {
      const nextSeed = orbitSeedOffset + 1;
      const nextOrbitHands = buildFullOrbitHands(nextSeed);
      const firstHand = nextOrbitHands[0];
      const heroBlind = firstHand?.blindsPosted?.heroBlind || 0;
      const villainBlind = preflopContributions(firstHand).villainPosted;
      const startHero = Math.max(0, STARTING_STACK - heroBlind);
      const startVillain = Math.max(0, STARTING_STACK - villainBlind);

      setOrbitSeedOffset(nextSeed);
      setIsOrbitMode(true);
      setPackId(null);
      setPackStartHandId(null);
      setPackSpotNote('');
      setExtraInvested({});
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
      setSaveNotice('');
      setMatchFinished(false);
      setCompletionFired(false);
      setCopiedSummary(null);
      setSavedToNotes(false);
      setChampionBadgeAwarded(null);
      if (!options.silent) {
        playCue('deal');
      }
    },
    [orbitSeedOffset, playCue]
  );

  const startPack = useCallback(
    (nextPackId, options = {}) => {
      if (!isPracticePackId(nextPackId) && !isPhasePracticePackId(nextPackId)) return;
      const nextHands = getAnyPracticePackHands(nextPackId, options.startHandId || null);
      const firstHand = nextHands[0];
      if (!firstHand) return;
      const opening = packOpening(firstHand);
      endlessReceipt.current = null;
      setPackId(nextPackId);
      setPackStartHandId(options.startHandId || null);
      setPackSpotNote(options.note || '');
      setExtraInvested({});
      setIsOrbitMode(false);
      setOrbitAutoRebuyCount(0);
      setOrbitAutoRebuyNote(null);
      setOrbitHandResults([]);
      setTrainingWheelsHelperOn(false);
      setStackUnit(firstHand.tournament ? 'bb' : 'chips');
      setHandIdx(0);
      setStreet(packStartStreet(firstHand));
      setLiveOpponentBet(packStartStreet(firstHand) === 'preflop' ? 0 : opening.opponent);
      setFoldedOnStreet(null);
      setPot(opening.pot);
      setHeroStack(opening.heroStack);
      setVillainStack(opening.villainStack);
      setHandStartStacks({
        hero: opening.heroStack,
        villain: opening.villainStack,
        preBlindHero: opening.startingStack,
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
      setSaveNotice('');
      setMatchFinished(false);
      setCompletionFired(false);
      setCopiedSummary(null);
      setSavedToNotes(false);
      setChampionBadgeAwarded(null);
      setEndlessHandsCompleted(0);
      setEndlessSavedCount(0);
      if (!options.silent) {
        playCue('deal');
      }
    },
    [playCue]
  );

  const selectGuidedHands = useCallback(() => {
    setStackUnit('chips');
    resetTableForTier(tier);
  }, [resetTableForTier, tier]);

  // Deep links: ?spot=<lessonId> opens the matching pack hand, ?pack=<id> opens a pack.
  // Clearing both back to null resets back to Guided Hands; unknown initial values keep Guided Hands.
  useEffect(() => {
    const sessionPackId = phasePracticePackIdFor(String(initialSession || '').replace(/^phase-/, ''));
    const linkKey = `${initialPack || ''}|${initialSpot || ''}|${sessionPackId || ''}`;
    if (linkKey === appliedDeepLinkRef.current) return;
    const prevKey = appliedDeepLinkRef.current;
    appliedDeepLinkRef.current = linkKey;
    const spot = initialSpot ? resolveLessonFeltSpot(initialSpot) : null;
    if (sessionPackId) {
      loadPhasePracticeHands().then(() => {
        if (appliedDeepLinkRef.current === linkKey) startPack(sessionPackId, { silent: true });
      }).catch(() => {});
    } else if (spot) {
      startPack(spot.packId, { silent: true, startHandId: spot.handId, note: spot.note });
    } else if (isPracticePackId(initialPack)) {
      startPack(initialPack, { silent: true });
    } else if (!initialPack && !initialSpot && prevKey && prevKey !== '||') {
      setStackUnit('chips');
      resetTableForTier(tier, { silent: true });
    }
  }, [initialPack, initialSpot, initialSession, startPack, resetTableForTier, tier]);

  useEffect(() => {
    const next = Math.min(6, Math.max(1, Number(initialTier) || 1));
    if (next !== prevInitialTierRef.current) {
      prevInitialTierRef.current = next;
      resetTableForTier(next, { silent: true });
    }
  }, [initialTier, resetTableForTier]);

  const loadHandAt = (nextIdx, nextStacksOverride = null) => {
    const nextHand = isPackMode
      ? packHands[nextIdx % packHands.length]
      : isOrbitMode
      ? orbitHands[nextIdx % orbitHands.length]
      : isEndlessTier
      ? generateProceduralTier6Hand(nextIdx + 1, endlessSeedOffset)
      : CURATED_HANDS[nextIdx % CURATED_HANDS.length];

    let startHero;
    let startVillain;
    let preBlindHero;
    let nextStartStreet = 'preflop';
    let nextPot = nextHand.streets.preflop?.pot;

    if (isPackMode) {
      // Each pack hand is its own scripted spot, so stacks start fresh every hand.
      const opening = packOpening(nextHand);
      startHero = opening.heroStack;
      startVillain = opening.villainStack;
      preBlindHero = opening.startingStack;
      setHeroStack(startHero);
      setVillainStack(startVillain);
      nextStartStreet = packStartStreet(nextHand);
      nextPot = opening.pot;
      setLiveOpponentBet(nextStartStreet === 'preflop' ? 0 : opening.opponent);
    } else if (isOrbitMode) {
      const carryHero = nextStacksOverride ? nextStacksOverride.hero : heroStack;
      if (carryHero < 10) {
        preBlindHero = STARTING_STACK;
        setOrbitAutoRebuyCount((prev) => prev + 1);
        setOrbitAutoRebuyNote('Auto-Topped Up To 200 chips');
      } else {
        preBlindHero = carryHero;
        setOrbitAutoRebuyNote(null);
      }
      const heroBlind = nextHand?.blindsPosted?.heroBlind || 0;
      startHero = Math.max(0, preBlindHero - heroBlind);

      const carryVillain = nextStacksOverride ? nextStacksOverride.villain : villainStack;
      const preBlindVillain = carryVillain < 10 ? STARTING_STACK : carryVillain;
      const villainBlind = preflopContributions(nextHand).villainPosted;
      startVillain = Math.max(0, preBlindVillain - villainBlind);

      setHeroStack(startHero);
      setVillainStack(startVillain);
    } else {
      startHero = nextStacksOverride
        ? nextStacksOverride.hero < BIG_BLIND * 10
          ? STARTING_STACK
          : nextStacksOverride.hero
        : heroStack;
      startVillain = nextStacksOverride
        ? nextStacksOverride.villain < BIG_BLIND * 10
          ? STARTING_STACK
          : nextStacksOverride.villain
        : villainStack;
      preBlindHero = startHero;
      const opening = preflopContributions(nextHand);
      startHero -= opening.hero;
      startVillain -= opening.villainPosted;
      setHeroStack(startHero);
      setVillainStack(startVillain);
    }

    setHandStartStacks({ hero: startHero, villain: startVillain, preBlindHero });
    setExtraInvested({});
    setScoredEndStacks(null);
    setIsPracticeReplay(false);
    setReplayDecisionLog([]);
    setHandIdx(nextIdx);
    setStreet(nextStartStreet);
    setFoldedOnStreet(null);
    setPot(nextPot);
    setBetIntent('value');
    setCustomBetAmount(null);
    setHeroStreetBet(0);
    setStreetSnapshots([]);
    setReplayScrubberOpen(false);
    setReplayScrubberIdx(0);
    setLastFeedback(null);
    setHandOutcome(null);
    setCopiedSummary(null);
    setSavedToNotes(false);
    playCue('deal');
  };

  const handleReplayCurrentHand = () => {
    setIsPracticeReplay(true);
    const replayStreet = hand.pack ? packStartStreet(hand) : 'preflop';
    setStreet(replayStreet);
    setFoldedOnStreet(null);
    setPot(hand.pack ? packOpening(hand).pot : hand.streets.preflop.pot);
    if (replayStreet !== 'preflop') setLiveOpponentBet(packOpening(hand).opponent);
    setHeroStack(handStartStacks.hero);
    setVillainStack(handStartStacks.villain);
    setExtraInvested({});
    setBetIntent('value');
    setCustomBetAmount(null);
    setHeroStreetBet(0);
    setStreetSnapshots([]);
    setReplayScrubberOpen(false);
    setReplayScrubberIdx(0);
    setLastFeedback(null);
    setHandOutcome(null);
    setReplayDecisionLog([]);
    setCopiedSummary(null);
    setSavedToNotes(false);
    playCue('deal');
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
    setPot(finalPot);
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
    const hFinal = evaluateHandFor(hand, hand.hero, dealtBoard);
    const vFinal = evaluateHandFor(hand, hand.villain, dealtBoard);
    // Extra opponents who stayed to the end show their cards and are evaluated too.
    const showdownExtras = hand.pack && !winnerOverride ? packOthersLiveAt(hand, 'showdown') : [];
    let winner = winnerOverride;
    let splitWinners = ['hero', 'villain'];
    if (!winner && hand.pack) {
      const packShowdown = resolvePackShowdown(hand, dealtBoard);
      winner = packShowdown.winner;
      splitWinners = packShowdown.winners;
    } else if (!winner) {
      const cmp = compareScoreVectors(hFinal.score, vFinal.score);
      winner = cmp > 0 ? 'hero' : cmp < 0 ? 'villain' : 'split';
    }

    // Do not award a pot when the remaining players have not acted yet.
    const heroFolded = Boolean(foldStreet && winner === 'villain');
    const seats = hand.seats || SIX_MAX_SEATS;
    const seatsBehind = seats.indexOf(hand.heroPos) < seats.length - 1;
    const actionMayContinue = heroFolded && (liveExtras.length > 0 ||
      (foldStreet === 'preflop' && (seatsBehind || preflopBets.villainPosted === 0)));
    let endHero = prePotHeroStack;
    let endVillain = prePotVillainStack;
    if (winner === 'hero') {
      endHero += finalPot;
    } else if (winner === 'villain') {
      if (!actionMayContinue) endVillain += finalPot;
    } else if (winner === 'split') {
      const shares = splitFeltPot(finalPot, splitWinners, hand);
      endHero += shares.hero || 0;
      endVillain += shares.villain || 0;
    }
    const winnerName =
      winner === 'hero' || winner === 'split'
        ? null
        : winner === 'villain'
        ? villain.name
        : AI_PERSONAS[winner]?.name || villain.name;

    setHeroStack(endHero);
    setVillainStack(endVillain);

    const showdownSnapshot = {
      street: 'showdown',
      label: foldStreet ? 'Hand Ended' : 'Showdown',
      board: dealtBoard,
      pot: finalPot,
      heroStack: endHero,
      villainStack: endVillain,
      action:
        winner === 'hero'
          ? 'Hero Wins Pot'
          : winner === 'split'
          ? 'Split Pot'
          : heroFolded
          ? 'You Folded'
          : `${winnerName} Wins`,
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
      } else {
        void import('../../../../lib/meta/activation')
          .then((m) => m.reportMetaActivation({
            eventName: 'FirstHandPlayed',
            userId: 'felt_lab',
            customData: { source: 'poker_academy_felt_lab' },
          }))
          .catch(() => {});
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

    setHandOutcome({
      winner,
      reason,
      finalPot,
      heroLabel: resultLabel(hFinal, foldStreet),
      villainLabel: resultLabel(vFinal, foldStreet),
      processNote: hand.processOverResultsNote,
      isReplay: isPracticeReplay,
      winnerName,
      heroFolded,
      actionMayContinue,
      extraHands: showdownExtras.map((other) => ({
        id: other.id,
        name: AI_PERSONAS[other.id]?.name || other.id,
        accent: AI_PERSONAS[other.id]?.accent || '#CBD5E1',
        label: resultLabel(evaluateHandFor(hand, other.cards, dealtBoard), foldStreet),
      })),
      ploCardsUsed: hand.variant === 'plo' ? describePloCardsUsed(hFinal) : '',
    });
  };

  const handleHeroAction = (actionType) => {
    if (!streetCfg || street === 'showdown') return;

    if (['bet', 'raise'].includes(actionType) && !wager.canRaise) return;
    // Push or fold spots offer two choices only: fold or push, or fold or call when facing an all-in.
    if (isPushOrFold && (isFacingAllIn ? actionType !== 'fold' && actionType !== 'call' : actionType !== 'fold' && actionType !== 'raise')) return;
    const isGoodAction = streetCfg.goodActions.includes(actionType);
    const intentMismatch =
      !isOrbitMode &&
      !isPackMode &&
      tier === 4 &&
      (actionType === 'bet' || actionType === 'raise') &&
      streetCfg.goodIntent &&
      betIntent !== streetCfg.goodIntent;

    const isCorrect = isGoodAction && !intentMismatch;
    const prevHandDecisions = isPracticeReplay ? replayDecisionLog : decisionLog.filter((d) => d.handNumber === handIdx + 1);
    const handWasCorrect = isCorrect && prevHandDecisions.every((d) => d.isCorrect);

    playCue('chipClick');
    if (tier < 5 || tier === 6 || isOrbitMode || isPackMode || isPracticeReplay) {
      playCue(isCorrect ? 'correct' : 'incorrect', 85);
    }

    let feedbackText = isGoodAction ? streetCfg.feedbackGood : streetCfg.feedbackBad;
    if (isGoodAction && intentMismatch) {
      feedbackText = `Right action. Check your intent. Here you are betting for ${
        streetCfg.goodIntent === 'value'
          ? 'VALUE (getting called by worse)'
          : 'a BLUFF / SEMI-BLUFF (trying to make better hands fold)'
      }.`;
    }

    const actionAmt =
      actionType === 'call'
        ? wager.call
        : actionType === 'bet' || actionType === 'raise'
        ? activeAggroSize
        : 0;

    const logEntry = {
      handNumber: handIdx + 1,
      handId: hand.id,
      lessonId: streetCfg.lessonId || null,
      handTitle: hand.title,
      street,
      action: street === 'preflop' && actionType === 'bet' ? 'raise' : actionType,
      amount: actionAmt,
      isCorrect,
      feedback: feedbackText,
    };

    const nextDecisionLog = isPracticeReplay ? decisionLog : [...decisionLog, logEntry];
    if (isPracticeReplay) {
      setReplayDecisionLog((prev) => [...prev, logEntry]);
      setLastFeedback({ isCorrect, text: feedbackText });
    } else {
      setDecisionLog(nextDecisionLog);
      if (tier !== 5 || isOrbitMode || isPackMode) {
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
    // Chips the main opponent already has in on this street.
    const villainStreetPosted = street === 'preflop' ? preflopBets.villainPosted : opponentBet;

    if (actionType === 'call') {
      const amt = wager.call;
      nextHeroStack = Math.max(0, nextHeroStack - amt);
      nextPot += amt;
      // A pack opponent who has not matched the bet yet (for example a caller behind you) matches it now.
      const villainOwes = Math.min(nextVillainStack, Math.max(0, opponentBet - villainStreetPosted));
      nextVillainStack -= villainOwes;
      nextPot += villainOwes;
    } else if (actionType === 'bet' || actionType === 'raise') {
      const amt = activeAggroSize - posted;
      nextHeroStack = Math.max(0, nextHeroStack - amt);
      nextPot += amt;
      setHeroStreetBet(activeAggroSize);
    }

    const streetSnapshot = {
      street,
      label: STREET_LABELS[street] || street,
      board: currentStreetBoard,
      pot: nextPot,
      heroStack: nextHeroStack,
      villainStack: nextVillainStack,
      action: logEntry.action.toUpperCase(),
      actionAmount: actionAmt,
      isCorrect,
      coachNote: feedbackText,
    };
    const nextSnapshots = [...streetSnapshots, streetSnapshot];
    setStreetSnapshots(nextSnapshots);

    if (actionType === 'fold') {
      // In a pack hand other players may still be in, so the chips stay in the pot.
      const unresolved = liveExtras.length > 0 || (street === 'preflop' && hand.pack);
      const uncalled = unresolved ? 0 : Math.max(0, villainStreetPosted - posted);
      finishHandToShowdown(
        nextPot - uncalled,
        `You folded ${street === 'preflop' ? 'before the flop' : `on the ${street}`}.`,
        'villain',
        nextHeroStack,
        nextVillainStack + uncalled,
        handWasCorrect,
        street,
        nextSnapshots,
        nextDecisionLog
      );
      return;
    }

    if (actionType === 'bet' || actionType === 'raise') {
      if (streetCfg.villainResponseOnAggro === 'fold') {
        const uncalled = activeAggroSize - opponentBet;
        setPot(nextPot - uncalled);
        finishHandToShowdown(
          nextPot - uncalled,
          `${villain.name} folded to your ${logEntry.action} ${street === 'preflop' ? 'before the flop' : 'on the ' + street}.`,
          'hero',
          nextHeroStack + uncalled,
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
        Math.max(0, actionAmt - villainStreetPosted)
      );
      nextVillainStack = Math.max(0, nextVillainStack - villainCall);
      nextPot += villainCall;
    }

    // Multiway pots: every extra opponent who stays in matches the bet this street closed at.
    if (hand.others?.length) {
      const closedAt =
        actionType === 'bet' || actionType === 'raise'
          ? actionAmt
          : actionType === 'call' || street === 'preflop'
          ? opponentBet
          : 0;
      const matched = packOthersMatching(
        hand,
        street,
        closedAt,
        nextHeroStack === 0 || nextVillainStack === 0
      );
      if (matched.total > 0) {
        nextPot += matched.total;
        setExtraInvested((prev) => {
          const next = { ...prev };
          Object.entries(matched.perId).forEach(([id, chips]) => {
            next[id] = (next[id] || 0) + chips;
          });
          return next;
        });
      }
    }

    if (nextHeroStack === 0 || nextVillainStack === 0) {
      setPot(nextPot);
      finishHandToShowdown(nextPot, 'All-in. The remaining shared cards are dealt without another bet.', null,
        nextHeroStack, nextVillainStack, handWasCorrect, null, nextSnapshots, nextDecisionLog);
      return;
    }

    // Advance street
    const curPos = STREET_ORDER.indexOf(street);
    if (curPos < STREET_ORDER.length - 1 && hand.streets[STREET_ORDER[curPos + 1]]) {
      const nextStreet = STREET_ORDER[curPos + 1];
      const nextStreetCfg = hand.streets[nextStreet];
      const vBet = Math.min(nextHeroStack, nextVillainStack, hand.variant === 'plo' ? nextPot : Infinity, nextStreetCfg?.facingBet || 0);
      setLiveOpponentBet(vBet);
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
    } else {
      setPot(nextPot);
      finishHandToShowdown(
        nextPot,
        'Compare the best five cards for each player. Equal hands split the pot.',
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
    const authoritativeStacks = scoredEndStacks || { hero: heroStack, villain: villainStack };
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

        const metadata = { handsPlayed: matchLength, finalStack: authoritativeStacks.hero };
        if (isOrbitMode) {
          const netDollars = orbitHandResults.reduce((sum, result) => sum + result.netDelta, 0);
          Object.assign(metadata, {
            netDollars, netBb: Number((netDollars / BIG_BLIND).toFixed(1)),
            autoRebuyCount: orbitAutoRebuyCount, seatsCompleted: orbitHandResults.map((result) => result.heroPos),
          });
        }
        if (isPackMode) {
          Object.assign(metadata, { pack: packId, firstHandId: packHands[0]?.id || null });
          delete metadata.finalStack;
        }
        void savePracticeRun({
          labId: isOrbitMode ? 'felt-lab-orbit' : 'felt-lab',
          mode: isPackMode ? `pack_${packId}` : isOrbitMode ? 'full_orbit' : `tier_${tier}`,
          tier: isOrbitMode || isPackMode ? null : tier,
          correctCount: decisionsCorrect, totalCount: totalDecisions,
          accuracyPct: pctScore, bestStreak: runBestStreak, metadata,
        }, true);
      }
    } else {
      loadHandAt(handIdx + 1, authoritativeStacks);
    }
  };

  const formatCardListText = (cards) =>
    (cards || []).map((c) => (typeof c === 'string' ? c : `${c.rank}${c.suit}`)).join(' ');

  const runLabel = isPackMode ? `${activePack.title} Pack` : isOrbitMode ? 'Six-Hand Orbit' : `Tier ${tier} - 1/2 Blinds 6-Max`;
  const runShortLabel = isPackMode || isOrbitMode ? runLabel : `Tier ${tier}`;
  const boardText = formatCardListText(visibleBoard) || 'No board cards dealt';
  const outcomeText = handOutcome?.heroFolded ? 'You folded'
    : handOutcome?.winner === 'hero' ? 'You won'
    : handOutcome?.winner === 'split' ? 'Split pot' : `${handOutcome?.winnerName} won`;

  const buildHandSummaryText = () => {
    if (!handOutcome) return '';
    return [
      `[Smarter.Poker 15-Sec Hand Log] Felt Lab ${runLabel}`,
      `Seat: Hero (${hand.heroPos || 'BTN'}) vs ${villain.name} (${villain.style})`,
      `Hero Hand: ${formatCardListText(hand.hero)} | Board: ${boardText}`,
      `${handOutcome.actionMayContinue ? 'Pot at fold' : 'Final pot'}: ${countLabel(handOutcome.finalPot, 'chip')} | Result: ${outcomeText} | Hand: ${handOutcome.heroLabel}`,
      `Coach Note: ${handOutcome.processNote || handOutcome.reason}`,
    ].join('\n');
  };

  const handleAnalyzeInPersonalAssistant = () => {
    if (!handOutcome) return;
    const summaryText = buildHandSummaryText();
    const payload = {
      source: 'academy_felt_lab',
      tier: isPackMode ? null : tier,
      pack: packId,
      handTitle: hand.title,
      heroPosition: hand.heroPos || 'BTN',
      villainName: villain.name,
      villainStyle: villain.style,
      heroCards: formatCardListText(hand.hero),
      boardCards: boardText,
      finalPot: handOutcome.finalPot,
      heroLabel: handOutcome.heroLabel,
      coachNote: handOutcome.processNote || handOutcome.reason,
      summaryText,
      createdAt: new Date().toISOString(),
    };
    try {
      window.sessionStorage.setItem(PA_PREFILL_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      setSaveNotice('Could not send this hand to the assistant. Copy the hand log to keep it.');
      return;
    }
    router.push('/hub/personal-assistant/review');
  };

  const handleSaveToSessionNotes = () => {
    if (!handOutcome) return;
    const heroCardsText = formatCardListText(hand.hero);
    const handDecisions = currentHandDecisions;
    const handCorrect = handDecisions.filter((d) => d.isCorrect).length;
    const handPct =
      handDecisions.length > 0
        ? Math.round((handCorrect / handDecisions.length) * 100)
        : scorecardStats.pctScore;

    const wentWell =
      handOutcome.winner === 'hero'
        ? `Felt Lab ${runShortLabel} (${hand.title}): Won a pot of ${handOutcome.finalPot} chips with ${handOutcome.heroLabel} (${heroCardsText}) vs ${villain.name}.`
        : `Felt Lab ${runShortLabel} (${hand.title}): Practiced decision discipline (${heroCardsText}) vs ${villain.name} (${villain.style}).`;
    const toImprove = handOutcome.processNote || handOutcome.reason;
    const freeText = buildHandSummaryText();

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
      if (!Array.isArray(existing)) throw new Error('Invalid notes');
      updated = [newNote, ...existing];
      if (typeof window !== 'undefined') {
        localStorage.setItem('session-notes', JSON.stringify(updated));
      }
    } catch {
      setSaveNotice('Could not save on this device. Copy the hand log to keep your notes.');
      return;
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
      }).then(response => {
        if (!response.ok) setSaveNotice('Saved on this device. Account sync was not confirmed.');
      }).catch(() => setSaveNotice('Saved on this device. Account sync was not confirmed.'));
    }

    setSavedToNotes(true);
  };

  const scorecardStats = useMemo(() => {
    const total = decisionLog.length;
    const correct = decisionLog.filter((d) => d.isCorrect).length;
    const pctScore = total > 0 ? Math.round((correct / total) * 100) : 0;
    const streetBreakdown = STREET_ORDER.map((st) => {
      const entries = decisionLog.filter((d) => (d.street || 'preflop') === st);
      const stCorrect = entries.filter((d) => d.isCorrect).length;
      const stTotal = entries.length;
      const stPct = stTotal > 0 ? Math.round((stCorrect / stTotal) * 100) : null;
      const label = st.charAt(0).toUpperCase() + st.slice(1);
      return { id: st, label, correct: stCorrect, total: stTotal, pct: stPct };
    });
    return { total, correct, pctScore, streetBreakdown };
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
    if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (hasOpenModalDialog()) return;
    if (e.key === 'Enter' && e.target?.closest?.('a, button, summary')) return;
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
        setCopiedSummary(null);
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

  const showPhase1Wheels = !isOrbitMode && !isPackMode && tier === 1;
  const showPhase2Wheels = !isOrbitMode && !isPackMode && tier === 2;
  const showPhase3Wheels = !isOrbitMode && !isPackMode && tier === 3;
  const showPhase4Wheels = !isOrbitMode && !isPackMode && tier === 4;
  const isWheelsOff = !isOrbitMode && !isPackMode && tier === 5;

  const seatRing = useMemo(() => {
    const seats = hand.seats || SIX_MAX_SEATS;
    const extras = hand.others || [];
    const remainingAiIds = AI_PLAYER_ORDER.filter(
      (id) => id !== villain.id && !extras.some((other) => other.id === id)
    );
    let nextAiCursor = 0;

    return seats.map((seat) => {
      if (seat === hand.heroPos) {
        return {
          seat,
          label: 'YOU',
          initials: 'YOU',
          isHero: true,
          isVillain: false,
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
          isOpen: false,
          aiId: villain.id,
          accent: villain.accent,
          stack: villainStack,
        };
      }
      const extra = extras.find((other) => other.pos === seat);
      if (extra) {
        const persona = AI_PERSONAS[extra.id];
        return {
          seat,
          label: persona.name,
          initials: persona.initials || 'AI',
          isHero: false,
          isVillain: false,
          isExtra: true,
          extraId: extra.id,
          isOpen: false,
          aiId: extra.id,
          accent: persona.accent,
          stack: Math.max(
            0,
            (extra.stack || handStartingStack) - (extra.preflopBet || 0) - (extraInvested[extra.id] || 0)
          ),
        };
      }
      // The blinds belong to their actual seats, even when neither is the
      // opponent who stays in the hand. Later seats have yet to act preflop.
      const aiId = remainingAiIds[nextAiCursor++] || null;
      const ai = aiId ? AI_PERSONAS[aiId] : null;
      const blindPosted = seat === 'SB' ? hand.blinds?.sb ?? 1
        : seat === 'BB' ? hand.blinds?.bb ?? 2
        : seat === hand.blinds?.straddle?.seat ? hand.blinds.straddle.amount : 0;
      const antePaid = seat === 'BB' ? hand.blinds?.ante || 0 : 0;
      return {
        seat, label: ai ? ai.name : seat, initials: ai?.initials || seat,
        isHero: false, isVillain: false, isOpen: false, isBystander: true,
        actsAfterHero: seats.indexOf(seat) > seats.indexOf(hand.heroPos),
        blindPosted, aiId, accent: ai?.accent || '#64748B',
        stack: (hand.stacks?.[seat] ?? handStartingStack) - blindPosted - antePaid,
      };
    });
  }, [hand, handStartingStack, extraInvested, villain, heroStack, villainStack]);

  // Arrange 5 non-hero seats clockwise around the arena oval for 1:1 6-max visual layout
  const opponentSeatsOrdered = useMemo(() => {
    const heroSeatIndex = seatRing.findIndex((s) => s.isHero);
    const ordered = [];
    for (let offset = 1; offset < seatRing.length; offset += 1) {
      ordered.push(seatRing[(heroSeatIndex + offset) % seatRing.length]);
    }
    return ordered;
  }, [seatRing]);

  const tableAmount = (chips) => stackUnit === 'bb' ? chips / activeBigBlind : chips;
  const opponentKey = `villain_${opponentSeatsOrdered.findIndex((seat) => seat.isVillain)}`;
  const opponentFolded = Boolean(foldedOnStreet && handOutcome?.winner === 'hero');
  const cardsForArena = (cards) => cards.map(({ rank, suit }) => rank + suit);
  // Extra live opponents (multiway pots): who still holds cards right now.
  const extrasStillIn = opponentFolded
    ? []
    : street === 'showdown'
    ? packOthersLiveAt(hand, foldedOnStreet || 'showdown')
    : liveExtras;
  const extraIsIn = (extraId) => extrasStillIn.some((other) => other.id === extraId);
  const arenaSeats = opponentSeatsOrdered.map((seat) => ({
    position: seat.seat,
    displayName: seat.label,
    isOpen: seat.isOpen,
    folded: seat.isExtra
      ? !extraIsIn(seat.extraId)
      : seat.isBystander
      ? !(street === 'preflop' && seat.actsAfterHero)
      : !seat.isVillain || opponentFolded,
    stack: tableAmount(seat.stack),
    archetype: {
      name: seat.isVillain
        ? villain.style
        : seat.isExtra
        ? AI_PERSONAS[seat.extraId].style
        : seat.seat,
    },
  }));
  const arenaShowdownCards = { [opponentKey]: cardsForArena(hand.villain) };
  const arenaStreetBets = {
    hero: tableAmount(posted || heroStreetBet),
    [opponentKey]: tableAmount(
      streetCfg ? (street === 'preflop' ? preflopBets.villainPosted : opponentBet) : 0
    ),
  };
  opponentSeatsOrdered.forEach((seat, seatIdx) => {
    if (seat.isBystander && street === 'preflop' && seat.blindPosted > 0) {
      arenaStreetBets[`villain_${seatIdx}`] = tableAmount(seat.blindPosted);
    }
    if (!seat.isExtra || !extraIsIn(seat.extraId)) return;
    const extra = hand.others.find((other) => other.id === seat.extraId);
    arenaShowdownCards[`villain_${seatIdx}`] = cardsForArena(extra.cards);
    arenaStreetBets[`villain_${seatIdx}`] = tableAmount(
      street === 'preflop' ? extra.preflopBet || 0 : 0
    );
  });
  const tournamentInfo = hand.tournament
    ? `${hand.tournament.playersLeft} Left, ${hand.tournament.paidPlaces} Paid`
    : '';

  const activeTierMeta = isPackMode
    ? {
        tier: 'pack',
        name: activePack.shortLabel,
        title: activePack.title,
        summary: activePack.summary,
      }
    : isOrbitMode
    ? {
        tier: 'orbit',
        name: 'Orbit Mode',
        title: '6-Max Rotating Orbit (BTN -> SB)',
        summary:
          'Play 6 consecutive hands rotating clockwise through BTN, CO, HJ, UTG, BB, and SB with carryover stack and automatic blinds of 1 and 2 chips.',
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
        : 'linear-gradient(180deg, #38bdf8 0%, #0369a1 100%)';
    const parsedRadius = Number.parseInt(String(arenaControls?.radius || '8'), 10);
    const clampedRadius = Number.isFinite(parsedRadius)
      ? Math.min(8, Math.max(4, parsedRadius))
      : 8;
    return {
      background: overlay && paint ? `${overlay}, ${paint}` : paint || fallbackBg,
      border: arenaControls?.border || '1px solid rgba(255, 255, 255, 0.22)',
      boxShadow: arenaControls?.inset || 'inset 0 1px rgba(255, 255, 255, 0.3)',
      letterSpacing: arenaControls?.letterSpacing || '0.04em',
      borderRadius: `${clampedRadius}px`,
      color: '#F8FAFC',
    };
  };

  return (
    <div className={`sp-fl-root ${referenceStyles.reference}`} data-felt-pack={packId || 'guided'} data-academy-hand={`${isPackMode ? `Pack ${packId}` : `Level ${tier}`} · ${isPackMode ? 'Practice Pack' : isOrbitMode ? 'Orbit' : isEndlessTier ? 'Endless' : 'Curated'} · Hand ${hand.id} (#${handIdx + 1}) · ${matchFinished ? 'Scorecard' : street}\nYour cards: ${formatCardListText(hand.hero)} · Shared cards: ${formatCardListText(visibleBoard) || 'none'} · Pot: ${pot} · Stack: ${heroStack} · Facing: ${streetCfg?.facingBet || 0}`}>
      <style
        dangerouslySetInnerHTML={{
          __html: `
        .sp-fl-root {
          --table-seat-label: clamp(.875rem, 3.9vw, 1.0625rem);
          --table-stack-label: clamp(.9375rem, 4.2vw, 1.125rem);
          font-size: var(--academy-copy);
          width: 100%;
          max-width: 1020px;
          margin: 0 auto;
          color: var(--sp-text-primary, #f1f5f9);
          font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          box-sizing: border-box;
        }
        .sp-fl-extra summary { min-height:44px; align-content:center; cursor:pointer; font-weight:700; color:#b9e1fc; }
        .sp-fl-extra summary:focus-visible { outline:2px solid #7cd7ff; }
        .sp-fl-settings { margin-bottom:6px; }
        .sp-fl-decision-layout { display:grid; grid-template-columns:minmax(0, 400px) minmax(0, 1fr); gap:clamp(14px,3vw,32px); }
        .sp-fl-decisions { min-width:0; align-self:center; display:grid; gap:12px; }
        .sp-fl-decisions h2 { margin:0; color:white; font-size:clamp(24px,3vw,34px); }
        .sp-fl-decisions p, .sp-fl-decisions [role=status] { text-transform:none; }
        .sp-fl-decisions p { font-size: var(--academy-copy); color:#d8e6f2; line-height:1.55; margin:6px 0; }
        .sp-fl-decisions .sp-fl-step { color:#9cdbff; font-weight:750; }
        @media (max-width:768px) {
          .sp-fl-decision-layout { grid-template-columns:minmax(0, 1fr); }
        }
        .sp-fl-root * {
          box-sizing: border-box;
        }
        .sp-fl-root button:focus-visible {
          outline: 2px solid #00D4FF;
          outline-offset: 2px;
        }
        .sp-fl-tier-bar {
          display: grid;
          grid-template-columns: repeat(7, minmax(0, 1fr));
          gap: 6px;
          margin-bottom: 14px;
        }
        @media (max-width: 900px) {
          .sp-fl-tier-bar {
            grid-template-columns: repeat(4, minmax(0, 1fr));
          }
        }
        @media (max-width: 768px) {
          .sp-fl-tier-bar {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }
        @media (max-width: 600px) {
          .sp-fl-tier-bar {
            grid-template-columns: repeat(2, minmax(0, 1fr));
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
          border: 1px solid var(--sp-border, #1e293b);
          background: var(--sp-surface-2, #0f172a);
          color: #94a3b8;
          padding: 6px 8px;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 2px;
          font-size: var(--academy-detail);
          font-weight: 700;
        }
        .sp-fl-dealer-puck {
          width: 24px;
          height: 24px;
          border-radius: 50%;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: var(--academy-detail);
          font-weight: 900;
          border: 1px solid rgba(15, 23, 42, 0.55);
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45);
          flex-shrink: 0;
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
          gap: 8px;
        }
        @media (max-width: 600px) {
          .sp-fl-actions-row { gap: 4px; }
          .sp-fl-actions-row .sp-fl-action-btn { min-width: 0; padding: 8px 3px; font-size: var(--academy-detail); }
          .sp-fl-action-btn span { max-width: 100%; overflow-wrap: anywhere; }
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
          font-size: var(--academy-copy);
          font-weight: 800;
          padding: 10px;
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
          font-size: var(--academy-detail);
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
          font-size: var(--academy-detail);
          font-weight: 700;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          white-space: nowrap;
        }
        .sp-fl-pack-bar {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-bottom: 8px;
        }
        .sp-fl-pack-btn {
          flex: 1 1 auto;
          min-height: 44px;
          padding: 6px 10px;
          border-radius: 6px;
          border: 1px solid rgba(148, 163, 184, 0.3);
          background: #0B1220;
          color: #CBD5E1;
          font-size: var(--academy-detail);
          font-weight: 800;
          cursor: pointer;
          white-space: nowrap;
        }
        .sp-fl-pack-btn[aria-pressed="true"] {
          border-color: #00D4FF;
          background: rgba(0, 212, 255, 0.16);
          color: #00D4FF;
        }
        .sp-fl-pack-info {
          display: grid;
          gap: 6px;
          padding: 10px 12px;
          border-radius: 8px;
          background: #06101F;
          border: 1px solid rgba(56, 189, 248, 0.32);
          font-size: var(--academy-detail);
          line-height: 1.5;
          color: #E2E8F0;
        }
        .sp-fl-pack-info p, .sp-fl-pack-info dl, .sp-fl-pack-info dd { margin: 0; }
        .sp-fl-pack-info dt { font-weight: 800; color: #BAE6FD; margin-top: 6px; }
        .sp-fl-pack-status {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .sp-fl-pack-status span {
          padding: 3px 8px;
          border-radius: 4px;
          background: rgba(0, 212, 255, 0.14);
          border: 1px solid rgba(0, 212, 255, 0.42);
          color: #BAE6FD;
          font-size: var(--academy-detail);
          font-weight: 800;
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
        @media (prefers-reduced-motion: reduce) {
          .sp-fl-action-btn {
            transition: none !important;
          }
          .sp-fl-action-btn:hover {
            transform: none !important;
          }
        }
      `,
        }}
      />

      <div className="sp-fl-shell sd-panel">
        {/* Practice Pack Selector: Guided Hands (default) plus four extra packs */}
        <div className="sp-fl-pack-bar" role="group" aria-label="Practice Pack">
          <button
            type="button"
            className="sp-fl-pack-btn"
            data-felt-pack-option="guided"
            aria-pressed={!isPackMode}
            onClick={selectGuidedHands}
          >
            Guided Hands
          </button>
          {PRACTICE_PACKS.map((pack) => (
            <button
              key={pack.id}
              type="button"
              className="sp-fl-pack-btn"
              data-felt-pack-option={pack.id}
              aria-pressed={packId === pack.id}
              onClick={() => startPack(pack.id)}
            >
              {pack.shortLabel}
            </button>
          ))}
        </div>
        {isPackMode && (
          <div className="sp-fl-pack-info" data-felt-pack-info={packId}>
            <p>
              <strong>{activePack.title}</strong> · {activePack.summary}
            </p>
            {packSpotNote && (
              <p>
                <strong>From Your Lesson</strong> · {packSpotNote}
              </p>
            )}
            {hand.tournament && (
              <div className="sp-fl-pack-status" data-felt-tournament="true">
                <span>{tournamentInfo}</span>
                <span>
                  Blinds {hand.blinds.sb} And {hand.blinds.bb} Chips
                </span>
                <span>Ante {hand.blinds.ante} Chips</span>
                <span>
                  Your Stack {Number((handStartingStack / activeBigBlind).toFixed(1))} BB
                </span>
              </div>
            )}
            <details className="sp-fl-extra">
              <summary>Words In This Pack</summary>
              <dl>
                {activePack.terms.map((entry) => (
                  <React.Fragment key={entry.term}>
                    <dt>{entry.term}</dt>
                    <dd>{entry.meaning}</dd>
                  </React.Fragment>
                ))}
              </dl>
            </details>
          </div>
        )}
        <details className="sp-fl-extra sp-fl-settings">
          <summary>Table Settings And Practice Levels</summary>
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
                  fontSize: 'var(--academy-detail)',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: '#00D4FF',
                }}
              >
                The Felt Lab · 1:1 Club Arena {isPackMode ? activePack.tableLabel : '6-Max Table'}
              </span>
            </div>
            <h3 style={{ margin: 0, fontSize: 'var(--academy-subheading)', fontWeight: 800, color: '#f8fafc' }}>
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
                fontSize: 'var(--academy-detail)',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span>Stacks: {stackUnit === 'bb' ? 'BB View' : 'Chips'}</span>
            </button>

            <button
              type="button"
              aria-pressed={!prefs.soundMuted}
              aria-label={
                prefs.soundMuted ? 'Unmute Felt Lab audio cues' : 'Mute Felt Lab audio cues'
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
                fontSize: 'var(--academy-detail)',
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
                fontSize: 'var(--academy-detail)',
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
              <span>Table Look</span>
            </button>

            <button
              type="button"
              aria-label={`Change card deck. Current deck is ${activeDeckStyle === 'colorblind' ? 'color-blind safe' : activeDeckStyle === '4color' ? 'four colors' : 'two colors'}.`}
              onClick={() => {
                if (activeDeckStyle === '4color') {
                  updatePrefs({ fourColorDeck: false, colorBlindDeck: false });
                } else if (activeDeckStyle === '2color') {
                  updatePrefs({ fourColorDeck: true, colorBlindDeck: true });
                } else {
                  updatePrefs({ fourColorDeck: true, colorBlindDeck: false });
                }
              }}
              style={{
                minHeight: 44,
                padding: '5px 10px',
                borderRadius: 6,
                border:
                  activeDeckStyle !== '2color'
                    ? '1px solid rgba(244, 248, 255, 0.5)'
                    : '1px solid rgba(148, 163, 184, 0.32)',
                background:
                  activeDeckStyle !== '2color'
                    ? 'rgba(244, 248, 255, 0.14)'
                    : 'rgba(15, 23, 42, 0.7)',
                color: activeDeckStyle !== '2color' ? '#F4F8FF' : '#CBD5E1',
                fontSize: 'var(--academy-detail)',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Palette
                size={14}
                color={activeDeckStyle !== '2color' ? '#F4F8FF' : '#94A3B8'}
                aria-hidden="true"
              />
              <span>
                {activeDeckStyle === 'colorblind'
                  ? 'Color-Blind Safe'
                  : activeDeckStyle === '4color'
                    ? '4-Color Deck: ON'
                    : '2-Color Deck'}
              </span>
            </button>

            {!isOrbitMode && !isPackMode && tier <= 2 ? (
              <button
                type="button"
                aria-pressed={trainingWheelsHelperOn}
                onClick={() => setTrainingWheelsHelperOn((prev) => !prev)}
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
                  fontSize: 'var(--academy-detail)',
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
                  Training Wheels: Pot Odds &amp; Outs Helper ({trainingWheelsHelperOn ? 'ON' : 'OFF'})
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
                  fontSize: 'var(--academy-detail)',
                  fontWeight: 700,
                  opacity: 0.8,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {isOrbitMode ? (
                  <RefreshCw size={14} color="#00D4FF" aria-hidden="true" />
                ) : isEndlessTier ? (
                  <InfinityIcon size={14} color="#00D4FF" aria-hidden="true" />
                ) : (
                  <EyeOff size={13} aria-hidden="true" />
                )}
                <span>
                  {isPackMode
                    ? `${activePack.title} Pack`
                    : isOrbitMode
                    ? '6-Max Rotating Orbit (1/2 Blinds)'
                    : isEndlessTier
                    ? 'Endless Arena Procedural Deck'
                    : 'Training Wheels Off (Pro Tier)'}
                </span>
              </span>
            )}

            <span
              style={{
                fontSize: 'var(--academy-detail)',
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
            onClose={() => setThemePickerOpen(false)}
          />
        )}

        {/* Phase Tier Selector (Tiers 1-5 + Tier 6 Endless Arena + 6-Hand Orbit Mode) */}
        <div className="sp-fl-tier-bar" role="tablist" aria-label="Training wheels phase tier">
          {FELT_LAB_TIERS.map((pt) => {
            const active = !isOrbitMode && !isPackMode && pt.tier === tier;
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
                      ? '#F4F8FF'
                      : pt.tier === 5
                      ? '#38BDF8'
                      : '#00D4FF'
                    : isTier6
                    ? 'rgba(244, 248, 255, 0.35)'
                    : undefined,
                  background: active
                    ? isTier6
                      ? 'rgba(244, 248, 255, 0.16)'
                      : pt.tier === 5
                      ? 'rgba(56, 189, 248, 0.16)'
                      : 'rgba(0, 212, 255, 0.16)'
                    : undefined,
                  color: active
                    ? isTier6
                      ? '#F4F8FF'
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
                <span style={{ fontSize: 'var(--academy-detail)', color: active ? '#e2e8f0' : '#94a3b8' }}>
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
            <span style={{ fontSize: 'var(--academy-detail)', color: isOrbitMode ? '#e2e8f0' : '#94a3b8' }}>
              6-Hand Rotation
            </span>
          </button>
        </div>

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
              fontSize: 'var(--academy-detail)',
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
                  {hand.heroPos} · Blinds Posted (1 And 2 Chips) · Carryover Stack: {countLabel(heroStack, 'Chip')}
                </strong>
              </div>
              {orbitAutoRebuyNote && (
                <span
                  role="status"
                  style={{
                    fontSize: 'var(--academy-detail)',
                    fontWeight: 800,
                    padding: '3px 8px',
                    borderRadius: 6,
                    background: 'rgba(244, 248, 255, 0.16)',
                    border: '1px solid rgba(244, 248, 255, 0.5)',
                    color: '#F4F8FF',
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
                      fontSize: 'var(--academy-detail)',
                      fontWeight: 800,
                      padding: '3px 8px',
                      borderRadius: 4,
                      background: isCurrent
                        ? 'rgba(0, 212, 255, 0.22)'
                        : isDone
                        ? 'rgba(244, 248, 255, 0.14)'
                        : 'rgba(15, 23, 42, 0.72)',
                      border: `1px solid ${
                        isCurrent
                          ? '#00D4FF'
                          : isDone
                          ? 'rgba(244, 248, 255, 0.45)'
                          : 'rgba(148, 163, 184, 0.28)'
                      }`,
                      color: isCurrent ? '#00D4FF' : isDone ? '#F4F8FF' : '#94A3B8',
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
                ? 'rgba(244, 248, 255, 0.08)'
                : isWheelsOff
                ? 'rgba(56, 189, 248, 0.08)'
                : 'var(--sp-surface-2, #0f172a)',
              border: `1px solid ${
                isEndlessTier
                  ? 'rgba(244, 248, 255, 0.42)'
                  : isWheelsOff
                  ? 'rgba(56, 189, 248, 0.4)'
                  : 'var(--sp-border, #1e293b)'
              }`,
              marginBottom: 14,
              fontSize: 'var(--academy-detail)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#e2e8f0' }}>
              {isEndlessTier ? (
                <InfinityIcon size={15} color="#F4F8FF" aria-hidden="true" />
              ) : isWheelsOff ? (
                <EyeOff size={15} color="#38BDF8" aria-hidden="true" />
              ) : (
                <ShieldCheck size={15} color="#00D4FF" aria-hidden="true" />
              )}
              <span>{activeTierMeta.summary}</span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <span style={{ fontWeight: 800, color: isEndlessTier ? '#F4F8FF' : '#00D4FF' }}>
                {isEndlessTier
                  ? `Procedural Hand #${handIdx + 1} · Accuracy ${scorecardStats.pctScore}%`
                  : `Hand ${Math.min(handIdx + 1, matchLength)} / ${matchLength}`}
              </span>

              {isEndlessTier && (
                <button
                  type="button"
                  disabled={endlessHandsCompleted <= endlessSavedCount || endlessSaving}
                  onClick={() =>
                    persistEndlessTier6Session(endlessHandsCompleted, decisionLog, heroStack)
                  }
                  style={{
                    minHeight: 44,
                    padding: '4px 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(244, 248, 255, 0.5)',
                    background:
                      endlessHandsCompleted === 0
                        ? 'rgba(15, 23, 42, 0.5)'
                        : 'rgba(244, 248, 255, 0.16)',
                    color: endlessHandsCompleted === 0 ? '#64748B' : '#F4F8FF',
                    fontSize: 'var(--academy-detail)',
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
                      fontSize: 'var(--academy-detail)',
                      fontWeight: 700,
                    }}
                  >
                    Keys: F/1 Fold · C/2 Call-Check · R/3 Bet-Raise · Enter Next
                  </span>
                </div>

        </details>
        {/* PLAYABLE 1:1 CLUB ARENA 6-MAX TABLE */}
        {!matchFinished && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <details className="sp-fl-extra">
              <summary>Seats And Opponents</summary>
            {/* Phase 1 Wheel: Position Seat Ring */}
            {showPhase1Wheels && (
              <div className="sp-fl-seat-ring" aria-label={`${seatRing.length}-seat position ring`}>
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
                        : 'var(--sp-border, #1e293b)'
                    }`,
                    background: isInspected
                      ? 'rgba(0, 212, 255, 0.16)'
                      : s.isHero
                      ? 'rgba(0, 212, 255, 0.14)'
                      : s.isVillain
                      ? `${villain.accent}18`
                      : 'var(--sp-surface-2, #0f172a)',
                    textAlign: 'center',
                    width: '100%',
                    cursor: s.aiId ? 'pointer' : 'default',
                  };
                  const seatInner = (
                    <>
                      <div
                        style={{
                          fontSize: 'var(--academy-detail)',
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
                          fontSize: 'var(--academy-detail)',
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
                    fontSize: 'var(--academy-detail)',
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
                            fontSize: 'var(--academy-detail)',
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

            </details>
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
                  fontSize: 'var(--academy-detail)',
                  color: '#BAE6FD',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <RotateCcw size={14} color="#00D4FF" aria-hidden="true" />
                  <span>
                    <strong style={{ color: '#00D4FF' }}>Practice Replay:</strong> Replaying Hand{' '}
                    {handIdx + 1} To Review Your Choices. Your Original Score Stays Locked.
                  </span>
                </div>
                {street !== 'showdown' && (
                  <button
                    type="button"
                    onClick={() => {
                      setCopiedSummary(null);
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
                      fontSize: 'var(--academy-detail)',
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
            {showPhase2Wheels && streetCfg && (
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
                  fontSize: 'var(--academy-detail)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#BAE6FD' }}>
                  <MessageSquare size={16} color="#38BDF8" aria-hidden="true" />
                  <span>
                    <strong>Etiquette Guard:</strong> State Your Intended Action And Any Bet Or Raise Total Before Moving Chips.
                  </span>
                </div>
                <span style={{ fontWeight: 800, color: '#F4F8FF' }}>
                  Your Stack: {countLabel(heroStack, 'Chip')} ({(heroStack / BIG_BLIND).toFixed(1)} BB)
                </span>
              </div>
            )}

            <div className="sp-fl-decision-layout">
            <SandboxPokerTable
              readOnly
              simpleMode
              largeTeachingCards
              variant={hand.variant === 'plo' ? 'plo' : 'nlh'}
              stakesDisplay={stackUnit}
              tableSkinId={arenaTheme?.tableId || null}
              roomBgId={arenaTheme?.backgroundId || null}
              cardBackId={arenaTheme?.cardsId || null}
              dealerButtonId={arenaTheme?.buttonId || null}
              deckStyle={resolveAcademyDeckStyle(prefs)}
              street={foldedOnStreet || street}
              heroPosition={hand.heroPos}
              dealerPosition={activeButtonPos}
              heroCards={cardsForArena(hand.hero)}
              communityCards={cardsForArena(visibleBoard)}
              villains={arenaSeats}
              heroStack={tableAmount(heroStack)}
              pot={tableAmount(handOutcome?.finalPot ?? pot)}
              activeActorKey={street === 'showdown' ? null : 'hero'}
              foldedSeats={{ hero: Boolean(foldedOnStreet && handOutcome?.winner === 'villain') }}
              villainHoleCards={street === 'showdown' && !foldedOnStreet ? arenaShowdownCards : null}
              streetBets={arenaStreetBets}
            />
            <div className="sp-fl-decisions">
              <div aria-live="polite">
                <p className="sp-fl-step">{isEndlessTier ? 'Endless practice' : `Hand ${handIdx + 1} of ${matchLength}`} · {street === 'showdown' && foldedOnStreet ? 'Hand ended' : STREET_LABELS[street]}</p>
                <h2>{street === 'showdown' ? 'Hand Result' : 'Your Turn'}</h2>
                <motion.p key={hand.id + street} initial={prefersReducedMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }}>
                  {handOutcome?.reason || (street !== 'preflop' && streetCfg?.facingBet > liveOpponentBet ? `${villain.name} bets ${formatAmount(liveOpponentBet)}.` : streetCfg?.villainActionText)}
                </motion.p>
                {showPhase1Wheels && <p><strong>Your Hand</strong> · {heroEval.label}</p>}
                {isPackMode && <p data-felt-pack-hand="true"><strong>Your Hand</strong> · {heroEval.label}</p>}
                {isPackMode && ploCardsUsedText && street !== 'showdown' && <p data-felt-plo-cards="true">{ploCardsUsedText}</p>}
                {isPackMode && tournamentInfo && <p><strong>Tournament</strong> · {tournamentInfo}</p>}
                {showPhase4Wheels && <p><strong>Board Texture</strong> · {boardTexture.label}</p>}
              </div>
            {/* Phase 3 Wheel: Live Pot Odds & Outs HUD */}
            {showPhase3Wheels && street !== 'showdown' && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 8,
                  background: 'var(--sp-surface-2, #0f172a)',
                  border: '1px solid rgba(0, 212, 255, 0.45)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  fontSize: 'var(--academy-detail)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Calculator size={16} color="#00D4FF" aria-hidden="true" />
                  <span style={{ fontWeight: 800, color: '#00D4FF' }}>
                    Live Pot Odds &amp; Outs HUD:
                  </span>
                </div>

                {callGuide}
              </div>
            )}

            {/* Phase 4 Wheel: Bet-Intent Prompt */}
            {showPhase4Wheels && street !== 'showdown' && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 8,
                  background: 'var(--sp-surface-2, #0f172a)',
                  border: '1px solid rgba(59, 130, 246, 0.45)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 'var(--academy-detail)', color: '#BFDBFE', fontWeight: 700 }}>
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
                      border: `1px solid ${betIntent === 'value' ? '#F4F8FF' : '#1e293b'}`,
                      background: betIntent === 'value' ? 'rgba(244, 248, 255, 0.18)' : '#080d16',
                      color: betIntent === 'value' ? '#F4F8FF' : '#94a3b8',
                      fontSize: 'var(--academy-detail)',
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
                      border: `1px solid ${betIntent === 'bluff' ? '#60A5FA' : '#1e293b'}`,
                      background: betIntent === 'bluff' ? 'rgba(59, 130, 246, 0.18)' : '#080d16',
                      color: betIntent === 'bluff' ? '#60A5FA' : '#94a3b8',
                      fontSize: 'var(--academy-detail)',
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
                <div
                  className="sp-fl-actions-row"
                  style={isPushOrFold ? { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' } : undefined}
                >
                  <button
                    type="button"
                    className="sp-fl-action-btn"
                    data-felt-action="fold"
                    onClick={() => handleHeroAction('fold')}
                    style={getArenaButtonStyle('fold')}
                  >
                    <span>Fold</span>
                    {showPhase1Wheels && (
                      <span
                        style={{
                          fontSize: 'var(--academy-detail)',
                          fontWeight: 600,
                          color: '#F8FAFC',
                          textTransform: 'none',
                          letterSpacing: 'normal',
                        }}
                      >
                        Give Up This Hand
                      </span>
                    )}
                  </button>

                  {isPushOrFold && !isFacingAllIn ? null : streetCfg.facingBet > 0 ? (
                    <button
                      type="button"
                      className="sp-fl-action-btn"
                      data-felt-action="call"
                      onClick={() => handleHeroAction('call')}
                      style={getArenaButtonStyle('call')}
                    >
                      <span>Call {formatAmount(wager.call)}</span>
                      {showPhase1Wheels && (
                        <span
                          style={{
                            fontSize: 'var(--academy-detail)',
                            fontWeight: 600,
                            color: '#F8FAFC',
                            textTransform: 'none',
                            letterSpacing: 'normal',
                          }}
                        >
                          Match The Current Bet
                        </span>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="sp-fl-action-btn"
                      data-felt-action="check"
                      onClick={() => handleHeroAction('check')}
                      style={getArenaButtonStyle('call')}
                    >
                      <span>Check</span>
                      {showPhase1Wheels && (
                        <span
                          style={{
                            fontSize: 'var(--academy-detail)',
                            fontWeight: 600,
                            color: '#F8FAFC',
                            textTransform: 'none',
                            letterSpacing: 'normal',
                          }}
                        >
                          Stay In Without Betting
                        </span>
                      )}
                    </button>
                  )}

                  {isFacingAllIn ? null : streetCfg.facingBet > 0 ? (
                    <button
                      type="button"
                      className="sp-fl-action-btn"
                      data-felt-action="raise"
                      disabled={!wager.canRaise}
                      onClick={() => handleHeroAction('raise')}
                      style={getArenaButtonStyle('raise')}
                    >
                      <span>{heroPush ? 'Push All-In' : 'Raise To'} {formatAmount(activeAggroSize)}</span>
                      {showPhase1Wheels && (
                        <span
                          style={{
                            fontSize: 'var(--academy-detail)',
                            fontWeight: 600,
                            color: '#F8FAFC',
                            textTransform: 'none',
                            letterSpacing: 'normal',
                          }}
                        >
                          Increase The Bet
                        </span>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="sp-fl-action-btn"
                      data-felt-action="bet"
                      disabled={!wager.canRaise}
                      onClick={() => handleHeroAction('bet')}
                      style={getArenaButtonStyle('raise')}
                    >
                      <span>{street === 'preflop' ? 'Raise To' : 'Bet'} {formatAmount(activeAggroSize)}</span>
                      {showPhase1Wheels && (
                        <span
                          style={{
                            fontSize: 'var(--academy-detail)',
                            fontWeight: 600,
                            color: '#F8FAFC',
                            textTransform: 'none',
                            letterSpacing: 'normal',
                          }}
                        >
                          Put Chips Into The Pot
                        </span>
                      )}
                    </button>
                  )}
                </div>

                <details className="sp-fl-extra">
                  <summary>What Do My Actions Cost?</summary>
                  <p>Fold Adds 0 Chips And Gives Up The Hand. {isPushOrFold && !isFacingAllIn ? null : wager.call > 0
                    ? `Call adds ${countLabel(wager.call, 'chip')} to the ${pot} already in the pot.`
                    : 'Check adds 0 chips and keeps you in the hand.'}</p>
                  {isPushOrFold ? null : wager.canRaise ? <p>{wager.call || street === 'preflop' ? 'Raise' : 'Bet'} To {activeAggroSize} Chips Adds {activeAggroSize - posted} From Your Stack.
                    {' '}You Can Choose A Total From {wager.minimum} To {wager.maximum} Chips.</p> :
                    <p>No Raise Is Available Because The Effective Stack Is All-In.</p>}
                  {wager.potLimitMax != null && <p data-felt-pot-limit="true">Pot Limit: The Most You Can {wager.call || street === 'preflop' ? 'Raise To' : 'Bet'} Right Now Is {wager.maximum} Chips.</p>}
                  {isPushOrFold && <p>{isFacingAllIn ? 'Call The All-In Or Fold.' : heroPush ? 'In This Drill, Push All Your Chips In Or Fold.' : 'Raise To Put The Shorter Stack All-In Or Fold.'}</p>}
                </details>
                {wager.canRaise && !isPushOrFold && <details className="sp-fl-extra">
                  <summary>Change Bet Size</summary>
                {/* Club Arena Pot-Fraction Quick-Bet Preset Pills */}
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
                  <span style={{ fontSize: 'var(--academy-detail)', fontWeight: 800, color: '#94A3B8' }}>
                    {wager.call ? 'Raise by a share of the pot after calling' : street === 'preflop' ? 'Raise by a share of the pot' : 'Bet a share of the pot'} (Within Legal Limits)
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {potFractionPresets.map((preset) => {
                      const selected = activeAggroSize === preset.amount;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setCustomBetAmount(preset.amount)}
                          style={{
                            minHeight: 44,
                            padding: '4px 10px',
                            borderRadius: 6,
                            border: `1px solid ${
                              selected ? '#F4F8FF' : 'rgba(148, 163, 184, 0.32)'
                            }`,
                            background: selected
                              ? 'rgba(244, 248, 255, 0.18)'
                              : 'rgba(15, 23, 42, 0.85)',
                            color: selected ? '#F4F8FF' : '#CBD5E1',
                            fontSize: 'var(--academy-detail)',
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

                </details>}
                {/* Live Coach Feedback Banner Wrapped In InlineLingoHighlighter */}
                {lastFeedback && (!isWheelsOff || isPracticeReplay) && (
                  <div
                    style={{
                      marginTop: 10,
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: lastFeedback.isCorrect
                        ? 'rgba(244, 248, 255, 0.1)'
                        : 'rgba(59, 130, 246, 0.1)',
                      border: `1px solid ${
                        lastFeedback.isCorrect
                          ? 'rgba(244, 248, 255, 0.4)'
                          : 'rgba(59, 130, 246, 0.45)'
                      }`,
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 8,
                      fontSize: 'var(--academy-detail)',
                      lineHeight: 1.5,
                      color: '#e2e8f0',
                    }}
                  >
                    {lastFeedback.isCorrect ? (
                      <CheckCircle2
                        size={16}
                        color="#F4F8FF"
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
                    <div role="status" style={{ flex: 1 }}>
                      <strong>Coach Feedback</strong><br />
                      <InlineLingoHighlighter text={lastFeedback.text} />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tier 1-2 Live Training-Wheels Pot-Odds & Outs Helper Bar */}
            {helperVisible && (
              <details
                className="sp-fl-extra"
                role="region"
                aria-label="Training Wheels: Pot Odds & Outs Helper"
                style={{
                  padding: '10px 14px',
                  borderRadius: 8,
                  background: 'rgba(6, 16, 31, 0.92)',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  fontSize: 'var(--academy-detail)',
                }}
              >
                <summary>How Much Does A Call Cost?</summary>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    marginTop: 8,
                  }}
                >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Calculator size={16} color="#38BDF8" aria-hidden="true" />
                  <span style={{ fontWeight: 800, color: '#38BDF8' }}>
                    Training Wheels: Pot Odds &amp; Outs Helper
                  </span>
                </div>

                {callGuide}
                </div>
              </details>
            )}

            </div>
            </div>

            {/* Showdown / End of Hand Panel */}
            {street === 'showdown' && handOutcome && (
              <div
                style={{
                  padding: 16,
                  borderRadius: 8,
                  background: 'var(--sp-surface-2, #0f172a)',
                  border: `1px solid ${
                    handOutcome.winner === 'hero'
                      ? 'rgba(244, 248, 255, 0.5)'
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
                        fontSize: 'var(--academy-subheading)',
                        color: handOutcome.winner === 'hero' ? '#F4F8FF' : '#60A5FA',
                      }}
                    >
                      {handOutcome.winner === 'hero'
                        ? `You Win · Pot ${formatAmount(handOutcome.finalPot)}`
                        : handOutcome.winner === 'split'
                        ? `Split Pot (${formatAmount(handOutcome.finalPot)})`
                        : handOutcome.heroFolded
                        ? 'You Folded'
                        : `${handOutcome.winnerName || villain.name} Wins · Pot ${formatAmount(handOutcome.finalPot)}`}
                    </strong>
                    {isPracticeReplay && (
                      <span
                        style={{
                          fontSize: 'var(--academy-detail)',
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
                  <span style={{ fontSize: 'var(--academy-detail)', color: '#94a3b8' }}>
                    {foldedOnStreet ? 'Your Hand' : 'Your Best Five'}: <strong style={{ color: '#f8fafc' }}>{handOutcome.heroLabel}</strong>
                    {!foldedOnStreet && (
                      <>
                        {' '}
                        · {villain.name}:{' '}
                        <strong style={{ color: villain.accent }}>
                          {handOutcome.villainLabel}
                        </strong>
                        {(handOutcome.extraHands || []).map((extra) => (
                          <React.Fragment key={extra.id}>
                            {' '}
                            · {extra.name}:{' '}
                            <strong style={{ color: extra.accent }}>{extra.label}</strong>
                          </React.Fragment>
                        ))}
                      </>
                    )}
                  </span>
                </div>
                {handOutcome.ploCardsUsed && !foldedOnStreet && (
                  <p data-felt-plo-cards="true" style={{ margin: 0, fontSize: 'var(--academy-copy)', lineHeight: 1.5, color: '#E2E8F0' }}>
                    {handOutcome.ploCardsUsed}
                  </p>
                )}

                {/* Jarvis Post-Hand Coaching Feedback */}
                {currentHandDecisions.length > 0 && (
                  <div
                    style={{
                      padding: 12,
                      borderRadius: 8,
                      background: '#06101F',
                      border: `1px solid ${
                        currentHandMistakes.length === 0
                          ? 'rgba(244, 248, 255, 0.35)'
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
                          fontSize: 'var(--academy-detail)',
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
                          fontSize: 'var(--academy-detail)',
                          fontWeight: 800,
                          color: currentHandMistakes.length === 0 ? '#F4F8FF' : '#38BDF8',
                        }}
                      >
                        {currentHandMistakes.length === 0
                          ? `All Actions Matched The Drill (${countLabel(currentHandDecisions.length, 'Street')})`
                          : `${countLabel(
                              currentHandMistakes.length,
                              'Decision'
                            )} To Review`}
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
                                ? 'rgba(244, 248, 255, 0.28)'
                                : 'rgba(248, 113, 113, 0.38)'
                            }`,
                            fontSize: 'var(--academy-detail)',
                            lineHeight: 1.45,
                            color: '#E2E8F0',
                          }}
                        >
                          {entry.isCorrect ? (
                            <CheckCircle2
                              size={15}
                              color="#F4F8FF"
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

                {handOutcome.processNote && (
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      background: 'rgba(0, 212, 255, 0.1)',
                      border: '1px solid rgba(0, 212, 255, 0.4)',
                      fontSize: 'var(--academy-detail)',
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
                    fourColorDeck={prefs.fourColorDeck}
                    colorBlindDeck={prefs.colorBlindDeck}
                    deckStyle={resolveAcademyDeckStyle(prefs)}
                  />
                )}

                {(() => {
                  const isBeginnerVerdictTier = !isPackMode && !isOrbitMode && tier <= 2;
                  const secondaryTools = (
                    <>
                      {!isBeginnerVerdictTier && (
                        <button
                          type="button"
                          onClick={() => {
                            setCoachWhyOpen(false);
                            handleReplayCurrentHand();
                          }}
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
                            fontSize: 'var(--academy-copy)',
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
                      )}

                      <button
                        type="button"
                        onClick={async () => {
                          const copied = await copyLabText(buildHandSummaryText());
                          setCopiedSummary({ outcome: handOutcome, copied });
                        }}
                        style={{
                          minHeight: 44,
                          padding: '0 14px',
                          borderRadius: 6,
                          border: copiedHandLog
                            ? '1px solid #F4F8FF'
                            : '1px solid rgba(56, 189, 248, 0.38)',
                          background: copiedHandLog
                            ? 'rgba(244, 248, 255, 0.14)'
                            : 'rgba(56, 189, 248, 0.1)',
                          color: copiedHandLog ? '#F4F8FF' : '#BAE6FD',
                          fontSize: 'var(--academy-detail)',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <Copy size={14} aria-hidden="true" />
                        <span aria-live="polite">{copiedHandLog ? '15-Sec Log Copied!' : 'Copy 15-Sec Hand Log'}</span>
                      </button>
                      {copiedSummary?.outcome === handOutcome && !copiedHandLog && (
                        <label role="status">
                          Copy Your Hand Log Manually
                          <textarea readOnly value={buildHandSummaryText()} onFocus={event => event.target.select()} />
                        </label>
                      )}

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
                          fontSize: 'var(--academy-detail)',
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
                            ? '1px solid #F4F8FF'
                            : '1px solid rgba(0, 212, 255, 0.45)',
                          background: savedToNotes
                            ? 'rgba(244, 248, 255, 0.16)'
                            : 'rgba(0, 212, 255, 0.12)',
                          color: savedToNotes ? '#F4F8FF' : '#00D4FF',
                          fontSize: 'var(--academy-detail)',
                          fontWeight: 700,
                          cursor: savedToNotes ? 'default' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <BookmarkCheck size={14} aria-hidden="true" />
                        <span>{savedToNotes ? 'Saved On This Device' : 'Save To Session Notes'}</span>
                      </button>

                      {savedToNotes && (
                        <Link
                          href="/hub/training/session-notes"
                          style={{
                            minHeight: 44,
                            padding: '0 14px',
                            borderRadius: 6,
                            border: '1px solid rgba(244, 248, 255, 0.45)',
                            background: 'rgba(244, 248, 255, 0.12)',
                            color: '#F4F8FF',
                            fontSize: 'var(--academy-detail)',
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
                          fontSize: 'var(--academy-detail)',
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
                    </>
                  );

                  return (
                    <>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                        <button
                          type="button"
                          className="sp-fl-primary-btn"
                          onClick={() => {
                            setCopiedSummary(null);
                            setSavedToNotes(false);
                            setCoachWhyOpen(false);
                            handleContinueAfterHand();
                          }}
                        >
                          <span>
                            {isOrbitMode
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

                        {isBeginnerVerdictTier && (
                          <button
                            type="button"
                            onClick={() => {
                              if (streetSnapshots.length > 0) {
                                setReplayScrubberOpen((prev) => !prev);
                              } else {
                                handleReplayCurrentHand();
                              }
                            }}
                            style={{
                              minHeight: 44,
                              padding: '0 14px',
                              borderRadius: 6,
                              border: '1px solid rgba(56, 189, 248, 0.5)',
                              background: replayScrubberOpen
                                ? 'rgba(0, 212, 255, 0.2)'
                                : 'rgba(56, 189, 248, 0.1)',
                              color: '#BAE6FD',
                              fontSize: 'var(--academy-copy)',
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
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setCoachWhyOpen(true);
                            setCoachWhyAutoKey(`felt-why-${hand.id}-${handIdx}-${Date.now()}`);
                          }}
                          style={{
                            minHeight: 44,
                            padding: '0 14px',
                            borderRadius: 6,
                            border: '1px solid rgba(0, 212, 255, 0.5)',
                            background: coachWhyOpen
                              ? 'rgba(0, 212, 255, 0.22)'
                              : 'rgba(0, 212, 255, 0.12)',
                            color: '#00D4FF',
                            fontSize: 'var(--academy-copy)',
                            fontWeight: 800,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <MessageSquare size={14} aria-hidden="true" />
                          <span>Ask Coach Why</span>
                        </button>

                        {!isBeginnerVerdictTier && secondaryTools}
                      </div>

                      {coachWhyOpen && (
                        <div style={{ marginTop: 6 }}>
                          <JarvisBeginnerTutor
                            defaultOpen
                            phaseNumber={Math.min(5, Math.max(1, tier))}
                            lessonTitle={hand.title || 'Felt Lab Hand'}
                            initialPrompt={`Explain the choices and risks in this hand: Hero (${hand.heroPos}) held ${formatCardListText(hand.hero)} on ${formatCardListText(visibleBoard) || 'Preflop'} against ${villain.name}. ${handOutcome.processNote || handOutcome.reason || ''}`}
                            autoSubmitKey={coachWhyAutoKey}
                          />
                        </div>
                      )}

                      {isBeginnerVerdictTier && (
                        <details
                          className="sp-fl-extra"
                          style={{
                            padding: '8px 12px',
                            borderRadius: 6,
                            background: '#06101F',
                            border: '1px solid rgba(56, 189, 248, 0.28)',
                          }}
                        >
                          <summary>More Study Tools</summary>
                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              gap: 10,
                              alignItems: 'center',
                              marginTop: 8,
                            }}
                          >
                            {secondaryTools}
                          </div>
                        </details>
                      )}
                    </>
                  );
                })()}
              </div>
            )}
          </div>
        )}

        {saveNotice && <p role="status">{saveNotice}</p>}
        {/* END-OF-PHASE PRACTICE REVIEW: every decision graded against the phase, linked to its lesson */}
        {matchFinished && isPhaseSession && (
          <PhasePracticeReview
            key={`${packId}-${decisionLog.length}`}
            packId={packId}
            decisions={decisionLog}
            onPlayAgain={() => startPack(packId)}
          />
        )}
        {/* POST-MATCH JARVIS COACHING SCORECARD */}
        {matchFinished && (
          <div
            style={{
              padding: 20,
              borderRadius: 8,
              background: 'var(--sp-surface-2, #0f172a)',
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
                    'linear-gradient(135deg, rgba(0, 212, 255, 0.16), rgba(244, 248, 255, 0.16))',
                  border: '1px solid #F4F8FF',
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
                      background: 'rgba(244, 248, 255, 0.2)',
                      border: '1px solid #F4F8FF',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Trophy size={22} color="#F4F8FF" aria-hidden="true" />
                  </div>
                  <div>
                    <div
                      style={{
                        fontSize: 'var(--academy-detail)',
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        letterSpacing: '0.06em',
                        color: '#00D4FF',
                      }}
                    >
                      Tier 5 Graduation Mastery Verified
                    </div>
                    <div style={{ fontSize: 'var(--academy-subheading)', fontWeight: 900, color: '#F8FAFC' }}>
                      Felt Lab Champion Badge Unlocked
                    </div>
                  </div>
                </div>
                <span
                  style={{
                    fontSize: 'var(--academy-detail)',
                    fontWeight: 800,
                    padding: '6px 10px',
                    borderRadius: 6,
                    background: 'rgba(6, 16, 31, 0.72)',
                    border: '1px solid rgba(244, 248, 255, 0.5)',
                    color: '#F4F8FF',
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
                      fontSize: 'var(--academy-detail)',
                      fontWeight: 800,
                      color: isOrbitMode ? '#00D4FF' : '#38BDF8',
                      textTransform: 'uppercase',
                    }}
                  >
                    {isPackMode
                      ? `${activePack.title} Pack Scorecard`
                      : isOrbitMode
                      ? 'End-Of-Orbit Scorecard · Full 6-Seat Rotation'
                      : 'Jarvis Post-Match Coaching Scorecard'}
                  </span>
                </div>
                <h4 style={{ margin: 0, fontSize: 'var(--academy-subheading)', fontWeight: 900, color: '#f8fafc' }}>
                  Drill Accuracy: {scorecardStats.pctScore}% ({scorecardStats.correct} /{' '}
                  {countLabel(scorecardStats.total, 'Action')} Matched)
                </h4>
              </div>

              <div
                style={{
                  padding: '8px 14px',
                  borderRadius: 8,
                  background: 'rgba(10, 10, 10, 0.55)',
                  border: '1px solid var(--sp-border, #1e293b)',
                  textAlign: 'right',
                }}
              >
                <div style={{ fontSize: 'var(--academy-detail)', color: '#94a3b8', textTransform: 'uppercase' }}>
                  {isPackMode ? 'Hands Played' : isOrbitMode ? 'Orbit Net Result (Chips / BB)' : 'Final Play Credits'}
                </div>
                {isPackMode ? (
                  <div style={{ fontSize: 'var(--academy-subheading)', fontWeight: 900, color: '#F4F8FF' }}>
                    {countLabel(matchLength, 'Hand')}
                  </div>
                ) : isOrbitMode ? (
                  <div
                    style={{
                      fontSize: 'var(--academy-subheading)',
                      fontWeight: 900,
                      color: orbitScorecard.netDollars >= 0 ? '#F4F8FF' : '#F87171',
                    }}
                  >
                    {orbitScorecard.netDollars >= 0 ? '+' : '-'}
                    {countLabel(Math.abs(orbitScorecard.netDollars), 'Chip')} ({orbitScorecard.netBb >= 0 ? '+' : ''}
                    {orbitScorecard.netBb} BB)
                  </div>
                ) : (
                  <div
                    style={{
                      fontSize: 'var(--academy-subheading)',
                      fontWeight: 900,
                      color: heroStack >= STARTING_STACK ? '#F4F8FF' : '#60A5FA',
                    }}
                  >
                    {countLabel(heroStack, 'Chip')} ({heroStack >= STARTING_STACK ? '+' : ''}
                    {countLabel(heroStack - STARTING_STACK, 'Chip')})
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
                      fontSize: 'var(--academy-detail)',
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      color: '#00D4FF',
                    }}
                  >
                    6-Seat Rotation Breakdown (BTN To SB)
                  </span>
                  <span style={{ fontSize: 'var(--academy-detail)', color: '#CBD5E1', fontWeight: 700 }}>
                    Ending Carryover Stack: {countLabel(heroStack, 'Chip')}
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
                          background: 'rgba(244, 248, 255, 0.1)',
                          border: '1px solid rgba(244, 248, 255, 0.45)',
                        }}
                      >
                        <div
                          style={{
                            fontSize: 'var(--academy-detail)',
                            fontWeight: 800,
                            color: '#F4F8FF',
                            textTransform: 'uppercase',
                          }}
                        >
                          Best Seat
                        </div>
                        <div style={{ fontSize: 'var(--academy-copy)', fontWeight: 900, color: '#F8FAFC', marginTop: 2 }}>
                          {orbitScorecard.bestSeat.heroPos} · {orbitScorecard.bestSeat.accuracyPct}%
                          Accuracy ({orbitScorecard.bestSeat.netDelta >= 0 ? '+' : '-'}
                          {countLabel(Math.abs(orbitScorecard.bestSeat.netDelta), 'Chip')})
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
                            fontSize: 'var(--academy-detail)',
                            fontWeight: 800,
                            color: '#FCA5A5',
                            textTransform: 'uppercase',
                          }}
                        >
                          Needs Focus Seat
                        </div>
                        <div style={{ fontSize: 'var(--academy-copy)', fontWeight: 900, color: '#F8FAFC', marginTop: 2 }}>
                          {orbitScorecard.worstSeat.heroPos} · {orbitScorecard.worstSeat.accuracyPct}%
                          Accuracy ({orbitScorecard.worstSeat.netDelta >= 0 ? '+' : '-'}
                          {countLabel(Math.abs(orbitScorecard.worstSeat.netDelta), 'Chip')})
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
                            delta >= 0 ? 'rgba(244, 248, 255, 0.38)' : 'rgba(248, 113, 113, 0.35)'
                          }`,
                          textAlign: 'center',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                        }}
                      >
                        <span style={{ fontSize: 'var(--academy-detail)', fontWeight: 900, color: '#00D4FF' }}>
                          #{idx + 1} {seatCode}
                        </span>
                        <span
                          style={{
                            fontSize: 'var(--academy-copy)',
                            fontWeight: 900,
                            color: delta >= 0 ? '#F4F8FF' : '#F87171',
                          }}
                        >
                          {delta >= 0 ? '+' : '-'}{countLabel(Math.abs(delta), 'Chip')}
                        </span>
                        <span style={{ fontSize: 'var(--academy-detail)', color: '#CBD5E1', fontWeight: 700 }}>
                          {acc}% Accuracy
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
                    fontSize: 'var(--academy-detail)',
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    color: '#00D4FF',
                  }}
                >
                  Street-By-Street Accuracy Breakdown
                </span>
                <span style={{ fontSize: 'var(--academy-detail)', color: '#94A3B8' }}>
                  Spot Which Street Needs Practice
                </span>
              </div>
              <div className="sp-fl-street-grid" aria-label="Street-By-Street Accuracy Breakdown">
                {scorecardStats.streetBreakdown.map((st) => {
                  const accent =
                    st.pct === null
                      ? '#94A3B8'
                      : st.pct >= 80
                      ? '#F4F8FF'
                      : st.pct >= 50
                      ? '#38BDF8'
                      : '#F87171';
                  const borderTint =
                    st.pct === null
                      ? 'rgba(148, 163, 184, 0.25)'
                      : st.pct >= 80
                      ? 'rgba(244, 248, 255, 0.45)'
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
                          fontSize: 'var(--academy-detail)',
                          fontWeight: 800,
                          color: '#CBD5E1',
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                        }}
                      >
                        {st.label}
                      </span>
                      <span style={{ fontSize: 'var(--academy-copy)', fontWeight: 900, color: accent }}>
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
                background: 'rgba(244, 248, 255, 0.1)',
                border: '1px solid rgba(244, 248, 255, 0.4)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                fontSize: 'var(--academy-copy)',
                lineHeight: 1.55,
                color: '#e0f2fe',
              }}
            >
              <Scale size={20} color="#F4F8FF" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              <div>
                <strong style={{ color: '#F4F8FF' }}>Process Over Results Grade: </strong>
                Compare Each Choice With The Information You Had At The Time. This Score Counts Actions That Match The Exercise. A Single Result Cannot Tell You The Expected Value Of A Decision.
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
                      item.isCorrect ? 'rgba(244, 248, 255, 0.3)' : 'rgba(248, 113, 113, 0.35)'
                    }`,
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    fontSize: 'var(--academy-detail)',
                  }}
                >
                  {item.isCorrect ? (
                    <CheckCircle2
                      size={16}
                      color="#F4F8FF"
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
                  'linear-gradient(135deg, rgba(0, 212, 255, 0.12), rgba(244, 248, 255, 0.12))',
                border: '1px solid rgba(244, 248, 255, 0.42)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Users size={18} color="#F4F8FF" aria-hidden="true" />
                <div>
                  <div style={{ fontSize: 'var(--academy-copy)', fontWeight: 800, color: '#F8FAFC' }}>
                    Ready For Real Opponents? Play Free Play-Credit Tables In Club Arena
                  </div>
                  <div style={{ fontSize: 'var(--academy-detail)', color: '#CBD5E1', marginTop: 2 }}>
                    Take Your Felt Lab Habits To Live 6-Max And Heads-Up Social Tables Using Free
                    Play Credits.
                  </div>
                </div>
              </div>
              <a
                href="/hub/club-arena"
                style={{
                  minHeight: 44,
                  padding: '0 16px',
                  borderRadius: 8,
                  background: '#F4F8FF',
                  color: '#06101F',
                  fontWeight: 800,
                  fontSize: 'var(--academy-copy)',
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  whiteSpace: 'nowrap',
                }}
              >
                <span>Open Club Arena</span>
                <ChevronRight size={15} aria-hidden="true" />
              </a>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {isPackMode ? (
                <>
                  <button
                    type="button"
                    className="sp-fl-primary-btn"
                    onClick={() => startPack(packId)}
                  >
                    <RotateCcw size={16} aria-hidden="true" />
                    <span>Play This Pack Again</span>
                  </button>
                  <button
                    type="button"
                    onClick={selectGuidedHands}
                    style={{
                      minHeight: 46,
                      borderRadius: 8,
                      border: '1px solid rgba(56, 189, 248, 0.5)',
                      background: 'rgba(56, 189, 248, 0.14)',
                      color: '#38BDF8',
                      fontWeight: 800,
                      fontSize: 'var(--academy-copy)',
                      padding: '10px 16px',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <span>Back To Guided Hands</span>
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
                      fontSize: 'var(--academy-copy)',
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
                        fontSize: 'var(--academy-copy)',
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
                          : `Advance To Tier ${tier + 1}`}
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
    </div>
  );
}
