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
import Link from 'next/link';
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
import Card from '../../Card';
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
      { id: 'c', label: 'Broadway Straight (A-K-Q-J-9)' },
      { id: 'd', label: 'Two Pair (Kings And Nines)' },
    ],
    correctId: 'b',
    explanation:
      'In PLO you MUST use EXACTLY TWO of your four hole cards and EXACTLY THREE board cards. Because you hold only ONE spade (As), you can never combine it with four board spades. Your best legal hand is As + Kd with Ks-9s-6s: just One Pair Of Kings!',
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
      { id: 'b', label: 'One Pair Of Kings (Jack-Ten Kickers) - NO Straight!' },
      { id: 'c', label: 'Two Pair (Kings And Jacks)' },
      { id: 'd', label: 'Heart Flush' },
    ],
    correctId: 'b',
    explanation:
      'Making J-T-9-8-7 would require THREE cards from your hand (Jh, Td, 9c) and only TWO from the board (8s, 7h), which is illegal in PLO. Using two hole cards (Jh + Td) with three board cards (Kh-Kd-8s) leaves you with just One Pair Of Kings.',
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
      'Unlike Texas Holdem, you can NEVER play all five board cards in PLO. You are forced to use two hole cards (Ah + Ad) and only three board cards (Qs-Jc-Td), giving you One Pair Of Aces while any opponent with K-x or 7-x scoops with a straight.',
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
      'Even with four hearts in your hand, you can ONLY play two of them (plus two hearts on the board = 4 hearts, not 5!). Nor can you use three broadways from your hand with Jc to make a straight. Your actual best hand is just Ace-High (Ah-Kh-Jc-9h-7d)!',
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
      'Using both pairs on the board (As-Ad-Kc-Kd) requires FOUR board cards, which is illegal in PLO! Because none of your four hole cards pair the board or each other, your best legal 2+3 hand is 7s + 6d with As-Ad-Kc: just One Pair Of Aces!',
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
      'Always count carefully! Here you legally combine TWO hole cards (Qs + Jd kicker) with THREE board cards (Qc-Qd-Qh) to make Four Of A Kind Queens with a Jack kicker. The 2+3 rule is satisfied cleanly.',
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
      'Making Kings Full Of Aces requires Kh-Kd-Kc-As (FOUR board cards) plus Ah, which violates the 2+3 rule! Your best legal hand uses Ah + 9s with Kh-Kd-Kc for Three Of A Kind Kings. You would need a pocket pair in hand (like A-A or 9-9) to make a full house with board trips.',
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
      'Bingo! You hold EXACTLY TWO spades (As + 5s) and combine them with EXACTLY THREE spades on the board (Js-8s-3s) to lock up the Ace-High Nut Flush. Always verify two of the suit in your hand before betting a flush in PLO.',
  },
];

