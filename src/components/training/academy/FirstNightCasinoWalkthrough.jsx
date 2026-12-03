/**
 * FirstNightCasinoWalkthrough.jsx
 * ===========================================================================
 * Interactive 6-Scene "First Night At A Casino" Etiquette Walkthrough Simulator
 * for /hub/training/academy.
 *
 * Covers the 6 real-world live cardroom moments beginners feel most nervous
 * about, with reassuring green-optimal vs warm-amber beginner-trap coach
 * feedback, localStorage persistence (`sp_academy_first_night_v1`), and a
 * direct Poker Near Me CTA upon earning the "Live Room Ready!" badge.
 * ===========================================================================
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Compass,
  MapPin,
  Play,
  RefreshCw,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { safeGetItem, safeSetItem } from '../../../lib/academy/academyPrefs';
import {
  ACADEMY_CASINO_WALKTHROUGH_KEY,
  hydrateAcademyStudyNotes,
  syncAcademyExtendedState,
} from '../../../lib/academy/studyNotesSync';
import { authedFetch, getAccessToken } from '../../../lib/authUtils';

const FIRST_NIGHT_STORAGE_KEY = 'sp_academy_first_night_v1';
const SHOT_CLOCK_SECONDS = 8;

export const DEALER_SHOT_CLOCK_CALLOUTS = Object.freeze([
  {
    id: 'clock-1-action-seat4',
    number: 1,
    ruleTag: 'Verbal Protection & Raising',
    callout: 'Action is on Seat 4. Fifteen dollars to call.',
    context: 'You are in Seat 4 holding Pocket Aces and want to raise to $45 using a single $100 chip.',
    correctId: 'announce-raise-45',
    ruling:
      'Dealer Ruling: Saying "Raise to 45" clearly before touching chips locks your exact raise size and protects you from the One-Chip Rule.',
    options: [
      {
        id: 'announce-raise-45',
        label: 'Say "Raise to 45" clearly in turn, then set your $100 chip across the line',
      },
      {
        id: 'silent-100',
        label: 'Stay silent and toss your single $100 chip forward expecting a raise',
      },
      {
        id: 'call-then-raise',
        label: 'Say "I call 15 and raise 30 more" while counting two stacks',
      },
      {
        id: 'wait-for-change',
        label: 'Slide your cards forward first to show you have a strong hand',
      },
    ],
  },
  {
    id: 'clock-2-single-25-chip',
    number: 2,
    ruleTag: 'TDA One-Chip Rule',
    callout: 'Player tosses a single $25 chip across the line silently facing a $10 bet.',
    context: 'Action is on you next and the opponent did not speak before dropping the single $25 chip.',
    correctId: 'binding-call-10',
    ruling:
      'Dealer Ruling: Under the universal One-Chip Rule (TDA Rule 45), a single silent oversized chip facing a bet is always a binding Call of $10, with $15 change returned.',
    options: [
      {
        id: 'binding-call-10',
        label: 'Treat it as a binding $10 Call (dealer returns $15 change) and act on a $10 bet',
      },
      {
        id: 'auto-raise-25',
        label: 'Treat it as an automatic raise to $25 because the chip value is $25',
      },
      {
        id: 'min-raise-20',
        label: 'Force a legal minimum raise to $20 automatically',
      },
      {
        id: 'dead-hand',
        label: 'Ask the dealer to kill the player hand for staying silent',
      },
    ],
  },
  {
    id: 'clock-3-string-motion',
    number: 3,
    ruleTag: 'String Bet & Forward Motion',
    callout: 'Seat 2 announces Raise and reaches back to their stack twice.',
    context: 'Seat 2 said "Raise" without stating a dollar total, pushed out a min-raise stack, then reached back a second time for more chips.',
    correctId: 'one-motion-ruling',
    ruling:
      'Dealer Ruling: Announcing "Raise" without a number still requires all raise chips to enter in ONE continuous forward motion. Reaching back twice is a string bet, so only the first motion stands (or minimum legal raise).',
    options: [
      {
        id: 'one-motion-ruling',
        label: 'Stop the second trip: without a stated dollar total, chips must enter in one single motion',
      },
      {
        id: 'unlimited-trips',
        label: 'Allow unlimited trips back to the stack once the word "Raise" is spoken',
      },
      {
        id: 'downgrade-fold',
        label: 'Force Seat 2 to fold their hand immediately for a string motion',
      },
      {
        id: 'force-all-in',
        label: 'Require Seat 2 to put their entire remaining stack all-in',
      },
    ],
  },
  {
    id: 'clock-4-river-nuts',
    number: 4,
    ruleTag: 'River Etiquette & Nuts Rule',
    callout: 'You hold the nuts on the river and it checks to you.',
    context: 'You are last to act on the river with the unbeatable Royal Flush after your opponent checks.',
    correctId: 'value-bet-promptly',
    ruling:
      'Dealer Ruling: Bet promptly for value without stalling. Checking back the absolute nuts last to act on the river triggers a soft-play penalty in tournaments (TDA Rule 55) and leaves free value behind.',
    options: [
      {
        id: 'value-bet-promptly',
        label: 'Announce a clear value bet promptly (never slowroll or check back the nuts last to act)',
      },
      {
        id: 'check-back-friendly',
        label: 'Check back smoothly to avoid embarrassing your opponent',
      },
      {
        id: 'tank-30-seconds',
        label: 'Pretend to agonize for 30 seconds before flipping your cards over early',
      },
      {
        id: 'show-one-card',
        label: 'Flash one Ace to your neighbor and ask if you should bet',
      },
    ],
  },
  {
    id: 'clock-5-all-in-turn',
    number: 5,
    ruleTag: 'All-In Card Reveal',
    callout: 'Two players are all-in on the turn and the dealer asks to see cards.',
    context: 'You and one opponent are all-in with no side action remaining before the river card is dealt.',
    correctId: 'table-both-cards',
    ruling:
      'Dealer Ruling: Once all betting is complete in an all-in showdown, immediately table BOTH hole cards face-up flat on the felt so the dealer can verify hands and deal the river cleanly.',
    options: [
      {
        id: 'table-both-cards',
        label: 'Immediately table both hole cards face-up flat on the felt before the river lands',
      },
      {
        id: 'hide-until-river',
        label: 'Keep your cards face-down until after the river card hits the board',
      },
      {
        id: 'verbally-announce-only',
        label: 'Verbally announce your hand without turning your cards face-up',
      },
      {
        id: 'toss-toward-muck',
        label: 'Slide your cards face-down toward the dealer so only the dealer sees them',
      },
    ],
  },
]);

export const FIRST_NIGHT_SCENES = Object.freeze([
  {
    id: 'scene-1-podium',
    number: 1,
    title: 'Walking Up To The Podium',
    subtitle: 'Joining The 1/2 Waitlist & Checking Board Etiquette',
    scenario:
      'You walk into a live poker room for the first time. A board shows two 1/2 No-Limit tables running and a short waitlist. What is the smoothest way to get seated?',
    optimalId: 'podium-checkin',
    choices: [
      {
        id: 'sit-empty',
        label: 'Walk directly to an open chair at a running 1/2 table and sit down',
        feedback:
          'Beginner Trap: Never claim an open seat on your own. That seat may belong to someone on break or next on the waitlist. Always check in with the podium brush first.',
      },
      {
        id: 'podium-checkin',
        label: 'Tell the podium desk your first name and ask to be added to the 1/2 No-Limit list',
        feedback:
          'Perfect! Simply give your first name (or initials), confirm the stake, and ask if you should buy chips now or wait until your name is called.',
      },
      {
        id: 'ask-dealer',
        label: 'Tap a seated dealer on the shoulder mid-hand to ask for a seat',
        feedback:
          'Beginner Trap: Dealers manage the active pot and cannot add names to the board. The podium desk (brush) handles all seating smoothly.',
      },
      {
        id: 'wait-silently',
        label: 'Stand behind the rail without signing up and hope someone waves you over',
        feedback:
          'Beginner Trap: Without your name on the board, the brush will seat newer arrivals ahead of you. Always check in at the podium first.',
      },
    ],
  },
  {
    id: 'scene-2-chips',
    number: 2,
    title: 'Buying Chips At The Cage Or Brush',
    subtitle: 'Table Buy-In Minimums & Keeping Large Chips Visible',
    scenario:
      'Your name is called for Seat 4 at 1/2 No-Limit (standard 100BB buy-in). You pick up your chips and walk to the table. How should you arrange your stack?',
    optimalId: 'visible-big-chips',
    choices: [
      {
        id: 'visible-big-chips',
        label: 'Stack chips cleanly in neat stacks of 20 with your highest-denomination chips clearly visible in front',
        feedback:
          'Pro habit right away! Stacking in 20s makes counting effortless, and cardroom rules require your largest chips to remain clearly visible at all times.',
      },
      {
        id: 'hide-green',
        label: 'Tuck your larger chips behind tall stacks of smaller chips so nobody knows your stack size',
        feedback:
          'Beginner Trap: Hiding high-value chips violates standard cardroom rules (TDA Rule 25). Every player at the table has the right to clearly see your stack.',
      },
      {
        id: 'pile-loose',
        label: 'Dump all chips into one loose unsorted pile and keep extra chips in your pocket for later',
        feedback:
          'Beginner Trap: Loose piles slow down pot counts, and adding or removing chips from your pocket mid-session ("going south") is strictly prohibited.',
      },
      {
        id: 'keep-rack',
        label: 'Leave your entire buy-in sitting inside the plastic chip rack throughout the session',
        feedback:
          'Beginner Trap: Players must remove chips from the rack onto the felt once seated so the dealer and opponents can clearly see active chips in play.',
      },
    ],
  },
  {
    id: 'scene-3-seat-blinds',
    number: 3,
    title: 'Taking Your Seat & Blinds',
    subtitle: 'Waiting For The Big Blind vs. Posting Behind',
    scenario:
      'You sit down in Seat 4 just as the Button is two seats to your right. The dealer asks if you want to post a Big Blind now or wait for the Big Blind. What saves you chips?',
    optimalId: 'wait-bb',
    choices: [
      {
        id: 'wait-bb',
        label: 'Say "I will wait for the Big Blind, thank you" and relax for a few hands while watching table flow',
        feedback:
          'Smartest beginner move! Waiting for the Big Blind saves a dead blind payment and gives you 2-3 calm minutes to watch the dealer pace and table rhythm.',
      },
      {
        id: 'post-immediately',
        label: 'Post extra blinds out of position immediately so nobody thinks you are slow',
        feedback:
          'Beginner Trap: Posting early out of position puts dead chips into the pot with random cards. Regulars wait for the Big Blind all the time - nobody minds.',
      },
      {
        id: 'demand-button',
        label: 'Ask the dealer to move the Dealer Button directly to your seat for your first hand',
        feedback:
          'Beginner Trap: The Button always rotates clockwise seat by seat. Simply wait patiently until the Big Blind reaches you.',
      },
      {
        id: 'post-both-blinds',
        label: 'Offer to pay both the Small Blind and Big Blind together out of turn to join faster',
        feedback:
          'Beginner Trap: Paying extra dead blinds immediately lowers your starting stack before you even see a playable hand. Waiting two hands is always free.',
      },
    ],
  },
  {
    id: 'scene-4-verbal-raises',
    number: 4,
    title: 'Verbalizing Raises & Avoiding String Bets',
    subtitle: 'One-Chip Rule & Saying "Raise" Before Touching Chips',
    scenario:
      'A player bets 10 units on the flop. You have Top Pair and want to raise to 30 using a single large 100-unit chip. How do you guarantee your raise stands?',
    optimalId: 'say-raise-first',
    choices: [
      {
        id: 'silent-chip',
        label: 'Stay silent and drop your single 100-unit chip cleanly across the betting line',
        feedback:
          'Beginner Trap: Under the universal One-Chip Rule, dropping one oversized chip silently facing a bet is ALWAYS a binding call of 10, never a raise.',
      },
      {
        id: 'two-trips',
        label: 'Push 10 units forward to call, then reach back to your stack to add 20 more',
        feedback:
          'Beginner Trap: Reaching back twice without speaking first is an illegal String Bet - only the initial 10-unit call will be allowed.',
      },
      {
        id: 'say-raise-first',
        label: 'Wait for your turn, clearly announce "Raise to 30," and then place your chip forward',
        feedback:
          'Flawless! Verbal declarations in turn are binding and protect you 100% from both the One-Chip Rule and accidental String Bets.',
      },
      {
        id: 'say-call-and-raise',
        label: 'Say "I call your 10, and I raise you 20 more" before sliding your chip out',
        feedback:
          'Beginner Trap: In real poker rooms, saying "I call" first binds you to a call only! Never say the movie phrase "I see your bet and raise" - simply say "Raise to 30."',
      },
    ],
  },
  {
    id: 'scene-5-protect-cards',
    number: 5,
    title: 'Protecting Your Cards & Acting In Turn',
    subtitle: 'Card Protector, Clean Action & Never Splashing The Pot',
    scenario:
      'You are dealt Pocket Kings in Middle Position. Action is still on the player to your right who is thinking. What is the right live-table posture?',
    optimalId: 'protect-and-wait',
    choices: [
      {
        id: 'protect-and-wait',
        label: 'Keep a chip resting on your cards, wait for action to reach you, and place chips neatly in front of your seat',
        feedback:
          'Exact pro etiquette! Placing a chip on your cards prevents accidental dealer sweeps, waiting preserves fairness, and neat bets never splash the pot.',
      },
      {
        id: 'splash-early',
        label: 'Toss your raise straight into the center pile while your neighbor is still deciding to speed things up',
        feedback:
          'Beginner Trap: Acting out of turn leaks free information and tossing chips into the center ("splashing the pot") makes it impossible for the dealer to verify your bet.',
      },
      {
        id: 'lift-high',
        label: 'Hold your cards up off the table so you can inspect them comfortably before your turn',
        feedback:
          'Beginner Trap: Lifting cards off the felt exposes them to neighbors. Always peek discreetly with both cards flat on the felt cupped by your hands.',
      },
      {
        id: 'announce-out-of-turn',
        label: 'Say "I am raising when it gets to me" so your neighbor folds faster',
        feedback:
          'Beginner Trap: Announcing your future action out of turn violates table etiquette and may even bind your action while giving opponents free information.',
      },
    ],
  },
  {
    id: 'scene-6-tip-colorup',
    number: 6,
    title: 'Tipping The Dealer & Coloring Up To Leave',
    subtitle: 'Standard Winning-Pot Toke & Smoothly Leaving The Table',
    scenario:
      'You win a nice pot and decide it is a great time to wrap up your first live session. How do you tip and leave smoothly?',
    optimalId: 'toke-and-colorup',
    choices: [
      {
        id: 'toke-and-colorup',
        label: 'Slide a standard 1-unit chip to the dealer after winning a pot, finish your orbit, and ask the dealer to color up small chips',
        feedback:
          'Class act! A single small chip (standard $1-unit equivalent toke) on won pots is customary, and asking the dealer for a rack or color-up between hands keeps the table moving.',
      },
      {
        id: 'grab-midhand',
        label: 'Rack up your chips and walk away while your hand is still live in the middle of a pot',
        feedback:
          'Beginner Trap: Always finish the active hand (or fold cleanly) before racking up. Leaving between hands after the Button passes is great etiquette.',
      },
      {
        id: 'leave-tip-in-pot',
        label: 'Leave chips scattered across the betting line without telling the dealer you are leaving',
        feedback:
          'Beginner Trap: Clearly say "Good game everyone, I am heading out" and ask for a chip rack so the brush can call the next player on the waitlist.',
      },
      {
        id: 'pocket-chips-slowly',
        label: 'Quietly pocket half your chips for a few orbits before standing up to leave',
        feedback:
          'Beginner Trap: Removing chips from your active stack while continuing to play ("going south") is against every cardroom rule. Rack up cleanly all at once when done.',
      },
    ],
  },
]);

function loadSavedWalkthrough() {
  const candidates = [
    safeGetItem(ACADEMY_CASINO_WALKTHROUGH_KEY),
    safeGetItem(FIRST_NIGHT_STORAGE_KEY),
  ];
  let merged = null;
  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        merged = {
          ...(merged || {}),
          ...parsed,
          picks: {
            ...((merged && merged.picks) || {}),
            ...(parsed.picks && typeof parsed.picks === 'object' ? parsed.picks : {}),
          },
          shotClockPicks: {
            ...((merged && merged.shotClockPicks) || {}),
            ...(parsed.shotClockPicks && typeof parsed.shotClockPicks === 'object'
              ? parsed.shotClockPicks
              : {}),
          },
          completed: Boolean(merged?.completed || parsed.completed),
          shotClockCompleted: Boolean(merged?.shotClockCompleted || parsed.shotClockCompleted),
          shotClockBestScore: Math.max(
            Number(merged?.shotClockBestScore || 0),
            Number(parsed.shotClockBestScore || 0)
          ),
        };
      }
    } catch {
      // Ignore corrupt local snapshot
    }
  }
  return merged;
}

export default function FirstNightCasinoWalkthrough({ onClose = null }) {
  const [activeTab, setActiveTab] = useState('walkthrough'); // 'walkthrough' | 'shotclock'
  const [sceneIdx, setSceneIdx] = useState(0);
  const [picks, setPicks] = useState({});
  const [completedSaved, setCompletedSaved] = useState(false);
  const [showComplete, setShowComplete] = useState(false);

  // Spoken Live Dealer Shot-Clock state
  const [clockIdx, setClockIdx] = useState(0);
  const [clockStarted, setClockStarted] = useState(false);
  const [clockTimeLeft, setClockTimeLeft] = useState(SHOT_CLOCK_SECONDS);
  const [clockPicks, setClockPicks] = useState({});
  const [clockBestScore, setClockBestScore] = useState(0);
  const [clockMuted, setClockMuted] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [clockFinished, setClockFinished] = useState(false);
  const clockIntervalRef = useRef(null);
  const picksRef = useRef(picks);
  picksRef.current = picks;
  const completedSavedRef = useRef(completedSaved);
  completedSavedRef.current = completedSaved;
  const clockPicksRef = useRef(clockPicks);
  clockPicksRef.current = clockPicks;
  const clockBestScoreRef = useRef(clockBestScore);
  clockBestScoreRef.current = clockBestScore;
  const clockFinishedRef = useRef(clockFinished);
  clockFinishedRef.current = clockFinished;

  const pushWalkthroughCloudState = useCallback(
    ({
      nextPicks = picksRef.current,
      nextCompleted = completedSavedRef.current,
      nextClockPicks = clockPicksRef.current,
      nextClockBest = clockBestScoreRef.current,
      nextClockFinished = clockFinishedRef.current,
    } = {}) => {
      const optScore = FIRST_NIGHT_SCENES.filter((s) => nextPicks[s.id] === s.optimalId).length;
      const curClockScore = DEALER_SHOT_CLOCK_CALLOUTS.filter(
        (item) => nextClockPicks[item.id] === item.correctId
      ).length;
      const bestClock = Math.max(Number(nextClockBest || 0), curClockScore);
      const nowIso = new Date().toISOString();
      const nextState = {
        completed: Boolean(nextCompleted),
        optimalScore: optScore,
        totalScenes: FIRST_NIGHT_SCENES.length,
        picks: nextPicks,
        shotClockPicks: nextClockPicks,
        shotClockBestScore: bestClock,
        shotClockCompleted: Boolean(nextClockFinished),
        updatedAt: nowIso,
        ...(nextCompleted ? { completedAt: nowIso } : {}),
      };
      safeSetItem(FIRST_NIGHT_STORAGE_KEY, JSON.stringify(nextState));
      syncAcademyExtendedState({ casinoWalkthrough: nextState });
      return nextState;
    },
    []
  );

  const stopDealerSpeech = useCallback(() => {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Ignore speech cleanup errors in restricted runtimes
    }
  }, []);

  const clearClockTimer = useCallback(() => {
    if (clockIntervalRef.current !== null) {
      clearInterval(clockIntervalRef.current);
      clockIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    const saved = loadSavedWalkthrough();
    if (saved) {
      if (saved.picks && typeof saved.picks === 'object' && Object.keys(saved.picks).length > 0) {
        setPicks(saved.picks);
        picksRef.current = saved.picks;
      }
      if (saved.completed) {
        setCompletedSaved(true);
        completedSavedRef.current = true;
        setShowComplete(true);
      }
      if (Number(saved.shotClockBestScore) > 0) {
        const best = Number(saved.shotClockBestScore);
        setClockBestScore(best);
        clockBestScoreRef.current = best;
      }
    }
    try {
      setSpeechSupported(
        typeof window !== 'undefined' &&
          'speechSynthesis' in window &&
          Boolean(window.speechSynthesis) &&
          typeof window.SpeechSynthesisUtterance !== 'undefined'
      );
    } catch {
      setSpeechSupported(false);
    }

    // Hydrate cross-device walkthrough & Shot-Clock state from cloud when signed in
    if (getAccessToken()) {
      hydrateAcademyStudyNotes({
        authedFetchFn: authedFetch,
        getAccessTokenFn: getAccessToken,
      })
        .then((res) => {
          if (!active || !res?.synced) return;
          const cw = res.casinoWalkthrough;
          if (!cw || typeof cw !== 'object' || Object.keys(cw).length === 0) return;
          if (cw.picks && typeof cw.picks === 'object' && Object.keys(cw.picks).length > 0) {
            const mergedPicks = { ...picksRef.current, ...cw.picks };
            picksRef.current = mergedPicks;
            setPicks(mergedPicks);
          }
          if (cw.completed) {
            completedSavedRef.current = true;
            setCompletedSaved(true);
            setShowComplete(true);
          }
          const remoteBest = Number(cw.shotClockBestScore || 0);
          if (remoteBest > clockBestScoreRef.current) {
            clockBestScoreRef.current = remoteBest;
            setClockBestScore(remoteBest);
          }
        })
        .catch(() => {
          // Non-blocking cloud hydration fallback
        });
    }

    return () => {
      active = false;
      clearClockTimer();
      stopDealerSpeech();
    };
  }, [clearClockTimer, stopDealerSpeech]);

  const currentCallout = DEALER_SHOT_CLOCK_CALLOUTS[clockIdx] || DEALER_SHOT_CLOCK_CALLOUTS[0];
  const currentClockPick = clockPicks[currentCallout.id] || null;
  const clockScore = DEALER_SHOT_CLOCK_CALLOUTS.filter(
    (item) => clockPicks[item.id] === item.correctId
  ).length;
  const isCurrentClockCorrect =
    currentClockPick !== null && currentClockPick === currentCallout.correctId;
  const isCurrentClockTimeout = currentClockPick === '__timeout__';

  useEffect(() => {
    if (activeTab !== 'shotclock' || !clockStarted || currentClockPick !== null || clockFinished) {
      clearClockTimer();
      return undefined;
    }
    clockIntervalRef.current = setInterval(() => {
      setClockTimeLeft((prev) => {
        if (prev <= 1) {
          clearClockTimer();
          if (!clockPicksRef.current[currentCallout.id]) {
            const nextClockPicks = { ...clockPicksRef.current, [currentCallout.id]: '__timeout__' };
            clockPicksRef.current = nextClockPicks;
            setClockPicks(nextClockPicks);
            pushWalkthroughCloudState({ nextClockPicks });
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      clearClockTimer();
    };
  }, [
    activeTab,
    clockStarted,
    currentClockPick,
    clockFinished,
    currentCallout.id,
    clearClockTimer,
    pushWalkthroughCloudState,
  ]);

  function speakDealerLine(text) {
    if (clockMuted || !speechSupported || typeof window === 'undefined') return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new window.SpeechSynthesisUtterance(text);
      utterance.lang = 'en-US';
      utterance.rate = 1.0;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Graceful text-only fallback if speech fails
    }
  }

  function handleStartDealerCallout() {
    clearClockTimer();
    setClockTimeLeft(SHOT_CLOCK_SECONDS);
    setClockStarted(true);
    speakDealerLine(currentCallout.callout);
  }

  function handlePickClockOption(optionId) {
    if (!clockStarted || currentClockPick !== null) return;
    clearClockTimer();
    stopDealerSpeech();
    const nextClockPicks = { ...clockPicksRef.current, [currentCallout.id]: optionId };
    clockPicksRef.current = nextClockPicks;
    setClockPicks(nextClockPicks);
    const nextScore = DEALER_SHOT_CLOCK_CALLOUTS.filter(
      (item) => nextClockPicks[item.id] === item.correctId
    ).length;
    const nextBest = Math.max(clockBestScoreRef.current, nextScore);
    if (nextBest > clockBestScoreRef.current) {
      clockBestScoreRef.current = nextBest;
      setClockBestScore(nextBest);
    }
    pushWalkthroughCloudState({ nextClockPicks, nextClockBest: nextBest });
  }

  function handleNextClockCallout() {
    clearClockTimer();
    stopDealerSpeech();
    if (clockIdx < DEALER_SHOT_CLOCK_CALLOUTS.length - 1) {
      setClockIdx((prev) => prev + 1);
      setClockStarted(false);
      setClockTimeLeft(SHOT_CLOCK_SECONDS);
    } else {
      setClockFinished(true);
      clockFinishedRef.current = true;
      setClockStarted(false);
      pushWalkthroughCloudState({ nextClockFinished: true });
    }
  }

  function handleResetShotClock() {
    clearClockTimer();
    stopDealerSpeech();
    setClockIdx(0);
    setClockStarted(false);
    setClockTimeLeft(SHOT_CLOCK_SECONDS);
    setClockPicks({});
    setClockFinished(false);
  }

  function handleSwitchMode(nextTab) {
    clearClockTimer();
    stopDealerSpeech();
    setActiveTab(nextTab);
  }

  const currentScene = FIRST_NIGHT_SCENES[sceneIdx] || FIRST_NIGHT_SCENES[0];
  const selectedId = picks[currentScene.id] || null;
  const selectedChoice = currentScene.choices.find((c) => c.id === selectedId) || null;
  const isOptimal = selectedId !== null && selectedId === currentScene.optimalId;

  const optimalScore = FIRST_NIGHT_SCENES.filter((s) => picks[s.id] === s.optimalId).length;
  const answeredCount = FIRST_NIGHT_SCENES.filter((s) => Boolean(picks[s.id])).length;

  function handleSelectChoice(choiceId) {
    if (picks[currentScene.id]) return;
    const nextPicks = { ...picks, [currentScene.id]: choiceId };
    picksRef.current = nextPicks;
    setPicks(nextPicks);

    const allDone = FIRST_NIGHT_SCENES.every((s) => Boolean(nextPicks[s.id]));
    const nextCompleted = completedSavedRef.current || allDone;
    if (allDone) {
      completedSavedRef.current = true;
      setCompletedSaved(true);
    }
    pushWalkthroughCloudState({ nextPicks, nextCompleted });
  }

  function handleNextScene() {
    if (sceneIdx < FIRST_NIGHT_SCENES.length - 1) {
      setSceneIdx((prev) => prev + 1);
    } else {
      setShowComplete(true);
    }
  }

  function handleReplay() {
    setPicks({});
    setSceneIdx(0);
    setShowComplete(false);
  }

  return (
    <section
      aria-labelledby="first-night-walkthrough-heading"
      style={{
        padding: 20,
        borderRadius: 8,
        background:
          'linear-gradient(135deg, rgba(11, 18, 32, 0.97) 0%, rgba(6, 16, 31, 0.96) 60%, rgba(0, 212, 255, 0.1) 100%)',
        border: '1px solid rgba(56, 189, 248, 0.38)',
        display: 'grid',
        gap: 14,
      }}
    >
      {/* Header Row */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 10,
        }}
      >
        <div style={{ display: 'grid', gap: 4 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              fontWeight: 800,
              color: '#38BDF8',
              textTransform: 'uppercase',
            }}
          >
            <Compass size={14} aria-hidden="true" />
            <span>
              First Night At A Casino · {showComplete ? 'All 6 Scenes Complete' : `Scene ${sceneIdx + 1} Of 6`}
            </span>
          </div>
          <h2
            id="first-night-walkthrough-heading"
            style={{ margin: 0, fontSize: 19, fontWeight: 900, color: '#F8FAFC' }}
          >
            Live Cardroom Etiquette Walkthrough Simulator
          </h2>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {completedSaved && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '5px 10px',
                borderRadius: 6,
                background: 'rgba(74, 222, 128, 0.16)',
                border: '1px solid rgba(74, 222, 128, 0.45)',
                color: '#86EFAC',
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              <Award size={14} color="#4ADE80" aria-hidden="true" />
              <span>Live Room Ready!</span>
            </span>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close First Night Walkthrough"
              style={{
                minHeight: 36,
                minWidth: 36,
                borderRadius: 6,
                border: '1px solid rgba(148, 163, 184, 0.28)',
                background: 'rgba(255, 255, 255, 0.04)',
                color: '#CBD5E1',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Mode Switcher: 6-Scene Walkthrough vs Spoken Live Dealer Shot-Clock */}
      <div
        role="tablist"
        aria-label="Live Casino Rehearsal Mode"
        style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'walkthrough'}
            onClick={() => handleSwitchMode('walkthrough')}
            style={{
              minHeight: 40,
              padding: '0 14px',
              borderRadius: 6,
              border: activeTab === 'walkthrough' ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.28)',
              background: activeTab === 'walkthrough' ? 'rgba(0, 212, 255, 0.18)' : '#06101F',
              color: activeTab === 'walkthrough' ? '#FFFFFF' : '#CBD5E1',
              fontSize: 12.5,
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Compass size={14} aria-hidden="true" />
            <span>6-Scene Walkthrough</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'shotclock'}
            onClick={() => handleSwitchMode('shotclock')}
            style={{
              minHeight: 40,
              padding: '0 14px',
              borderRadius: 6,
              border: activeTab === 'shotclock' ? '1px solid #4ADE80' : '1px solid rgba(148, 163, 184, 0.28)',
              background: activeTab === 'shotclock' ? 'rgba(74, 222, 128, 0.18)' : '#06101F',
              color: activeTab === 'shotclock' ? '#86EFAC' : '#CBD5E1',
              fontSize: 12.5,
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Clock size={14} aria-hidden="true" />
            <span>Spoken Live Dealer Shot-Clock ({clockScore}/5 Live Ready)</span>
          </button>
        </div>

        {activeTab === 'shotclock' && (
          <button
            type="button"
            aria-pressed={clockMuted}
            onClick={() => {
              setClockMuted((prev) => {
                const next = !prev;
                if (next) stopDealerSpeech();
                return next;
              });
            }}
            style={{
              minHeight: 36,
              padding: '0 12px',
              borderRadius: 6,
              border: '1px solid rgba(56, 189, 248, 0.34)',
              background: '#06101F',
              color: '#BAE6FD',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {clockMuted || !speechSupported ? (
              <VolumeX size={14} aria-hidden="true" />
            ) : (
              <Volume2 size={14} aria-hidden="true" />
            )}
            <span>
              {!speechSupported ? 'Text Fallback Mode' : clockMuted ? 'Voice Muted' : 'Dealer Voice On'}
            </span>
          </button>
        )}
      </div>

      {activeTab === 'shotclock' ? (
        <div
          style={{
            padding: 16,
            borderRadius: 6,
            background: '#06101F',
            border: '1px solid rgba(0, 212, 255, 0.32)',
            display: 'grid',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div style={{ display: 'grid', gap: 2 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
                Spoken Live Dealer Shot-Clock · Callout {clockIdx + 1} Of {DEALER_SHOT_CLOCK_CALLOUTS.length}
              </span>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: '#F8FAFC' }}>
                Beat The 8-Second Table Clock On Live Dealer Rulings
              </h3>
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <span
                style={{
                  padding: '5px 10px',
                  borderRadius: 6,
                  background: 'rgba(74, 222, 128, 0.14)',
                  border: '1px solid rgba(74, 222, 128, 0.4)',
                  color: '#86EFAC',
                  fontSize: 12,
                  fontWeight: 800,
                }}
              >
                <span>
                  {clockScore}/5 Live Ready
                  {clockBestScore > 0 ? ` · Best ${clockBestScore}/5` : ''}
                </span>
              </span>
              <span
                role="timer"
                aria-label={`${clockTimeLeft} seconds remaining`}
                style={{
                  padding: '5px 10px',
                  borderRadius: 6,
                  background:
                    clockTimeLeft <= 3 && clockStarted && currentClockPick === null
                      ? 'rgba(248, 113, 113, 0.2)'
                      : 'rgba(0, 212, 255, 0.14)',
                  border:
                    clockTimeLeft <= 3 && clockStarted && currentClockPick === null
                      ? '1px solid #F87171'
                      : '1px solid rgba(0, 212, 255, 0.42)',
                  color:
                    clockTimeLeft <= 3 && clockStarted && currentClockPick === null
                      ? '#FCA5A5'
                      : '#00D4FF',
                  fontSize: 13,
                  fontWeight: 900,
                  fontVariantNumeric: 'tabular-nums',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Clock size={14} aria-hidden="true" />
                <span>{clockTimeLeft}s</span>
              </span>
            </div>
          </div>

          {clockFinished ? (
            <div
              style={{
                padding: 16,
                borderRadius: 6,
                background: '#0B1220',
                border: '1px solid rgba(74, 222, 128, 0.42)',
                display: 'grid',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <ShieldCheck size={22} color="#4ADE80" aria-hidden="true" />
                <div>
                  <div style={{ fontSize: 12, fontWeight: 800, color: '#4ADE80', textTransform: 'uppercase' }}>
                    Spoken Shot-Clock Complete
                  </div>
                  <strong style={{ fontSize: 18, color: '#F8FAFC' }}>
                    Final Score: {clockScore}/5 Live Ready
                  </strong>
                </div>
              </div>
              <p style={{ margin: 0, fontSize: 13.5, color: '#CBD5E1', lineHeight: 1.55 }}>
                {clockScore >= 4
                  ? 'Ice-cold live composure! You handled verbal declarations, the One-Chip Rule, string motions, river etiquette, and all-in card reveals under an 8-second clock.'
                  : 'Solid rehearsal! Run the 5 dealer callouts one more time until all 5 verbal and chip rules feel automatic before sitting down at a live table.'}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button
                  type="button"
                  onClick={handleResetShotClock}
                  style={{
                    minHeight: 42,
                    padding: '0 16px',
                    borderRadius: 6,
                    border: 'none',
                    background: '#00D4FF',
                    color: '#06101F',
                    fontWeight: 800,
                    fontSize: 13.5,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>Replay Spoken Shot-Clock</span>
                </button>
                <Link
                  href="/hub/poker-near-me/lobby?stakes=1-2"
                  style={{
                    minHeight: 42,
                    padding: '0 14px',
                    borderRadius: 6,
                    background: 'rgba(74, 222, 128, 0.16)',
                    border: '1px solid rgba(74, 222, 128, 0.45)',
                    color: '#86EFAC',
                    fontWeight: 800,
                    fontSize: 13,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <MapPin size={14} aria-hidden="true" />
                  <span>Find A Beginner-Friendly $1/$2 Room Near You</span>
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* Shot-Clock Progress Bar */}
              <div
                style={{
                  height: 8,
                  borderRadius: 4,
                  background: 'rgba(148, 163, 184, 0.18)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${(clockTimeLeft / SHOT_CLOCK_SECONDS) * 100}%`,
                    height: '100%',
                    background: clockTimeLeft <= 3 ? '#F87171' : '#00D4FF',
                    transition: 'width 0.35s linear',
                  }}
                />
              </div>

              {/* Dealer Callout Prompt Box */}
              <div
                style={{
                  padding: 14,
                  borderRadius: 6,
                  background: '#0B1220',
                  border: '1px solid rgba(56, 189, 248, 0.28)',
                  display: 'grid',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
                    {currentCallout.ruleTag}
                  </span>
                  {!clockStarted ? (
                    <button
                      type="button"
                      onClick={handleStartDealerCallout}
                      style={{
                        minHeight: 40,
                        padding: '0 16px',
                        borderRadius: 6,
                        border: 'none',
                        background: '#00D4FF',
                        color: '#06101F',
                        fontSize: 13,
                        fontWeight: 900,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Play size={14} aria-hidden="true" />
                      <span>Start Dealer Callout</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => speakDealerLine(currentCallout.callout)}
                      disabled={clockMuted || !speechSupported}
                      style={{
                        minHeight: 36,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: '1px solid rgba(0, 212, 255, 0.38)',
                        background: 'rgba(0, 212, 255, 0.12)',
                        color: '#BAE6FD',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: clockMuted || !speechSupported ? 'not-allowed' : 'pointer',
                        opacity: clockMuted || !speechSupported ? 0.5 : 1,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <Volume2 size={13} aria-hidden="true" />
                      <span>Replay Callout Voice</span>
                    </button>
                  )}
                </div>

                {clockStarted ? (
                  <>
                    <div style={{ fontSize: 16, fontWeight: 900, color: '#F8FAFC', lineHeight: 1.45 }}>
                      &ldquo;{currentCallout.callout}&rdquo;
                    </div>
                    <p style={{ margin: 0, fontSize: 13.5, color: '#CBD5E1', lineHeight: 1.5 }}>
                      {currentCallout.context}
                    </p>
                  </>
                ) : (
                  <p style={{ margin: 0, fontSize: 13.5, color: '#CBD5E1', lineHeight: 1.55 }}>
                    Press <strong>Start Dealer Callout</strong> To Hear The Live Table Dealer Announcement Aloud (With Instant On-Screen Text) And Answer Before The 8-Second Shot Clock Hits 0.
                  </p>
                )}
              </div>

              {/* Response Choices (unlocked once callout starts) */}
              {clockStarted && (
                <div style={{ display: 'grid', gap: 8 }}>
                  {currentCallout.options.map((opt, idx) => {
                    const isPicked = currentClockPick === opt.id;
                    const isRight = opt.id === currentCallout.correctId;
                    const revealed = currentClockPick !== null;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={revealed}
                        onClick={() => handlePickClockOption(opt.id)}
                        style={{
                          minHeight: 46,
                          padding: '10px 14px',
                          borderRadius: 6,
                          textAlign: 'left',
                          fontSize: 13.5,
                          fontWeight: 600,
                          lineHeight: 1.45,
                          cursor: revealed ? 'default' : 'pointer',
                          border:
                            revealed && isRight
                              ? '1px solid #4ADE80'
                              : isPicked && !isRight
                                ? '1px solid #F87171'
                                : '1px solid rgba(148, 163, 184, 0.25)',
                          background:
                            revealed && isRight
                              ? 'rgba(74, 222, 128, 0.16)'
                              : isPicked && !isRight
                                ? 'rgba(248, 113, 113, 0.16)'
                                : 'rgba(255, 255, 255, 0.03)',
                          color: '#F8FAFC',
                        }}
                      >
                        <span style={{ color: '#94A3B8', fontWeight: 800, marginRight: 8 }}>
                          {idx + 1}.
                        </span>
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Instant Dealer Ruling Feedback */}
              {currentClockPick !== null && (
                <div
                  role="status"
                  aria-live="polite"
                  style={{
                    padding: 14,
                    borderRadius: 6,
                    background: isCurrentClockCorrect
                      ? 'rgba(74, 222, 128, 0.12)'
                      : 'rgba(248, 113, 113, 0.14)',
                    border: isCurrentClockCorrect
                      ? '1px solid rgba(74, 222, 128, 0.42)'
                      : '1px solid rgba(248, 113, 113, 0.45)',
                    display: 'grid',
                    gap: 8,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 14,
                      fontWeight: 800,
                      color: isCurrentClockCorrect ? '#86EFAC' : '#FCA5A5',
                    }}
                  >
                    {isCurrentClockCorrect ? (
                      <CheckCircle2 size={17} aria-hidden="true" />
                    ) : (
                      <AlertTriangle size={17} aria-hidden="true" />
                    )}
                    <span>
                      {isCurrentClockCorrect
                        ? `Sharp Live Response! (${clockTimeLeft}s Left On Shot Clock)`
                        : isCurrentClockTimeout
                          ? 'Shot Clock Expired (0s) - Review The Official Dealer Ruling'
                          : 'Rookie Mistake Caught - Review The Official Dealer Ruling'}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: 13.5, color: '#E2E8F0', lineHeight: 1.55 }}>
                    {currentCallout.ruling}
                  </p>
                  <div>
                    <button
                      type="button"
                      onClick={handleNextClockCallout}
                      style={{
                        minHeight: 42,
                        padding: '0 16px',
                        borderRadius: 6,
                        border: 'none',
                        background: '#00D4FF',
                        color: '#06101F',
                        fontWeight: 800,
                        fontSize: 13.5,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <span>
                        {clockIdx < DEALER_SHOT_CLOCK_CALLOUTS.length - 1
                          ? `Next Dealer Callout (${clockIdx + 2} Of 5)`
                          : 'See Final Shot-Clock Score'}
                      </span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
      <>
      {/* 6-Scene Step Progress Strip */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {FIRST_NIGHT_SCENES.map((sc, idx) => {
            const picked = picks[sc.id];
            const right = picked === sc.optimalId;
            const active = !showComplete && idx === sceneIdx;
            const clickable = Boolean(picked) || idx <= answeredCount;
            return (
              <button
                key={sc.id}
                type="button"
                disabled={!clickable}
                onClick={() => {
                  if (!clickable) return;
                  setShowComplete(false);
                  setSceneIdx(idx);
                }}
                style={{
                  minHeight: 32,
                  padding: '0 10px',
                  borderRadius: 5,
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: clickable ? 'pointer' : 'default',
                  border: picked
                    ? right
                      ? '1px solid #4ADE80'
                      : '1px solid #F87171'
                    : active
                      ? '1px solid #00D4FF'
                      : '1px solid rgba(148, 163, 184, 0.22)',
                  background: picked
                    ? right
                      ? 'rgba(74, 222, 128, 0.16)'
                      : 'rgba(248, 113, 113, 0.16)'
                    : active
                      ? 'rgba(0, 212, 255, 0.18)'
                      : '#06101F',
                  color: picked
                    ? right
                      ? '#86EFAC'
                      : '#FCA5A5'
                    : active
                      ? '#BAE6FD'
                      : '#94A3B8',
                }}
              >
                {sc.number}. {sc.title.split(' ').slice(0, 2).join(' ')}
              </button>
            );
          })}
        </div>

        <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
          Educational Rehearsal · Zero Real-Money Risk
        </span>
      </div>

      {/* Completion Screen OR Active Scene */}
      {showComplete ? (
        <div
          style={{
            padding: 18,
            borderRadius: 6,
            background: '#06101F',
            border: '1px solid rgba(74, 222, 128, 0.45)',
            display: 'grid',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 6,
                  background: 'rgba(74, 222, 128, 0.16)',
                  border: '1px solid rgba(74, 222, 128, 0.5)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <ShieldCheck size={24} color="#4ADE80" aria-hidden="true" />
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#4ADE80', textTransform: 'uppercase' }}>
                  Badge Unlocked · Live Room Ready!
                </div>
                <h3 style={{ margin: '2px 0 0', fontSize: 20, fontWeight: 900, color: '#F8FAFC' }}>
                  You Completed All 6 Casino Etiquette Scenes ({optimalScore}/6 Optimal First Try)
                </h3>
              </div>
            </div>
          </div>

          <p style={{ margin: 0, fontSize: 13.5, color: '#CBD5E1', lineHeight: 1.55 }}>
            You Now Know How To Join A Waitlist At The Podium, Stack Chips Cleanly With Big Chips In Front, Wait For The Big Blind, Protect Raises Verbally, Guard Your Cards, And Tip Or Color Up Like A Seasoned Regular.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link
              href="/hub/poker-near-me/lobby?stakes=1-2"
              style={{
                minHeight: 44,
                padding: '0 16px',
                borderRadius: 6,
                background: '#00D4FF',
                color: '#06101F',
                fontWeight: 900,
                fontSize: 13.5,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
              }}
            >
              <MapPin size={16} aria-hidden="true" />
              <span>Find A Beginner-Friendly $1/$2 Room Near You</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>

            <button
              type="button"
              onClick={handleReplay}
              style={{
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 6,
                border: '1px solid rgba(148, 163, 184, 0.3)',
                background: 'rgba(255, 255, 255, 0.04)',
                color: '#E2E8F0',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>Replay All 6 Scenes</span>
            </button>
          </div>
        </div>
      ) : (
        <div
          style={{
            padding: 16,
            borderRadius: 6,
            background: '#06101F',
            border: '1px solid rgba(148, 163, 184, 0.22)',
            display: 'grid',
            gap: 14,
          }}
        >
          <div style={{ display: 'grid', gap: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
                Scene {currentScene.number} Of 6 · {currentScene.subtitle}
              </span>
            </div>
            <h3 style={{ margin: 0, fontSize: 17.5, fontWeight: 900, color: '#F8FAFC' }}>
              {currentScene.title}
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: 14, color: '#E2E8F0', lineHeight: 1.55 }}>
              {currentScene.scenario}
            </p>
          </div>

          <div style={{ display: 'grid', gap: 8 }}>
            {currentScene.choices.map((choice, idx) => {
              const isPicked = selectedId === choice.id;
              const isRight = choice.id === currentScene.optimalId;
              const revealed = selectedId !== null;
              return (
                <button
                  key={choice.id}
                  type="button"
                  disabled={revealed}
                  onClick={() => handleSelectChoice(choice.id)}
                  style={{
                    minHeight: 46,
                    padding: '10px 14px',
                    borderRadius: 6,
                    textAlign: 'left',
                    fontSize: 13.5,
                    fontWeight: 600,
                    lineHeight: 1.45,
                    cursor: revealed ? 'default' : 'pointer',
                    border:
                      revealed && isRight
                        ? '1px solid #4ADE80'
                        : isPicked && !isRight
                          ? '1px solid #F87171'
                          : '1px solid rgba(148, 163, 184, 0.25)',
                    background:
                      revealed && isRight
                        ? 'rgba(74, 222, 128, 0.16)'
                        : isPicked && !isRight
                          ? 'rgba(248, 113, 113, 0.16)'
                          : 'rgba(255, 255, 255, 0.03)',
                    color: '#F8FAFC',
                  }}
                >
                  <span style={{ color: '#94A3B8', fontWeight: 800, marginRight: 8 }}>
                    {idx + 1}.
                  </span>
                  {choice.label}
                </button>
              );
            })}
          </div>

          {selectedChoice && (
            <div
              style={{
                padding: 14,
                borderRadius: 6,
                background: isOptimal
                  ? 'rgba(74, 222, 128, 0.12)'
                  : 'rgba(248, 113, 113, 0.14)',
                border: isOptimal
                  ? '1px solid rgba(74, 222, 128, 0.4)'
                  : '1px solid rgba(248, 113, 113, 0.45)',
                display: 'grid',
                gap: 8,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 14,
                  fontWeight: 800,
                  color: isOptimal ? '#86EFAC' : '#FCA5A5',
                }}
              >
                {isOptimal ? (
                  <CheckCircle2 size={17} aria-hidden="true" />
                ) : (
                  <AlertTriangle size={17} aria-hidden="true" />
                )}
                <span>
                  {isOptimal
                    ? 'Optimal Table Etiquette!'
                    : 'Reassuring Coach Correction - Now You Will Never Make This Rookie Mistake'}
                </span>
              </div>

              <p style={{ margin: 0, fontSize: 13.5, color: '#E2E8F0', lineHeight: 1.55 }}>
                {selectedChoice.feedback}
              </p>

              <div>
                <button
                  type="button"
                  onClick={handleNextScene}
                  style={{
                    minHeight: 42,
                    padding: '0 16px',
                    borderRadius: 6,
                    border: 'none',
                    background: '#00D4FF',
                    color: '#06101F',
                    fontWeight: 800,
                    fontSize: 13.5,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <span>
                    {sceneIdx < FIRST_NIGHT_SCENES.length - 1
                      ? `Next: Scene ${sceneIdx + 2} Of 6`
                      : 'Claim Live Room Ready! Badge'}
                  </span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      </>
      )}

      {!(activeTab === 'walkthrough' && showComplete) && (
        <div
          style={{
            marginTop: 4,
            padding: '12px 14px',
            borderRadius: 6,
            background: 'rgba(0, 212, 255, 0.08)',
            border: '1px solid rgba(56, 189, 248, 0.28)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 700, color: '#CBD5E1' }}>
            Ready For Your First Live Cash Session?
          </span>
          <Link
            href="/hub/poker-near-me/lobby?stakes=1-2"
            style={{
              minHeight: 40,
              padding: '0 14px',
              borderRadius: 6,
              background: '#00D4FF',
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
            <MapPin size={14} aria-hidden="true" />
            <span>Find A Beginner-Friendly $1/$2 Room Near You</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      )}
    </section>
  );
}
