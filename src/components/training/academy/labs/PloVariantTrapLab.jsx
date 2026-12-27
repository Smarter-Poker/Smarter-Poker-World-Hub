/**
 * PloVariantTrapLab.jsx
 * ===========================================================================
 * Graduate Variant Mini-Lab: PLO 2-Card Trap Spotter + Bomb Pots & Straddles
 *
 * Teaches the #1 beginner Pot-Limit Omaha law ("EXACTLY TWO hole cards +
 * EXACTLY THREE board cards") across 8 verified 4-card PLO spots, plus
 * 6 Club Arena live-variant scenarios covering double-board Bomb Pots,
 * live UTG/Button straddle stack shrinkage, and Run-It-Twice variance.
 *
 * Uses 1:1 Club Arena theme synchronization (useClubArenaTableTheme),
 * universal 4-color deck preferences (useAcademyPrefs), awaited lab-run
 * persistence, and zero-PII Academy funnel telemetry.
 * ===========================================================================
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Flame,
  Layers,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  XCircle,
  Zap,
} from 'lucide-react';
import AcademyHandDiagram from '../AcademyHandDiagram';
import { reportAcademyLabRun } from './reportAcademyLabRun';
import { trainingSounds } from '../../../../utils/trainingSounds';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';
import { resolveAcademyDeckStyle, useAcademyPrefs } from '../../../../lib/academy/academyPrefs';
import { recordAcademyFunnelEvent } from '../../../../lib/academy/academyTelemetry';
import {
  ARENA_BACKGROUND_REPEAT,
  ARENA_BACKGROUND_SIZE,
  ARENA_BACKDROP_COLOR,
} from '../../../../lib/clubArenaTheme';

// TAB 1: 8 VERIFIED 4-CARD PLO HANDS + 5-CARD BOARDS (ZERO DUPLICATE CARDS)
export const PLO_TRAP_SPOTS = [
  {
    id: 'plo-one-spade-trap',
    tag: '4-Flush Board Trap',
    title: 'Holding Only 1 Spade On A 4-Spade Board',
    hero: [
      { rank: 'A', suit: 's' },
      { rank: 'K', suit: 'd' },
      { rank: 'Q', suit: 'h' },
      { rank: 'J', suit: 'c' },
    ],
    board: [
      { rank: 'K', suit: 's' },
      { rank: '9', suit: 's' },
      { rank: '6', suit: 's' },
      { rank: '2', suit: 's' },
      { rank: '4', suit: 'c' },
    ],
    options: [
      { id: 'a', label: 'Ace-High Nut Flush (Spades)' },
      { id: 'b', label: 'One Pair Of Kings (Ace Kicker) - NO Flush!' },
      { id: 'c', label: 'Broadway Straight (A-K-Q-J-T)' },
      { id: 'd', label: 'Two Pair (Kings And Nines)' },
    ],
    correctId: 'b',
    explanation:
      'Use exactly two hole cards and three board cards. Your lone spade cannot make a flush. A♠ K♦ with K♠ 9♠ 6♠ makes kings with an ace kicker.',
  },
  {
    id: 'plo-three-card-straight-trap',
    tag: '3-Hole-Card Straight Trap',
    title: 'Three Cards In Hand To A Straight',
    hero: [
      { rank: 'J', suit: 'h' },
      { rank: 'T', suit: 'd' },
      { rank: '9', suit: 'c' },
      { rank: '2', suit: 's' },
    ],
    board: [
      { rank: '8', suit: 's' },
      { rank: '7', suit: 'h' },
      { rank: 'K', suit: 'h' },
      { rank: 'K', suit: 'd' },
      { rank: '3', suit: 'c' },
    ],
    options: [
      { id: 'a', label: 'Jack-High Straight (J-T-9-8-7)' },
      { id: 'b', label: 'One Pair Of Kings (J-T-8 Kickers)' },
      { id: 'c', label: 'Two Pair (Kings And Jacks)' },
      { id: 'd', label: 'Heart Flush' },
    ],
    correctId: 'b',
    explanation:
      'The tempting straight would use three hole cards. Use J♥ T♦ with K♥ K♦ 8♠ instead. Your best hand is a pair of kings with jack, ten and eight kickers.',
  },
  {
    id: 'plo-play-the-board-trap',
    tag: 'Cannot Play The Board',
    title: 'Five-Card Straight On The Board',
    hero: [
      { rank: 'A', suit: 'h' },
      { rank: 'A', suit: 'd' },
      { rank: '5', suit: 'c' },
      { rank: '2', suit: 'd' },
    ],
    board: [
      { rank: 'Q', suit: 's' },
      { rank: 'J', suit: 'c' },
      { rank: 'T', suit: 'd' },
      { rank: '9', suit: 'h' },
      { rank: '8', suit: 's' },
    ],
    options: [
      { id: 'a', label: 'Queen-High Straight (Playing The Board For A Chop)' },
      { id: 'b', label: 'Ace-High Straight' },
      { id: 'c', label: 'One Pair Of Aces - You Cannot Play The Board!' },
      { id: 'd', label: 'Two Pair (Aces And Queens)' },
    ],
    correctId: 'c',
    explanation:
      'You cannot play the board in Omaha. Your aces combine with Q-J-T for one pair. An opponent can use A-K with Q-J-T for Broadway. A king alone does not make a straight.',
  },
  {
    id: 'plo-four-hearts-in-hand',
    tag: '4-Suit Hand Trap',
    title: 'Four Hearts In Hand On A 2-Heart Board',
    hero: [
      { rank: 'A', suit: 'h' },
      { rank: 'K', suit: 'h' },
      { rank: 'Q', suit: 'h' },
      { rank: 'T', suit: 'h' },
    ],
    board: [
      { rank: '9', suit: 'h' },
      { rank: '4', suit: 'h' },
      { rank: 'J', suit: 'c' },
      { rank: '7', suit: 'd' },
      { rank: '2', suit: 's' },
    ],
    options: [
      { id: 'a', label: 'Ace-High Nut Flush (6 Hearts Total)' },
      { id: 'b', label: 'Ace-High Straight (A-K-Q-J-T)' },
      { id: 'c', label: 'Ace-High Only - NO Flush And NO Straight!' },
      { id: 'd', label: 'King-High Straight' },
    ],
    correctId: 'c',
    explanation:
      'You can use only two of your hearts. With two hearts on the board you fall one short of a flush. Your best five are A♥ K♥ J♣ 9♥ 7♦.',
  },
  {
    id: 'plo-counterfeited-two-pair',
    tag: 'Double-Paired Board Trap',
    title: 'Board Double-Pairs Above Your Hand',
    hero: [
      { rank: '7', suit: 's' },
      { rank: '6', suit: 'd' },
      { rank: '5', suit: 'h' },
      { rank: '4', suit: 'c' },
    ],
    board: [
      { rank: 'A', suit: 's' },
      { rank: 'A', suit: 'd' },
      { rank: 'K', suit: 'c' },
      { rank: 'K', suit: 'd' },
      { rank: '2', suit: 'h' },
    ],
    options: [
      { id: 'a', label: 'Two Pair (Aces And Kings With Seven Kicker)' },
      { id: 'b', label: 'One Pair Of Aces (K-7-6 Kickers) - Cannot Use Both Board Pairs!' },
      { id: 'c', label: 'Seven-High Straight' },
      { id: 'd', label: 'Full House (Aces Full Of Kings)' },
    ],
    correctId: 'b',
    explanation:
      'Using both board pairs would take four board cards. Use 7♠ 6♦ with A♠ A♦ K♣ for a pair of aces.',
  },
  {
    id: 'plo-legal-quads-check',
    tag: '2+3 Rule Verification',
    title: 'Single Queen In Hand On A Triple-Queen Board',
    hero: [
      { rank: 'Q', suit: 's' },
      { rank: 'J', suit: 'd' },
      { rank: '9', suit: 'h' },
      { rank: '3', suit: 'c' },
    ],
    board: [
      { rank: 'Q', suit: 'c' },
      { rank: 'Q', suit: 'd' },
      { rank: 'Q', suit: 'h' },
      { rank: '8', suit: 's' },
      { rank: '4', suit: 'd' },
    ],
    options: [
      { id: 'a', label: 'Four Of A Kind Queens (Jack Kicker) - Valid 2+3 Hand!' },
      { id: 'b', label: 'Three Of A Kind Queens Only (Quads Require Two Queens In Hand)' },
      { id: 'c', label: 'Full House (Queens Full Of Jacks)' },
      { id: 'd', label: 'Two Pair (Queens And Jacks)' },
    ],
    correctId: 'a',
    explanation:
      'The three queens on the board join Q♠ and J♦ from your hand. That makes four queens with a jack kicker.',
  },
  {
    id: 'plo-trips-not-full-house',
    tag: 'Phantom Full House Trap',
    title: 'Ace In Hand On A K-K-K-A-5 Board',
    hero: [
      { rank: 'A', suit: 'h' },
      { rank: '9', suit: 's' },
      { rank: '8', suit: 'd' },
      { rank: '2', suit: 'c' },
    ],
    board: [
      { rank: 'K', suit: 'h' },
      { rank: 'K', suit: 'd' },
      { rank: 'K', suit: 'c' },
      { rank: 'A', suit: 's' },
      { rank: '5', suit: 'd' },
    ],
    options: [
      { id: 'a', label: 'Full House (Kings Full Of Aces)' },
      { id: 'b', label: 'Three Of A Kind Kings (Ace-Nine Kickers) - NO Full House!' },
      { id: 'c', label: 'Full House (Aces Full Of Kings)' },
      { id: 'd', label: 'Four Of A Kind Kings' },
    ],
    correctId: 'b',
    explanation:
      'A♥ and 9♠ with the three kings make trips. Using the board ace too would require four board cards. Pocket nines could make kings full of nines on this board.',
  },
  {
    id: 'plo-valid-nut-flush',
    tag: 'True Nut Flush Check',
    title: 'Two Spades In Hand On A 3-Spade Board',
    hero: [
      { rank: 'A', suit: 's' },
      { rank: '5', suit: 's' },
      { rank: 'K', suit: 'c' },
      { rank: 'Q', suit: 'd' },
    ],
    board: [
      { rank: 'J', suit: 's' },
      { rank: '8', suit: 's' },
      { rank: '3', suit: 's' },
      { rank: 'K', suit: 'd' },
      { rank: '7', suit: 'h' },
    ],
    options: [
      { id: 'a', label: 'One Pair Of Kings Only' },
      { id: 'b', label: 'Ace-High Nut Flush (2 Spades In Hand + 3 On Board)' },
      { id: 'c', label: 'Two Pair (Kings And Queens)' },
      { id: 'd', label: 'Jack-High Flush' },
    ],
    correctId: 'b',
    explanation:
      'Use A♠ 5♠ with J♠ 8♠ 3♠ for the nut flush. You can ignore the king and queen in your hand.',
  },
];

// TAB 2: 6 CLUB ARENA LIVE-VARIANT SCENARIOS (BOMB POTS, STRADDLES, RUN-IT-TWICE)
export const VARIANT_SCENARIOS = [
  {
    id: 'var-bomb-pot-one-board',
    badge: 'Double-Board Bomb Pot',
    venue: 'Club Arena · 6-Max 1/2 Chips (5 BB Ante Each)',
    title: 'Read Both Flops',
    prompt:
      'Six players each post 10 chips in a Hold’em bomb pot. You have K♣ Q♥. Board A is K♦ 9♦ 4♠ and B is J♣ T♠ 8♠. One player bets the pot of 60 and another calls. What do you hold?',
    options: [
      { id: 'a', label: 'Top Pair On A And An Open-Ended Straight Draw On B' },
      { id: 'b', label: 'Two Pair On A And A Straight On B' },
      { id: 'c', label: 'Top Pair On A And No Draw On B' },
      { id: 'd', label: 'Top Pair On A And A Flush Draw On B' },
    ],
    correctId: 'a',
    explanation:
      'You have top pair on A and a straight draw on B. An ace or a nine completes a straight on B, but the 9♦ on A is already out. With two opponents showing strength, neither half is secure.',
  },
  {
    id: 'var-bomb-pot-nut-lock',
    badge: 'Double-Board Bomb Pot',
    venue: 'Club Arena · 6-Max PLO Double-Board Bomb Pot',
    title: 'Can Aces Full Lose?',
    prompt:
      'You hold A♣ A♦ Q♥ 7♥ in Omaha. Flop A is A♠ T♣ T♦. Flop B is J♥ 8♥ 3♣. Facing a pot-sized bet, what should you check before counting on half the pot?',
    options: [
      { id: 'a', label: 'Fold Because You Do Not Have The Nuts On Board B Yet' },
      { id: 'b', label: 'Check For Quad Tens On A And Higher Heart Draws On B' },
      { id: 'c', label: 'Check-Fold The Turn If Board B Misses Your Flush' },
      { id: 'd', label: 'Never Raise In Double-Board Bomb Pots Unless You Have Both Nuts' },
    ],
    correctId: 'b',
    explanation:
      'On A, your two aces make aces full of tens. An opponent holding both remaining tens has quads. On B, a higher heart draw can beat yours. Consider the price and the possible hands on both boards.',
  },
  {
    id: 'var-utg-straddle-depth',
    badge: 'Live UTG Straddle',
    venue: 'Club Arena · 1/2 Chips + 4-Chip UTG Straddle',
    title: 'Measuring Your Stack In Straddles',
    prompt:
      'You have 200 chips at a 1/2 table. A player under the gun posts a live straddle of 4. How deep is your stack relative to this opening price?',
    options: [
      { id: 'a', label: 'Your Stack Depth Stays 100 BB, So Play More Speculative Suited Connectors' },
      { id: 'b', label: '100 Big Blinds Or 50 Straddles' },
      { id: 'c', label: 'Your Effective Stack Doubles To 200 BB Because There Are More Chips In The Pot' },
      { id: 'd', label: 'Straddles Only Affect Small Blind And Big Blind Players' },
    ],
    correctId: 'b',
    explanation:
      'Your stack still contains 100 big blinds. Measured against the live straddle it is 200 ÷ 4 = 50 straddles. A larger forced bet leaves less room to win a big multiple of the entry price with speculative hands.',
  },
  {
    id: 'var-btn-mississippi-straddle',
    badge: 'Button Straddle',
    venue: 'Club Arena · 2/5 Chips + 10-Chip Button Straddle',
    title: 'Preflop Action Order With A Button Straddle',
    prompt:
      'The button straddles to 10 in a 2/5 game. This room starts the action immediately left of the straddler. Who acts first, and who has the option if everyone calls?',
    options: [
      { id: 'a', label: 'UTG Still Acts First, And The Big Blind Acts Last' },
      { id: 'b', label: 'Small Blind First, Button Has The Option' },
      { id: 'c', label: 'Cutoff Acts First Preflop And Small Blind Gets Skipped' },
      { id: 'd', label: 'Button Must Act First Preflop Because They Posted The Biggest Blind' },
    ],
    correctId: 'b',
    explanation:
      'In this room the small blind acts first. The button gets the last option if nobody raises and acts last after the flop when still in the hand. Check local rules before posting.',
  },
  {
    id: 'var-run-it-twice',
    badge: 'Run-It-Twice (RIT)',
    venue: 'Club Arena · All-In On The Flop (400-Chip Pot)',
    title: 'Expected Value vs. Variance When Running It Twice',
    prompt:
      'You are all-in with 60% equity in a 400-chip pot after fees. There is no extra fee for two runs. What changes when each run awards 200 chips?',
    options: [
      { id: 'a', label: 'It Lowers Your EV Because Your Opponent Gets Two Chances To Hit Their Draw' },
      { id: 'b', label: 'It Increases Your EV By Guaranteeing At Least One Board Holds Up' },
      { id: 'c', label: 'Same Expected Share Of 240 Chips With Lower Variance' },
      { id: 'd', label: 'You Win Exactly 240 Chips Every Time' },
    ],
    correctId: 'c',
    explanation:
      'With no change in fees, your expected share is 0.60 × 400 = 240 chips. Two runs give 0.60 × 200 on each, or 120 + 120. Splitting the pot across two runouts reduces variance. Neither run is guaranteed.',
  },
  {
    id: 'var-bomb-pot-non-nut-flush',
    badge: 'Multiway Bomb Pot Survival',
    venue: 'Club Arena · 6-Max Double-Board Bomb Pot',
    title: 'The Danger Of Non-Nut Draws Multiway',
    prompt:
      'Six players post for a Hold’em bomb pot. You hold 8♠ 7♠. Board A is K♠ Q♠ 2♦ and board B is A♥ J♦ 3♣. What is the main risk of calling a large bet for the spade draw?',
    options: [
      { id: 'a', label: 'A Higher Spade Draw Could Win Even When You Make A Flush' },
      { id: 'b', label: 'Because Flushes Do Not Count In Double-Board Bomb Pots' },
      { id: 'c', label: 'Because Only Board B Pays Out Flushes' },
      { id: 'd', label: 'You Already Have A Made Flush' },
    ],
    correctId: 'a',
    explanation:
      'Both the king and queen of spades are on board A. A player with A♠ J♠ can beat your flush even when you hit. You may pay more on later streets with the second-best hand, with little help from board B.',
  },
];

function normalizePloTab(rawMode) {
  if (rawMode === 'variants' || rawMode === 'bomb-pots' || rawMode === 'straddles') {
    return 'variants';
  }
  return 'plo';
}

export default function PloVariantTrapLab({
  initialMode = 'plo',
  onComplete,
  courseContext,
  soundEnabled = true,
}) {
  const arenaTheme = useClubArenaTableTheme('PLO');
  const [prefs] = useAcademyPrefs();
  const [activeTab, setActiveTab] = useState(() => normalizePloTab(initialMode));
  const [localSound, setLocalSound] = useState(soundEnabled);

  // Tab 1: PLO 2-Card Trap Spotter state
  const [ploIdx, setPloIdx] = useState(0);
  const [ploChoice, setPloChoice] = useState(null);
  const [ploScore, setPloScore] = useState(0);
  const [ploAnswered, setPloAnswered] = useState(0);
  const [ploStreak, setPloStreak] = useState(0);
  const [ploBestStreak, setPloBestStreak] = useState(0);
  const [ploFinished, setPloFinished] = useState(false);
  const ploPersistedRef = useRef(false);

  // Tab 2: Bomb Pots & Straddles state
  const [varIdx, setVarIdx] = useState(0);
  const [varChoice, setVarChoice] = useState(null);
  const [varScore, setVarScore] = useState(0);
  const [varAnswered, setVarAnswered] = useState(0);
  const [varStreak, setVarStreak] = useState(0);
  const [varBestStreak, setVarBestStreak] = useState(0);
  const [varFinished, setVarFinished] = useState(false);
  const varPersistedRef = useRef(false);

  const runStartRef = useRef(Date.now());

  useEffect(() => {
    setLocalSound(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    if (initialMode) {
      setActiveTab(normalizePloTab(initialMode));
    }
  }, [initialMode]);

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

  const persistPloLabRun = useCallback(
    async (modeName, correctCount, totalCount, bestStreakVal) => {
      const accuracyPct = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
      const durationSec = Math.max(1, Math.round((Date.now() - runStartRef.current) / 1000));

      if (!courseContext) {
        recordAcademyFunnelEvent({
          eventType: 'lab_complete',
          labId: 'plo-variant-trap',
          result: `${modeName}_${accuracyPct}pct`,
          durationSec,
        });
      }

      return reportAcademyLabRun(onComplete, {
        labId: 'plo-variant-trap',
        mode: modeName,
        correctCount,
        totalCount,
        accuracyPct,
        bestStreak: bestStreakVal,
        durationSec,
        completed: true,
      });
    },
    [courseContext, onComplete]
  );

  const ploSpot = PLO_TRAP_SPOTS[ploIdx];
  const varSpot = VARIANT_SCENARIOS[varIdx];

  const handlePloPick = (optId) => {
    if (ploChoice !== null || ploFinished) return;
    setPloChoice(optId);
    const isRight = optId === ploSpot.correctId;
    const nextAnswered = ploAnswered + 1;
    const nextScore = isRight ? ploScore + 1 : ploScore;
    const nextStreak = isRight ? ploStreak + 1 : 0;
    const nextBest = Math.max(ploBestStreak, nextStreak);

    setPloAnswered(nextAnswered);
    setPloScore(nextScore);
    setPloStreak(nextStreak);
    setPloBestStreak(nextBest);
    playSfx(isRight ? 'correct' : 'incorrect');

    if (nextAnswered >= PLO_TRAP_SPOTS.length && !ploPersistedRef.current) {
      ploPersistedRef.current = true;
      persistPloLabRun('plo', nextScore, nextAnswered, nextBest);
    }
  };

  const handlePloNext = () => {
    if (ploIdx + 1 < PLO_TRAP_SPOTS.length) {
      setPloIdx((i) => i + 1);
      setPloChoice(null);
    } else {
      setPloFinished(true);
    }
  };

  const handlePloRestart = () => {
    setPloIdx(0);
    setPloChoice(null);
    setPloScore(0);
    setPloAnswered(0);
    setPloStreak(0);
    setPloBestStreak(0);
    setPloFinished(false);
    ploPersistedRef.current = false;
    runStartRef.current = Date.now();
  };

  const handleVarPick = (optId) => {
    if (varChoice !== null || varFinished) return;
    setVarChoice(optId);
    const isRight = optId === varSpot.correctId;
    const nextAnswered = varAnswered + 1;
    const nextScore = isRight ? varScore + 1 : varScore;
    const nextStreak = isRight ? varStreak + 1 : 0;
    const nextBest = Math.max(varBestStreak, nextStreak);

    setVarAnswered(nextAnswered);
    setVarScore(nextScore);
    setVarStreak(nextStreak);
    setVarBestStreak(nextBest);
    playSfx(isRight ? 'correct' : 'incorrect');

    if (nextAnswered >= VARIANT_SCENARIOS.length && !varPersistedRef.current) {
      varPersistedRef.current = true;
      persistPloLabRun('variants', nextScore, nextAnswered, nextBest);
    }
  };

  const handleVarNext = () => {
    if (varIdx + 1 < VARIANT_SCENARIOS.length) {
      setVarIdx((i) => i + 1);
      setVarChoice(null);
    } else {
      setVarFinished(true);
    }
  };

  const handleVarRestart = () => {
    setVarIdx(0);
    setVarChoice(null);
    setVarScore(0);
    setVarAnswered(0);
    setVarStreak(0);
    setVarBestStreak(0);
    setVarFinished(false);
    varPersistedRef.current = false;
    runStartRef.current = Date.now();
  };

  // Keyboard shortcuts: 1-4 answer, Enter / ArrowRight next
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
    if (activeTab === 'plo' && !ploFinished) {
      if (ploChoice === null) {
        if (e.key in idxMap && ploSpot.options[idxMap[e.key]]) {
          e.preventDefault();
          handlePloPick(ploSpot.options[idxMap[e.key]].id);
        }
      } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        handlePloNext();
      }
      return;
    }
    if (activeTab === 'variants' && !varFinished) {
      if (varChoice === null) {
        if (e.key in idxMap && varSpot.options[idxMap[e.key]]) {
          e.preventDefault();
          handleVarPick(varSpot.options[idxMap[e.key]].id);
        }
      } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleVarNext();
      }
    }
  };

  useEffect(() => {
    const onKeyDown = (e) => keyHandlerRef.current?.(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const isPlo = activeTab === 'plo';
  const activeScore = isPlo ? ploScore : varScore;
  const activeAnswered = isPlo ? ploAnswered : varAnswered;
  const activeStreak = isPlo ? ploStreak : varStreak;
  const activeAccuracy = activeAnswered > 0 ? Math.round((activeScore / activeAnswered) * 100) : 0;

  return (
    <section
      aria-label="PLO 2-Card Trap Spotter And Bomb Pots Lab"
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
              <Layers size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#F8FAFC' }}>
                PLO 2-Card Traps, Bomb Pots &amp; Straddles
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: 'var(--academy-copy, 1.125rem)', color: '#94A3B8' }}>
                Master The Exact 2-Card PLO Law And Club Arena Live Variants Before Stepping Into Action.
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
                fontSize: 'var(--academy-detail, 1rem)',
                fontWeight: 700,
                color: '#CBD5E1',
              }}
            >
              <Trophy size={14} color="#38BDF8" aria-hidden="true" />
              {activeScore}/{activeAnswered} ({activeAccuracy}%)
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
                fontSize: 'var(--academy-detail, 1rem)',
                fontWeight: 700,
                color: '#CBD5E1',
              }}
            >
              <Flame size={14} color="#60A5FA" aria-hidden="true" />
              Streak {activeStreak}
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

        {/* Mode Tabs */}
        <div
          role="tablist"
          aria-label="Graduate variant lab modes"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 8,
            padding: 4,
            borderRadius: 8,
            background: '#06101F',
            border: '1px solid #283654',
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={isPlo}
            onClick={() => {
              setActiveTab('plo');
              runStartRef.current = Date.now();
            }}
            style={{
              minHeight: 44,
              padding: '8px 12px',
              borderRadius: 6,
              border: isPlo ? '1px solid #00D4FF' : '1px solid transparent',
              background: isPlo ? 'rgba(0, 212, 255, 0.16)' : 'transparent',
              color: isPlo ? '#00D4FF' : '#94A3B8',
              fontSize: 'var(--academy-copy, 1.125rem)',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 7,
            }}
          >
            <ShieldAlert size={15} aria-hidden="true" />
            <span>PLO 2-Card Trap Spotter (8)</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={!isPlo}
            onClick={() => {
              setActiveTab('variants');
              runStartRef.current = Date.now();
            }}
            style={{
              minHeight: 44,
              padding: '8px 12px',
              borderRadius: 6,
              border: !isPlo ? '1px solid #00D4FF' : '1px solid transparent',
              background: !isPlo ? 'rgba(0, 212, 255, 0.16)' : 'transparent',
              color: !isPlo ? '#00D4FF' : '#94A3B8',
              fontSize: 'var(--academy-copy, 1.125rem)',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 7,
            }}
          >
            <Zap size={15} aria-hidden="true" />
            <span>Bomb Pots &amp; Straddles (6)</span>
          </button>
        </div>

        {/* TAB 1: PLO 2-CARD TRAP SPOTTER */}
        {isPlo && !ploFinished && (
          <div style={{ display: 'grid', gap: 14 }}>
            {/* Golden PLO Rule Banner */}
            <div
              style={{
                padding: '10px 14px',
                borderRadius: 8,
                background: 'rgba(0, 212, 255, 0.1)',
                border: '1px solid rgba(0, 212, 255, 0.35)',
                fontSize: 'var(--academy-copy, 1.125rem)',
                color: '#E0F2FE',
                lineHeight: 1.45,
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <span>
                <strong style={{ color: '#00D4FF' }}>Golden PLO Rule: </strong>
                Use Exactly Two Of Your Four Hole Cards And Exactly Three Board Cards.
              </span>
              <span style={{ fontSize: 'var(--academy-detail, 1rem)', fontWeight: 800, color: '#38BDF8' }}>
                Hand {ploIdx + 1} Of {PLO_TRAP_SPOTS.length}
              </span>
            </div>

            <p>Use Exactly Two Private Cards And Three Shared Cards.</p>
            <AcademyHandDiagram hero={ploSpot.hero} board={ploSpot.board} variant="plo"
              fourColorDeck={prefs.fourColorDeck} colorBlindDeck={prefs.colorBlindDeck} deckStyle={resolveAcademyDeckStyle(prefs)} theme={arenaTheme} />

            <div style={{ fontSize: 'var(--academy-copy, 1.125rem)', fontWeight: 800, color: '#F8FAFC' }}>
              {ploSpot.title}: What Is Your Exact Best Legal 5-Card PLO Hand?
            </div>

            {/* 4 Options */}
            <div style={{ display: 'grid', gap: 10 }} role="group" aria-label="PLO hand choices">
              {ploSpot.options.map((opt, idx) => {
                const picked = ploChoice === opt.id;
                const right = opt.id === ploSpot.correctId;
                let border = '1px solid #283654';
                let bg = '#111A2E';
                if (ploChoice !== null) {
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
                    disabled={ploChoice !== null}
                    onClick={() => handlePloPick(opt.id)}
                    style={{
                      minHeight: 48,
                      padding: '12px 14px',
                      borderRadius: 8,
                      border,
                      background: bg,
                      color: '#F8FAFC',
                      fontSize: 'var(--academy-copy, 1.125rem)',
                      fontWeight: 700,
                      textAlign: 'left',
                      cursor: ploChoice !== null ? 'default' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <span>
                      <span style={{ color: '#94A3B8', fontSize: 'var(--academy-detail, 1rem)', marginRight: 8 }}>[{idx + 1}]</span>
                      {opt.label}
                    </span>
                    {ploChoice !== null && right && <CheckCircle2 size={18} color="#4ADE80" style={{ flexShrink: 0 }} />}
                    {ploChoice !== null && picked && !right && (
                      <XCircle size={18} color="#F87171" style={{ flexShrink: 0 }} />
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
                  fontSize: 'var(--academy-detail, 1rem)',
                  fontWeight: 700,
                }}
              >
                Keys: 1-4 Pick Hand · Enter / Right Arrow Next
              </span>
            </div>

            {ploChoice !== null && (
              <div
                role="status"
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background:
                    ploChoice === ploSpot.correctId
                      ? 'rgba(74, 222, 128, 0.1)'
                      : 'rgba(248, 113, 113, 0.1)',
                  border: `1px solid ${
                    ploChoice === ploSpot.correctId
                      ? 'rgba(74, 222, 128, 0.45)'
                      : 'rgba(248, 113, 113, 0.45)'
                  }`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  {ploChoice === ploSpot.correctId ? (
                    <CheckCircle2 size={18} color="#4ADE80" />
                  ) : (
                    <XCircle size={18} color="#F87171" />
                  )}
                  <strong style={{ fontSize: 'var(--academy-copy, 1.125rem)', color: '#F8FAFC' }}>
                    {ploChoice === ploSpot.correctId ? 'Sharp PLO Read!' : 'Watch The 2-Card PLO Rule!'}
                  </strong>
                </div>
                <p style={{ margin: '0 0 12px', fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.55, color: '#CBD5E1' }}>
                  {ploSpot.explanation}
                </p>
                <button
                  type="button"
                  onClick={handlePloNext}
                  style={{
                    minHeight: 46,
                    padding: '10px 18px',
                    borderRadius: 8,
                    border: 'none',
                    background: 'linear-gradient(135deg, #00D4FF, #0284C7)',
                    color: '#04131C',
                    fontSize: 'var(--academy-copy, 1.125rem)',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <span>
                    {ploIdx + 1 < PLO_TRAP_SPOTS.length ? 'Next PLO Hand' : 'View PLO Summary'}
                  </span>
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 1 COMPLETE SUMMARY */}
        {isPlo && ploFinished && (
          <div
            style={{
              padding: 24,
              borderRadius: 8,
              background: '#111A2E',
              border: '1px solid rgba(74, 222, 128, 0.45)',
              textAlign: 'center',
              display: 'grid',
              justifyItems: 'center',
              gap: 12,
            }}
          >
            <Sparkles size={32} color="#4ADE80" />
            <div style={{ fontSize: 26, fontWeight: 900, color: '#4ADE80' }}>
              {ploScore} / {PLO_TRAP_SPOTS.length} PLO Traps Spotted
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
              PLO 2-Card Rule Mastery Complete
            </div>
            <p style={{ margin: 0, maxWidth: 520, fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.55, color: '#CBD5E1' }}>
              You Now Recognize The Classic 1-Card Flush, 3-Card Straight, Double-Paired Board, And Phantom Full House Traps. Next, Drill Bomb Pots &amp; Straddles Or Jump Into Live Play Inside Club Arena.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
              <button
                type="button"
                onClick={handlePloRestart}
                style={{
                  minHeight: 46,
                  padding: '10px 16px',
                  borderRadius: 8,
                  border: '1px solid #283654',
                  background: '#18233C',
                  color: '#F8FAFC',
                  fontSize: 'var(--academy-copy, 1.125rem)',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <RotateCcw size={15} />
                <span>Replay 8 PLO Hands</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('variants')}
                style={{
                  minHeight: 46,
                  padding: '10px 16px',
                  borderRadius: 8,
                  border: 'none',
                  background: 'linear-gradient(135deg, #00D4FF, #0284C7)',
                  color: '#04131C',
                  fontSize: 'var(--academy-copy, 1.125rem)',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Zap size={15} />
                <span>Try Bomb Pots &amp; Straddles</span>
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: BOMB POTS & STRADDLES */}
        {!isPlo && !varFinished && (
          <div style={{ display: 'grid', gap: 14 }}>
            <div
              style={{
                padding: 16,
                borderRadius: 8,
                border: '2px solid #283654',
                background:
                  arenaTheme?.feltLayers ||
                  'radial-gradient(ellipse at center, #132A2E 0%, #0D1928 70%, #0A111D 100%)',
              }}
            >
              <div
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background: 'rgba(6, 16, 31, 0.86)',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    marginBottom: 8,
                  }}
                >
                  <span
                    style={{
                      fontSize: 'var(--academy-detail, 1rem)',
                      fontWeight: 800,
                      padding: '4px 10px',
                      borderRadius: 6,
                      background: 'rgba(0, 212, 255, 0.14)',
                      color: '#00D4FF',
                      textTransform: 'uppercase',
                    }}
                  >
                    Spot {varIdx + 1} / {VARIANT_SCENARIOS.length} · {varSpot.badge}
                  </span>
                  <span style={{ fontSize: 'var(--academy-detail, 1rem)', fontWeight: 700, color: '#BAE6FD' }}>
                    {varSpot.venue}
                  </span>
                </div>
                <h4 style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
                  {varSpot.title}
                </h4>
                <p style={{ margin: 0, fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.55, color: '#CBD5E1' }}>
                  {varSpot.prompt}
                </p>
              </div>
            </div>

            <div style={{ display: 'grid', gap: 10 }} role="group" aria-label="Variant strategy options">
              {varSpot.options.map((opt, idx) => {
                const picked = varChoice === opt.id;
                const right = opt.id === varSpot.correctId;
                let border = '1px solid #283654';
                let bg = '#111A2E';
                if (varChoice !== null) {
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
                    disabled={varChoice !== null}
                    onClick={() => handleVarPick(opt.id)}
                    style={{
                      minHeight: 48,
                      padding: '12px 14px',
                      borderRadius: 8,
                      border,
                      background: bg,
                      color: '#F8FAFC',
                      fontSize: 'var(--academy-copy, 1.125rem)',
                      fontWeight: 700,
                      textAlign: 'left',
                      cursor: varChoice !== null ? 'default' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <span>
                      <span style={{ color: '#94A3B8', fontSize: 'var(--academy-detail, 1rem)', marginRight: 8 }}>[{idx + 1}]</span>
                      {opt.label}
                    </span>
                    {varChoice !== null && right && <CheckCircle2 size={18} color="#4ADE80" style={{ flexShrink: 0 }} />}
                    {varChoice !== null && picked && !right && (
                      <XCircle size={18} color="#F87171" style={{ flexShrink: 0 }} />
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
                  fontSize: 'var(--academy-detail, 1rem)',
                  fontWeight: 700,
                }}
              >
                Keys: 1-4 Pick Line · Enter / Right Arrow Next
              </span>
            </div>

            {varChoice !== null && (
              <div
                role="status"
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background:
                    varChoice === varSpot.correctId
                      ? 'rgba(74, 222, 128, 0.1)'
                      : 'rgba(248, 113, 113, 0.1)',
                  border: `1px solid ${
                    varChoice === varSpot.correctId
                      ? 'rgba(74, 222, 128, 0.45)'
                      : 'rgba(248, 113, 113, 0.45)'
                  }`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  {varChoice === varSpot.correctId ? (
                    <CheckCircle2 size={18} color="#4ADE80" />
                  ) : (
                    <XCircle size={18} color="#F87171" />
                  )}
                  <strong style={{ fontSize: 'var(--academy-copy, 1.125rem)', color: '#F8FAFC' }}>
                    {varChoice === varSpot.correctId ? 'Optimal Variant Adjustment!' : 'Review The Variant Edge:'}
                  </strong>
                </div>
                <p style={{ margin: '0 0 12px', fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.55, color: '#CBD5E1' }}>
                  {varSpot.explanation}
                </p>
                <button
                  type="button"
                  onClick={handleVarNext}
                  style={{
                    minHeight: 46,
                    padding: '10px 18px',
                    borderRadius: 8,
                    border: 'none',
                    background: 'linear-gradient(135deg, #00D4FF, #0284C7)',
                    color: '#04131C',
                    fontSize: 'var(--academy-copy, 1.125rem)',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <span>
                    {varIdx + 1 < VARIANT_SCENARIOS.length ? 'Next Variant Scenario' : 'View Variant Summary'}
                  </span>
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 2 COMPLETE SUMMARY */}
        {!isPlo && varFinished && (
          <div
            style={{
              padding: 24,
              borderRadius: 8,
              background: '#111A2E',
              border: '1px solid rgba(74, 222, 128, 0.45)',
              textAlign: 'center',
              display: 'grid',
              justifyItems: 'center',
              gap: 12,
            }}
          >
            <Award size={32} color="#4ADE80" />
            <div style={{ fontSize: 26, fontWeight: 900, color: '#4ADE80' }}>
              {varScore} / {VARIANT_SCENARIOS.length} Live Variant Spots Mastered
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
              Bomb Pots, Straddles &amp; Run-It-Twice Ready
            </div>
            <p style={{ margin: 0, maxWidth: 520, fontSize: 'var(--academy-copy, 1.125rem)', lineHeight: 1.55, color: '#CBD5E1' }}>
              You Now Know How To Protect Your Stack In Double-Board Bomb Pots, Recalculate Effective BB Depth Under Live Straddles, And Use Run-It-Twice To Smooth Variance.
            </p>
            <button
              type="button"
              onClick={handleVarRestart}
              style={{
                minHeight: 46,
                padding: '10px 16px',
                borderRadius: 8,
                border: '1px solid #283654',
                background: '#18233C',
                color: '#F8FAFC',
                fontSize: 'var(--academy-copy, 1.125rem)',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <RotateCcw size={15} />
              <span>Replay All 6 Variant Scenarios</span>
            </button>
          </div>
        )}

        {/* Direct Club Arena CTA */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '12px 14px',
            borderRadius: 8,
            background: '#06101F',
            border: '1px solid rgba(0, 212, 255, 0.35)',
          }}
        >
          <div style={{ flex: '1 1 260px' }}>
            <div style={{ fontSize: 'var(--academy-copy, 1.125rem)', fontWeight: 800, color: '#F8FAFC' }}>
              Ready To Test PLO, Bomb Pots &amp; Straddles Live?
            </div>
            <div style={{ fontSize: 'var(--academy-detail, 1rem)', color: '#94A3B8', marginTop: 2 }}>
              Your Exact Club Arena Table Skin, Card Back, And 4-Color Deck Follow You Straight Into Play.
            </div>
          </div>
          <a
            href="/hub/club-arena"
            style={{
              minHeight: 44,
              padding: '8px 16px',
              borderRadius: 8,
              background: 'linear-gradient(135deg, #00D4FF, #0284C7)',
              color: '#04131C',
              fontSize: 'var(--academy-copy, 1.125rem)',
              fontWeight: 800,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span>Open Club Arena Tables</span>
            <ExternalLink size={15} aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