// TAB 2: 6 CLUB ARENA LIVE-VARIANT SCENARIOS (BOMB POTS, STRADDLES, RUN-IT-TWICE)
export const VARIANT_SCENARIOS = [
  {
    id: 'var-bomb-pot-one-board',
    badge: 'Double-Board Bomb Pot',
    venue: 'Club Arena · 6-Max $1/$2 (5 BB Ante Each)',
    title: 'Top Pair On Board A, Complete Air On Board B',
    prompt:
      'All 6 players ante 5 BB ($10) for a $60 Double-Board Bomb Pot with NO preflop betting. On Board A you flop Top Pair (K-9-4 with K-Q), while on Board B (J-T-8 two-tone) you have zero pair and zero draw. An opponent pots $60 and another calls.',
    options: [
      { id: 'a', label: 'Fold Immediately - Never Stack Off Fighting For Half With A Vulnerable One-Pair Hand' },
      { id: 'b', label: 'Re-Raise All-In To Protect Your Top Pair On Board A' },
      { id: 'c', label: 'Call $60 Because Top Pair Usually Wins Board A' },
      { id: 'd', label: 'Call And Hope To Backdoor A Pair On Board B' },
    ],
    correctId: 'a',
    explanation:
      'In a 6-way Double-Board Bomb Pot, you are ONLY competing for half the pot on Board A with a fragile one-pair hand that is already crushed by two pair or sets, while drawing nearly dead on Board B. Stacking off risks losing 100% to win at best 50% (or get quartered). Easy fold!',
  },
  {
    id: 'var-bomb-pot-nut-lock',
    badge: 'Double-Board Bomb Pot',
    venue: 'Club Arena · 6-Max PLO Double-Board Bomb Pot',
    title: 'Locking Up The Absolute Nuts On Board A',
    prompt:
      'In a Double-Board PLO Bomb Pot, you flop the absolute Nut Full House (Aces full of Tens) on Board A and hold a Queen-high flush draw on Board B. Facing a full-pot bet from a loose opponent, what is your strategic mindset?',
    options: [
      { id: 'a', label: 'Fold Because You Do Not Have The Nuts On Board B Yet' },
      { id: 'b', label: 'Play Aggressively - You Are Freerolling With Half The Pot Locked Up And Scoop Equity On Board B' },
      { id: 'c', label: 'Check-Fold The Turn If Board B Misses Your Flush' },
      { id: 'd', label: 'Never Raise In Double-Board Bomb Pots Unless You Have Both Nuts' },
    ],
    correctId: 'b',
    explanation:
      'Locking up the unbeatable nuts on one board transforms your risk profile: you can almost never get scooped! Putting chips in lets you freeroll your opponent for the entire pot while already guaranteeing half of every dollar that goes in.',
  },
  {
    id: 'var-utg-straddle-depth',
    badge: 'Live UTG Straddle',
    venue: 'Club Arena · $1/$2 Cash + $4 UTG Straddle',
    title: 'Effective Stack Shrinkage Under A Live Straddle',
    prompt:
      'You sit down with $200 (100 BB) at a $1/$2 table. UTG posts a live $4 straddle (2x Big Blind) every orbit. How does the straddle mathematically transform your stack depth and starting-hand selection?',
    options: [
      { id: 'a', label: 'Your Stack Depth Stays 100 BB, So Play More Speculative Suited Connectors' },
      { id: 'b', label: 'Your Effective Stack Cuts In Half To 50 BB - Favor High-Card Strength Over Low Implied-Odds Hands' },
      { id: 'c', label: 'Your Effective Stack Doubles To 200 BB Because There Is More Money In The Pot' },
      { id: 'd', label: 'Straddles Only Affect Small Blind And Big Blind Players' },
    ],
    correctId: 'b',
    explanation:
      'A $4 live straddle doubles the active big blind from $2 to $4, instantly slicing your $200 stack from 100 BB down to 50 BB effective! Shallower stacks reduce implied odds for small pairs and low suited connectors while increasing the value of big broadways and high pairs.',
  },
  {
    id: 'var-btn-mississippi-straddle',
    badge: 'Button Straddle',
    venue: 'Club Arena · $2/$5 Cash + $10 Button Straddle',
    title: 'Preflop Action Order With A Button Straddle',
    prompt:
      'The Button posts a live $10 Mississippi Straddle in a $2/$5 game. Who acts FIRST preflop, and why is the Button Straddle far stronger than an Under-The-Gun straddle?',
    options: [
      { id: 'a', label: 'UTG Still Acts First, And The Big Blind Acts Last' },
      { id: 'b', label: 'Small Blind Acts First Preflop, And The Button Acts LAST Both Preflop And Postflop' },
      { id: 'c', label: 'Cutoff Acts First Preflop And Small Blind Gets Skipped' },
      { id: 'd', label: 'Button Must Act First Preflop Because They Posted The Biggest Blind' },
    ],
    correctId: 'b',
    explanation:
      'Under standard Mississippi Straddle rules, action starts immediately left of the Button (Small Blind acts first!), giving the Button last action preflop AND postflop. That massive positional edge is why players love straddling the Button.',
  },
  {
    id: 'var-run-it-twice',
    badge: 'Run-It-Twice (RIT)',
    venue: 'Club Arena · All-In On The Flop ($400 Pot)',
    title: 'Expected Value vs. Variance When Running It Twice',
    prompt:
      'You get all-in on the flop as a 60% favorite with Top Set against a Combo Draw ($400 pot). Your opponent offers to Run-It-Twice (dealing two separate turn/river runouts for $200 each). How does Run-It-Twice affect your long-term EV?',
    options: [
      { id: 'a', label: 'It Lowers Your EV Because Your Opponent Gets Two Chances To Hit Their Draw' },
      { id: 'b', label: 'It Increases Your EV By Guaranteeing At Least One Board Holds Up' },
      { id: 'c', label: 'Your Mathematical EV Stays Identical ($240), While Your Variance (Swings) Drops Sharply' },
      { id: 'd', label: 'Club Arena Charges Double Rake Whenever Players Run It Twice' },
    ],
    correctId: 'c',
    explanation:
      'Running It Twice leaves your Expected Value 100% unchanged (60% of $400 = $240 whether dealt once or twice), and Smarter.Poker never charges extra rake for RIT. It purely smooths out variance by letting you chop more often instead of suffering huge all-or-nothing swings.',
  },
  {
    id: 'var-bomb-pot-non-nut-flush',
    badge: 'Multiway Bomb Pot Survival',
    venue: 'Club Arena · 6-Max Double-Board Bomb Pot',
    title: 'The Danger Of Non-Nut Draws Multiway',
    prompt:
      'In a 6-way Double-Board Bomb Pot, you hold 8s-7s on Board A (Ks-Qs-2d) for a low 8-high flush draw, and nothing on Board B. Why is calling big bets with a low flush draw a major leak in Bomb Pots?',
    options: [
      { id: 'a', label: 'Because With 6 Players Seeing Every Flop, Someone Frequently Holds A Higher Flush Draw (Dominated) While You Have Zero Scoop Equity' },
      { id: 'b', label: 'Because Flushes Do Not Count In Double-Board Bomb Pots' },
      { id: 'c', label: 'Because Only Board B Pays Out Flushes' },
      { id: 'd', label: 'Because 8-High Flush Draws Are Always Ahead Of Top Set' },
    ],
    correctId: 'a',
    explanation:
      'When 6 players see a free Bomb Pot flop with random hands, higher flush draws (Ace-high, Jack-high, Ten-high) show up constantly. Paying big bets with a dominated one-board draw invites reverse implied odds. Target nutted hands and two-way scoop draws instead!',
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

      recordAcademyFunnelEvent({
        eventType: 'lab_complete',
        labId: 'plo-variant-trap',
        result: `${modeName}_${accuracyPct}pct`,
        durationSec,
      });

      try {
        if (getAccessToken()) {
          await authedFetch('/api/training/academy/lab-run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              labId: 'plo-variant-trap',
              mode: modeName,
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
          labId: 'plo-variant-trap',
          mode: modeName,
          correctCount,
          totalCount,
          accuracyPct,
        });
      }
    },
    [onComplete]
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
              <p style={{ margin: '2px 0 0', fontSize: 12.5, color: '#94A3B8' }}>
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
                fontSize: 12,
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
                fontSize: 12,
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
              fontSize: 13,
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
              fontSize: 13,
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
                fontSize: 13,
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
                You MUST Use EXACTLY TWO Of Your Four Hole Cards And EXACTLY THREE Board Cards.
              </span>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8' }}>
                Hand {ploIdx + 1} Of {PLO_TRAP_SPOTS.length}
              </span>
            </div>

            {/* Club Arena Felt Stage */}
            <div
              style={{
                padding: '18px 14px',
                borderRadius: 8,
                border: '2px solid #283654',
                background:
                  arenaTheme?.feltLayers ||
                  'radial-gradient(ellipse at center, #132A2E 0%, #0D1928 70%, #0A111D 100%)',
                display: 'grid',
                gap: 16,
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
                  {ploSpot.tag}
                </span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 800,
                    padding: '4px 10px',
                    borderRadius: 6,
                    background: 'rgba(6, 16, 31, 0.84)',
                    border: '1px solid rgba(148, 163, 184, 0.32)',
                    color: '#E2E8F0',
                  }}
                >
                  <span
                    aria-hidden="true"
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
                  <span>4-Card Pot-Limit Omaha</span>
                </span>
              </div>

              {/* 5-Card Board */}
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
                  Community Board (Use Exactly 3)
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
                  {ploSpot.board.map((c) => (
                    <Card
                      key={`${ploSpot.id}-b-${c.rank}${c.suit}`}
                      rank={c.rank}
                      suit={c.suit}
                      size="small"
                      animate="none"
                      fourColorDeck={prefs.fourColorDeck}
                      cardBackUrl={arenaTheme?.cardBackUrl}
                    />
                  ))}
                </div>
              </div>

              {/* 4-Card Hero Hand */}
              <div
                style={{
                  textAlign: 'center',
                  padding: '12px 10px',
                  borderRadius: 8,
                  background: 'rgba(6, 16, 31, 0.78)',
                  border: '1px solid rgba(56, 189, 248, 0.32)',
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
                  Your 4 PLO Hole Cards (Use Exactly 2)
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
                  {ploSpot.hero.map((c) => (
                    <Card
                      key={`${ploSpot.id}-h-${c.rank}${c.suit}`}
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

            <div style={{ fontSize: 15, fontWeight: 800, color: '#F8FAFC' }}>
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
                      fontSize: 14,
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
                      <span style={{ color: '#94A3B8', fontSize: 12, marginRight: 8 }}>[{idx + 1}]</span>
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
                  fontSize: 12,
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
                  <strong style={{ fontSize: 15, color: '#F8FAFC' }}>
                    {ploChoice === ploSpot.correctId ? 'Sharp PLO Read!' : 'Watch The 2-Card PLO Rule!'}
                  </strong>
                </div>
                <p style={{ margin: '0 0 12px', fontSize: 13.5, lineHeight: 1.55, color: '#CBD5E1' }}>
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
                    fontSize: 14,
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
            <p style={{ margin: 0, maxWidth: 520, fontSize: 13.5, lineHeight: 1.55, color: '#CBD5E1' }}>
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
                  fontSize: 13.5,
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
                  fontSize: 13.5,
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
                      fontSize: 12,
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
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#BAE6FD' }}>
                    {varSpot.venue}
                  </span>
                </div>
                <h4 style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
                  {varSpot.title}
                </h4>
                <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: '#CBD5E1' }}>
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
                      fontSize: 14,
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
                      <span style={{ color: '#94A3B8', fontSize: 12, marginRight: 8 }}>[{idx + 1}]</span>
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
                  fontSize: 12,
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
                  <strong style={{ fontSize: 15, color: '#F8FAFC' }}>
                    {varChoice === varSpot.correctId ? 'Optimal Variant Adjustment!' : 'Review The Variant Edge:'}
                  </strong>
                </div>
                <p style={{ margin: '0 0 12px', fontSize: 13.5, lineHeight: 1.55, color: '#CBD5E1' }}>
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
                    fontSize: 14,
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
            <p style={{ margin: 0, maxWidth: 520, fontSize: 13.5, lineHeight: 1.55, color: '#CBD5E1' }}>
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
                fontSize: 13.5,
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
            <div style={{ fontSize: 13.5, fontWeight: 800, color: '#F8FAFC' }}>
              Ready To Test PLO, Bomb Pots &amp; Straddles Live?
            </div>
            <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 2 }}>
              Your Exact Club Arena Table Skin, Card Back, And 4-Color Deck Follow You Straight Into Play.
            </div>
          </div>
          <Link
            href="/hub/club-arena"
            style={{
              minHeight: 44,
              padding: '8px 16px',
              borderRadius: 8,
              background: 'linear-gradient(135deg, #00D4FF, #0284C7)',
              color: '#04131C',
              fontSize: 13.5,
              fontWeight: 800,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span>Open Club Arena Tables</span>
            <ExternalLink size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
