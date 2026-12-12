/**
 * COACH MODE — Guided Lesson Plans
 * ═══════════════════════════════════════════════════════════════════════════
 * Step-by-step guided lessons with concept explanations and mini-quizzes.
 *
 * Route: /hub/training/coach-mode
 * ═══════════════════════════════════════════════════════════════════════════
 */

// TRAIN-CSS-MOBILE-ADOPT-16 — mobile data-attr long-tail adoption from TRAIN-CSS-MOBILE-1
// TRAIN-CSS-TOKENS-BATCH5-6 — hex sweep batch 5: literals routed to --sp-* tokens
// TRAIN-CSS-GRADIENT-ADOPT-6 — gradient hex routed to rgba(var(--sp-*-rgb), 1)
import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import { useRouter } from 'next/router';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { useTrainingFeedback } from '../../../src/hooks/useTrainingFeedback';
import ErrorBanner from '../../../src/components/training/ErrorBanner';
import { encodeCoopStudyRoom } from '../../../src/lib/training/trainingPresets.mjs';
import { getAccessToken, authedFetch } from '../../../src/lib/authUtils';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';


import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import s from '../../../src/styles/training/sessions-coaching.module.css';
const BOARD_CARDS = ['8d', '5c', '2s', '6h', '3d'];


const COACH_VARIANTS = ['nlh', 'plo4', 'plo5', 'plo6', 'plo8'];
const COACH_POSITIONS = ['BTN', 'CO', 'SB', 'BB'];
const COACH_STREETS = ['preflop', 'flop', 'turn', 'river'];

const COACH_MODE_FAQS = Object.freeze([
  {
    q: 'How Do Guided GTO Coach Mode Chambers Differ From The Ranked Training Arena?',
    a: 'Coach Mode Provides Six Structured Strategy Chambers Covering Preflop Ranges, 3-Bet Sizing, Continuation Betting, Pot Odds And MDF, Turn Barreling, And Polarized River Play With Immediate Written Explanations. Local Coach Reviews Build Conceptual Foundations, While The Verified Training Arena Records Server-Graded Mastery And Homework Quota Completion.',
  },
  {
    q: 'How Do Server-Verified Coach Homework Quotas Work Across Weakness Scanner And Coach Mode?',
    a: 'When Weakness Scanner Detects A Recurring Position Or Street Leak, You Can Assign A 20-Hand Homework Quota Targeted At 85 Percent Accuracy With One Click. Those Active Quotas Appear Inside Coach Mode With Live Progress Bars And Direct Arena Launch Buttons Until Server-Verified Hands Complete The Target.',
  },
  {
    q: 'Can Two Players Review The Same GTO Spots Together Using A Partner Study Room Link?',
    a: 'Yes. Click Start A Study Room Or Copy Study Room Link To Launch A Synchronized Holdem Flop Study Room Sharing The Exact Same Spot Parameters. Study Partners Can Walk Through Bet Sizes, Range Advantage, And Continuation Frequencies Side By Side Directly Inside Any Browser.',
  },
]);

const COACH_MODE_FAQ_SCHEMA = Object.freeze({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  '@id': 'https://smarter.poker/hub/training/coach-mode#faq',
  url: 'https://smarter.poker/hub/training/coach-mode',
  inLanguage: 'en-US',
  mainEntity: COACH_MODE_FAQS.map((item) => ({
    '@type': 'Question',
    name: item.q,
    acceptedAnswer: {
      '@type': 'Answer',
      text: item.a,
    },
  })),
});


// BUG FIX (TRAIN-COACH-A11Y-1): SVG icon components replacing the
// coach-mode emoji set across LESSONS data (positions / three-bet /
// preflop-math / cbet / turn / river), results screen
// (/ / based on score), completion ✓, and ← back arrow. Card-
// suit glyphs (♠♣♥♦) in quiz options remain (semantic). Same surface-
// specific a11y pattern as PR #320/#322/#324/#327-#343.
const ICON_PROPS = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};
function _Svg({ size=20, vb='0 0 24 24', children }) {
  return <svg {...ICON_PROPS} width={size} height={size} viewBox={vb}>{children}</svg>;
}
function TrophyIcon({ size=48 })  { return <_Svg size={size}><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/></_Svg>; }
function ThumbsUpIcon({ size=48 }){ return <_Svg size={size}><path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H7V10l4-8c1.7 0 3 1.3 3 3v.88z"/></_Svg>; }
function FlexIcon({ size=48 })    { return <_Svg size={size}><path d="M3 12c2-4 5-6 9-6 4 0 7 3 8 7 0 3-2 5-5 5h-2c-2 0-4-1-5-3l-5-3z"/></_Svg>; }
function CheckIcon({ size=16 })   { return <_Svg size={size}><polyline points="20 6 9 17 4 12"/></_Svg>; }
function BackArrowIcon({ size=18 }){ return <_Svg size={size}><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></_Svg>; }
function ScoreIcon({ score, total, size=48 }) {
  const pct = total > 0 ? score / total : 0;
  if (pct >= 0.8 || score >= 4) return <TrophyIcon size={size}/>;
  if (pct >= 0.6 || score >= 3) return <ThumbsUpIcon size={size}/>;
  return <FlexIcon size={size}/>;
}

const LESSONS = [
  {
    id: 'preflop-basics',
    name: 'Preflop Basics',
    code: 'Chamber 01',
    art: '/images/training/coach-mode/preflop-position.webp',
    iconKind: 'crown',
    icon: '',
    color: 'var(--sp-accent-blue)',
    desc: 'Open ranges, positions, and sizing fundamentals',
    concepts: [
      'In a 100 BB, 6-max cash game without antes, each position uses a different first-in range. Under The Gun enters tighter because five players remain; the Button can enter wider because only the blinds remain.',
      'This lesson uses 2.5 BB as a simple first-in baseline. Real strategy can vary by format and stack depth, but your sizing should not reveal whether your hand is strong or weak.',
      'For this lesson, use approximately 15% first-in from Under The Gun and 45% from the Button. The contrast teaches how fewer players behind and postflop position increase profitable entries.',
    ],
    quiz: [
      { q: 'In A 100 BB, 6-Max Cash Game Without Antes, What First-In Raise Size Does This Lesson Use As Its Baseline?', opts: ['2 BB', '2.5 BB', '3 BB', '4 BB'], answer: 1 },
      { q: 'In A 100 BB, 6-Max Cash Game Without Antes, Action Folds To You. From Which Position Can You Usually Enter With The Widest First-In Range?', opts: ['Under The Gun', 'Hijack', 'Cutoff', 'Button'], answer: 3 },
      {
        q: 'In This Lesson\'s 100 BB, 6-Max Baseline, Approximately What Percentage Of Hands Enter First-In From Under The Gun?',
        opts: ['5%', '15%', '30%', '45%'],
        answer: 1,
      },
      {
        q: 'In A 100 BB Cash Game, Action Folds To You And You Decide To Raise. Which Sizing Plan Avoids Revealing Your Hand Strength?',
        opts: [
          'Use 2.5 BB With The Entire First-In Range',
          'Use 5 BB With Premium Pairs And 2 BB With Bluffs',
          'Use 4 BB With Suited Hands And 2 BB With Offsuit Hands',
          'Change The Size According To The Exact Two Cards',
        ],
        answer: 0,
      },
      {
        q: 'In A Heads-Up Pot After The Flop, What Is The Button\'s Main Positional Advantage?',
        opts: ['It Acts Last On Every Postflop Street', 'It Receives Better Starting Cards', 'It Posts A Smaller Mandatory Blind', 'It Automatically Wins Tied Hands'],
        answer: 0,
      },
    ],
  },
  {
    id: 'three-bet',
    name: '3-Bet Strategy',
    code: 'Chamber 02',
    art: '/images/training/coach-mode/three-bet-pressure.webp',
    iconKind: 'bolt',
    icon: '',
    color: '#86daff',
    desc: 'When and how to re-raise preflop',
    concepts: [
      'A 3-bet is the first re-raise before the flop. It builds a larger pot with strong hands and can deny equity to the original raiser\'s weakest hands.',
      'This lesson studies a selective polarized 3-bet structure: premium value hands plus suited blocker bluffs such as A5s. Some positions and matchups instead use linear or mixed ranges, so always read the stated configuration.',
      'At 100 BB, this lesson uses roughly three times the raise in position and four times the raise out of position. The larger out-of-position size charges the caller for realizing equity with position.',
    ],
    quiz: [
      {
        q: 'At 100 BB, The Cutoff Raises To 2.5 BB And You Are On The Button. Which Structure Matches This Lesson\'s Selective 3-Bet Strategy?',
        opts: ['Premium Value Hands Plus Selected Suited Blocker Bluffs', 'Broadway Hands And Medium Pairs Only', 'Suited Connectors And Small Pairs Only', 'Every Hand That Would Otherwise Call'],
        answer: 0,
      },
      { q: 'At 100 BB, The Button Raises To 2.5 BB And You Are In The Small Blind. Which Hand Best Fits The Suited-Blocker Bluff Category In This Lesson?', opts: ['KJo', 'A5s', 'QTo', '87o'], answer: 1 },
      {
        q: 'At 100 BB, The Cutoff Raises To 2.5 BB And You Are On The Button. Which In-Position 3-Bet Size Matches This Lesson\'s Baseline?',
        opts: ['5 BB', '7.5 BB', '10 BB', '25 BB'],
        answer: 1,
      },
      {
        q: 'At 100 BB, The Button Raises To 2.5 BB And You 3-Bet From The Big Blind. Why Does This Lesson Use A Larger Size Than It Uses In Position?',
        opts: [
          'To Charge The Caller For Realizing Equity With Position',
          'To Keep The Postflop Stack-To-Pot Ratio Higher',
          'To Preserve More Chips For Later Streets',
          'To Transfer Postflop Position To The Big Blind',
        ],
        answer: 0,
      },
      {
        q: 'At 100 BB, The Button Raises To 2.5 BB And You Are In The Small Blind. Which Hand Most Clearly Belongs In The Value Portion Of A Selective 3-Bet Range?',
        opts: [
          'A♠A♥',
          'K♣J♦',
          '8♠7♠',
          '5♣4♦',
        ],
        answer: 0,
      },
    ],
  },
  {
    id: 'cbet-basics',
    name: 'C-Bet Fundamentals',
    code: 'Chamber 03',
    art: '/images/training/coach-mode/cbet-analysis.webp',
    iconKind: 'target',
    icon: '',
    color: 'var(--sp-accent-green)',
    desc: 'When to continuation bet and sizing selection',
    concepts: [
      'A continuation bet is a flop bet by the last preflop aggressor. Its profitability depends on the two ranges, the board, position, sizing, and stack depth-not merely on having raised before the flop.',
      'In a heads-up, single-raised pot, the raiser can often bet frequently on dry high-card boards such as K-7-2 rainbow. Connected boards such as J-T-9 two-tone usually require more checking because the caller has more strong made hands and draws.',
      'This lesson compares a small 33% pot range bet on favorable dry boards with selective 66-75% pot betting on connected boards. Large bets should be supported by strong value and suitable bluffs.',
    ],
    quiz: [
      {
        q: 'You Raise Under The Gun, The Big Blind Calls, And Checks The Flop. On Which Board Does This Lesson Support The Highest Continuation-Bet Frequency?',
        opts: ['J♠T♥9♦', 'K♣7♦2♠', '8♠7♠6♠', 'Q♥J♥T♣'],
        answer: 1,
      },
      {
        q: 'You Raise Under The Gun, The Big Blind Calls, And Checks K♣7♦2♠. Which Size Is The Small Continuation-Bet Baseline In This Lesson?',
        opts: ['10% pot', '33% pot', '75% pot', 'Pot-sized'],
        answer: 1,
      },
      {
        q: 'Under The Gun Raises And The Big Blind Calls. Why Can Under The Gun Hold A Range Advantage On Many High-Card Flops?',
        opts: [
          'The Big Blind Must Fold Every Unpaired Hand',
          'Under The Gun Retains More Premium Pairs And Strong Broadway Hands',
          'The Big Blind Cannot Hold A King',
          'Under The Gun Is Guaranteed To Have Position',
        ],
        answer: 1,
      },
      {
        q: 'You Are The Preflop Raiser On A Connected Flop. Which Plan Matches This Lesson\'s Selective Large-Bet Strategy?',
        opts: ['Bet 75% Pot With The Entire Range', 'Bet 33% Pot With The Entire Range', 'Check More Often, Then Bet 66-75% With Strong Value And Suitable Bluffs', 'Check The Entire Range'],
        answer: 2,
      },
      {
        q: 'You Are The Preflop Raiser In A Heads-Up Pot. Which Plan Best Avoids Overusing Continuation Bets Across Different Flop Textures?',
        opts: [
          'Bet The Entire Range On Every Flop',
          'Bet Favorable Dry Boards Often And Check More On Connected Boards',
          'Check The Entire Range On Every Flop',
          'Bet Only When You Hold A Pair Or Better',
        ],
        answer: 1,
      },
    ],
  },
  {
    id: 'pot-odds',
    name: 'Pot Odds & MDF',
    code: 'Chamber 04',
    art: '/images/training/coach-mode/pot-odds-core.webp',
    iconKind: 'abacus',
    icon: '',
    color: '#86daff',
    desc: 'The math behind calling and defense decisions',
    concepts: [
      'Call break-even equity equals the call amount divided by the final pot after your call. If the pot is 100 and Villain bets 50, calling 50 contests a final pot of 200, so the break-even equity is 25%.',
      'MDF (Minimum Defense Frequency) = 1 - (bet / (pot + bet)). Against a pot-sized bet, you must defend 50% of your range to prevent auto-profit.',
      'The Rule of 2 and 4: multiply your outs by 4 on the flop (2 cards to come) or by 2 on the turn (1 card) for approximate equity.',
    ],
    quiz: [
      {
        q: 'The Pot Is 100 Chips And Villain Bets 50 Chips. Ignoring Future Action, What Equity Does A 50-Chip Call Need To Break Even?',
        opts: ['20%', '25%', '33%', '50%'],
        answer: 1,
      },
      { q: 'Villain Bets 100 Chips Into A 100-Chip Pot. What Minimum Defense Frequency Prevents An Immediate Any-Two-Card Bluff From Profiting?', opts: ['33%', '50%', '67%', '75%'], answer: 1 },
      {
        q: 'On The Flop, You Have Nine Clean Outs With Two Cards To Come. Using The Rule Of Four, What Is Your Approximate Equity?',
        opts: ['18%', '27%', '36%', '45%'],
        answer: 2,
      },
      {
        q: 'On The Turn, You Have Nine Clean Outs With One Card To Come. Using The Rule Of Two, What Is Your Approximate Equity?',
        opts: ['9%', '18%', '27%', '36%'],
        answer: 1,
      },
      { q: 'You Hold Four Cards Of One Suit Between Your Hand And The Board, And No Same-Suit Cards Are Known Elsewhere. How Many Unseen Cards Complete The Flush?', opts: ['4', '8', '9', '15'], answer: 2 },
    ],
  },
  {
    id: 'turn-play',
    name: 'Turn Strategy',
    code: 'Chamber 05',
    art: '/images/training/coach-mode/turn-evolution.webp',
    iconKind: 'rotate',
    icon: '',
    color: 'var(--sp-accent-cyan)',
    desc: 'Second barrel decisions and range evolution',
    concepts: [
      'The turn is where the pot grows significantly. Betting 66% pot on the turn after a 33% flop c-bet means the pot is now 3x the original flop size.',
      'A second barrel works best when the turn improves the bettor\'s range or fold equity. Whether an overcard, completed draw, or paired card helps depends on the exact preflop ranges and flop action.',
      'In position, checking back medium-strength hands can preserve showdown value and control the pot. It is a baseline, not an automatic rule; opponent range, board, and sizing still matter.',
    ],
    quiz: [
      {
        q: 'You Raise Under The Gun, The Big Blind Calls, You Bet K♣7♦2♠, And The Big Blind Calls. The A♥ Arrives On The Turn. Which Strategic Reason Best Supports A Second Barrel?',
        opts: [
          'The Ace Strengthens The Big Blind\'s Capped Calling Range More Often',
          'The Ace Improves Under The Gun\'s Uncapped Range More Often',
          'The Ace Gives Both Ranges Exactly The Same Strong Hands',
          'The Ace Removes Under The Gun\'s Fold Equity',
        ],
        answer: 1,
      },
      {
        q: 'In Position On A Blank Turn, You Hold Top Pair With A Weak Kicker And No Clear Three-Street Value. Which Pot-Control Line Matches This Lesson\'s Baseline?',
        opts: ['Bet 150% Pot', 'Check Back', 'Raise All-In Without Facing A Bet', 'Fold Without Facing A Bet'],
        answer: 1,
      },
      {
        q: 'Under The Gun Raises, The Big Blind Calls, And The Flop Is 8♣7♦2♠. After A Small Bet And Call, The A♥ Arrives. Which Range Usually Gains More Strong Top-Pair Combinations?',
        opts: ['The Big Blind\'s Calling Range', 'Under The Gun\'s Raising Range', 'Both Ranges Gain Exactly The Same Combinations', 'Neither Range Can Contain An Ace'],
        answer: 1,
      },
      {
        q: 'The Pot Is 100 Chips On The Flop. One Player Bets 33 Chips And The Other Calls, Making 166 Chips On The Turn. Approximately How Large Is A 66% Pot Turn Bet?',
        opts: ['83 Chips', '110 Chips', '149 Chips', '166 Chips'],
        answer: 1,
      },
      {
        q: 'The Flop Is K♣7♦2♠ And The Turn Is K♥. Which Hand-Class Change Follows Directly From The Paired Turn?',
        opts: ['One-Pair Kx Becomes Trips And K7 Or K2 Becomes A Full House', 'Pocket Pairs Become Straights', 'Flush Draws Gain Two Additional Outs', 'Every Two-Pair Hand Becomes A Flush'],
        answer: 0,
      },
    ],
  },
  {
    id: 'river-play',
    name: 'River Mastery',
    code: 'Chamber 06',
    art: '/images/training/coach-mode/river-mastery.webp',
    iconKind: 'flag',
    icon: '',
    color: 'var(--sp-accent-red)',
    desc: 'Final street value bets, bluffs, and river decisions',
    concepts: [
      'On the river, hands have fixed equity - no more draws. Your range should be polarized: bet with very strong hands (value) and some bluffs, check medium hands.',
      'Value bet sizing on the river should be based on how wide your opponent will call. Larger bets get called by narrower ranges but extract more per call.',
      'Optimal bluff-to-value ratio depends on your bet size. For a pot-sized bet, you should bluff 1 hand for every 2 value hands (33% bluffs in your betting range).',
    ],
    quiz: [
      {
        q: 'On The River, You Choose A Large Bet Size With Both Value Hands And Bluffs. Which Range Structure Matches That Plan?',
        opts: ['A Linear Range Of Only Medium Hands', 'A Merged Range With Every Pair', 'A Polarized Range Of Strong Value And Bluffs', 'A Range Containing Only Bluffs'],
        answer: 2,
      },
      {
        q: 'You Reach The River In Position With Medium Showdown Value And No Clear Thin-Value Target. Which Baseline Action Preserves Showdown Value?',
        opts: ['Bet 150% Pot', 'Check Back', 'Fold Without Facing A Bet', 'Raise All-In Without Facing A Bet'],
        answer: 1,
      },
      {
        q: 'In A Simplified Heads-Up River Model, You Bet The Pot With A Polarized Range. What Percentage Of That Betting Range Should Be Bluffs At Equilibrium?',
        opts: ['0%', '25%', '33%', '50%'],
        answer: 2,
      },
      {
        q: 'Once The River Card Has Been Dealt, How Many Community Cards Remain To Change Either Player\'s Final Five-Card Hand?',
        opts: ['Zero', 'One', 'Two', 'Three'],
        answer: 0,
      },
      {
        q: 'Against A Balanced Polarized River Range, How Should A Defender\'s Calling Threshold Change As The Bet Size Increases?',
        opts: ['Call A Wider Range', 'Call A Narrower And Stronger Range', 'Call The Same Range At Every Size', 'Call Only The Absolute Nuts'],
        answer: 1,
      },
    ],
  },
];

const COACH_EXPLANATIONS = {
  'preflop-basics': [
    'A consistent 2.5x baseline builds the pot without revealing hand strength through sizing.',
    'The Button has the fewest players left to act and retains position after the flop, so it can profitably enter the widest range.',
    'Under The Gun has five players left to act, so this lesson uses a much tighter first-in baseline of approximately 15%.',
    'Keeping one opening size across strong and weak hands prevents opponents from reading your hand strength from the bet size.',
    'The Button acts last after the flop, gaining more information before every decision.',
  ],
  'three-bet': [
    'A polarized 3-bet range combines premium value hands with selected bluffs while medium-strength hands retain their calling value.',
    'A5s blocks strong Ax continues and keeps useful wheel and flush equity when called.',
    'In position, roughly three times the original raise applies pressure without risking the extra chips required out of position.',
    'A larger out-of-position 3-bet charges the caller and compensates for having less information after the flop.',
    'Pocket Aces are the clearest value 3-bet because they dominate every other starting hand and benefit from building the pot.',
  ],
  'cbet-basics': [
    'K♣7♦2♠ is dry and favors the preflop raiser’s strong-card advantage, allowing frequent small continuation bets.',
    'A small continuation bet is approximately one-third of the pot and is designed for high-frequency range betting.',
    'The preflop raiser retains more premium pairs and strong broadway combinations on most flops.',
    'Large continuation bets work best selectively on connected boards when strong hands need protection and value.',
    'Wet boards connect strongly with the caller, so an automatic continuation bet would over-bluff weak parts of the raiser’s range.',
  ],
  'pot-odds': [
    'Calling a half-pot bet risks 0.5 pot to win a final pot of 2 pots, so the break-even equity is 25%.',
    'Against a pot-sized bet, defending half of your range prevents the bettor from profiting automatically with any two cards.',
    'With two cards to come, the Rule Of Four estimates nine outs at roughly 36% equity.',
    'With one card to come, the Rule Of Two estimates nine outs at roughly 18% equity.',
    'A four-card flush has nine unseen cards of the same suit remaining in the deck.',
  ],
  'turn-play': [
    'A turn card that strengthens the aggressor’s range supports a second barrel because it improves value density and fold equity.',
    'Top pair with a weak kicker often benefits from checking back to realize showdown value without facing a large raise.',
    'Turn overcards improve the preflop raiser’s uncapped broadway range more often than the caller’s condensed range.',
    'After the 33-chip flop bet is called, the turn pot is 166 chips; 66% of 166 is approximately 110 chips.',
    'When the King pairs, a one-pair Kx hand becomes trips while K7 and K2 improve from two pair to a full house.',
  ],
  'river-play': [
    'River betting ranges are polarized around strong value and bluffs because medium-strength hands prefer to reach showdown.',
    'Medium-strength river hands usually check, then call or fold according to blockers, sizing, and the opponent’s range.',
    'A pot-sized river bet gives the caller 2-to-1 odds, so one bluff for every two value hands makes the caller indifferent.',
    'No cards remain to be dealt on the river, so every hand’s showdown equity is fixed.',
    'As the river bet grows, the caller needs more equity and must continue with a narrower, stronger range.',
  ],
};

export default function CoachModePage() {
  // TRAIN-WIRE-FEEDBACK-HOOK-1 — wire useTrainingFeedback for fb.correct() / fb.incorrect()
  const fb = useTrainingFeedback();

  const router = useRouter();
  useTrainingBus('coach-mode');
  const [activeLesson, setActiveLesson] = useState(null);
  const [step, setStep] = useState(0); // 0..concepts.length = concepts, then quiz
  const [quizIdx, setQuizIdx] = useState(0);
  const [selected, setSelected] = useState(null);
  const [score, setScore] = useState(0);
  // Coach Mode is an explicitly local reference lesson. Only signed Training
  // Arena attempts may persist mastery, completion, or rewards.
  const [reviewedThisVisit, setReviewedThisVisit] = useState(new Set());
  const [coopCopyStatus, setCoopCopyStatus] = useState(null);
  const [homeworkAssignments, setHomeworkAssignments] = useState([]);
  const [homeworkLoading, setHomeworkLoading] = useState(false);
  const [homeworkSignedIn, setHomeworkSignedIn] = useState(false);
  const [homeworkError, setHomeworkError] = useState('');

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      setHomeworkSignedIn(false);
      setHomeworkAssignments([]);
      setHomeworkLoading(false);
      setHomeworkError('');
      return undefined;
    }

    const controller = new AbortController();
    setHomeworkSignedIn(true);
    setHomeworkLoading(true);
    setHomeworkError('');

    authedFetch('/api/training/coach-assignments?limit=10', { signal: controller.signal })
      .then(async (res) => {
        if (controller.signal.aborted) return;
        if (res.status === 401) {
          setHomeworkSignedIn(false);
          setHomeworkAssignments([]);
          return;
        }
        const payload = await res.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (!res.ok || !payload?.success || !Array.isArray(payload.assignments)) {
          throw new Error(payload?.error || 'Unable To Load Coach Homework Quotas.');
        }
        setHomeworkAssignments(payload.assignments.filter((item) => item?.status !== 'archived'));
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === 'AbortError') return;
        setHomeworkError('Homework Quotas Are Temporarily Unavailable.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setHomeworkLoading(false);
      });

    return () => controller.abort();
  }, []);
  const coopStudyRoomHref = useMemo(() => {
    const token = encodeCoopStudyRoom({
      roomId: 'coach-nlh-btn-flop',
      coachName: 'Club Coach Broadcast',
      title: 'Holdem Flop Study Room',
      gameId: 'cash-002',
      variant: 'nlh',
      bettingStructure: 'no_limit',
      format: 'cash',
      stackDepthBb: 100,
      heroPosition: 'BTN',
      targetStreet: 'flop',
    });
    return `/hub/training/arena/cash-002?level=1&coopRoom=${encodeURIComponent(token)}&source=coach-mode-coop`;
  }, []);

  const handleCopyCoopStudyRoom = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${coopStudyRoomHref}`);
      setCoopCopyStatus('copied');
    } catch {
      setCoopCopyStatus('failed');
    }
  };

  const startLesson = (lesson) => {
    setActiveLesson(lesson);
    setStep(0);
    setQuizIdx(0);
    setSelected(null);
    setScore(0);
  };

  const handleAnswer = (idx) => {
    if (selected !== null) return;
    setSelected(idx);
    const isCorrect = idx === activeLesson.quiz[quizIdx].answer;
    if (isCorrect) {
      setScore((s) => s + 1);
      fb.correct();
    } else {
      fb.incorrect();
    }
  };

  const nextQuizQuestion = () => {
    if (quizIdx < activeLesson.quiz.length - 1) {
      setQuizIdx(quizIdx + 1);
      setSelected(null);
    } else {
      const next = new Set(reviewedThisVisit);
      next.add(activeLesson.id);
      setReviewedThisVisit(next);
      setStep(activeLesson.concepts.length + 1); // results
    }
  };

  // Lesson view
  if (activeLesson) {
    const isConceptPhase = step < activeLesson.concepts.length;
    const isQuizPhase = step === activeLesson.concepts.length;
    const isResults = step > activeLesson.concepts.length;
    const totalStages = activeLesson.concepts.length + activeLesson.quiz.length;
    const completedStages = isResults
      ? totalStages
      : isConceptPhase
        ? step
        : activeLesson.concepts.length + quizIdx;
    const progressPercent = Math.max(3, Math.round((completedStages / totalStages) * 100));
    const currentQuestion = isQuizPhase ? activeLesson.quiz[quizIdx] : null;
    const answerIsCorrect = selected !== null && selected === currentQuestion?.answer;

    return (
      <>
        <SEOHead
          title="Guided GTO Coach Mode Lessons"
          description="Master Poker Strategy Through Guided GTO Coach Mode Lessons And Interactive Quizzes On Preflop Ranges, 3-Bet Pots, C-Betting, And River Play Free."
          canonical="/hub/training/coach-mode"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(COACH_MODE_FAQ_SCHEMA).replace(/</g, '\\u003c'),
          }}
        />
        <div className={`sp-coach-casino sp-coach-casino--lesson ${s.shell}`}>
          <div className={`${s.page} ${s.pageTop}`}>
            <header className={`sd-panel ${s.panel}`}>
              <div className={s.lessonBar}>
                <button
                  type="button"
                  aria-label="Back To Lesson List"
                  onClick={() => setActiveLesson(null)}
                  className={`sd-button ${s.button}`}
                >
                  <BackArrowIcon size={18} />
                  <span>All Modules</span>
                </button>
                <div className={s.lessonTitle}>
                  <span className={s.eyebrow}>{activeLesson.code}</span>
                  <h2 className={`${s.sectionTitle} ${s.endAlign}`}>{activeLesson.name}</h2>
                </div>
              </div>
              <div className={s.panelHead} role="status">
                <span className={s.metricLabel}>
                  {isConceptPhase
                    ? `Concept ${step + 1} Of ${activeLesson.concepts.length}`
                    : isQuizPhase
                      ? `Decision ${quizIdx + 1} Of ${activeLesson.quiz.length}`
                      : 'Local Review Finished'}
                </span>
                <span className={s.metricLabel}>{progressPercent}% Reviewed</span>
              </div>
              <div className={s.track} role="progressbar" aria-label="Local Reference Review" aria-valuenow={progressPercent} aria-valuemin={0} aria-valuemax={100}>
                <motion.div className={s.fill} animate={{ width: `${progressPercent}%` }} />
              </div>
            </header>

            {isConceptPhase && (
              <motion.article
                className={`sp-coach-console sp-coach-console--concept sd-panel ${s.panel}`}
                key={step}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
              >
                <figure className={s.visual}>
                  <img src={activeLesson.art} alt="" width="1200" height="751" />
                  <figcaption>
                    <span className={s.eyebrow}>{activeLesson.code}</span>
                    <strong className={s.subTitle}>Knowledge Calibration</strong>
                  </figcaption>
                </figure>
                <p className={s.eyebrow}>Concept {step + 1}</p>
                <h2 className={s.sectionTitle}>{activeLesson.name}</h2>
                <p className={s.lead}>{activeLesson.concepts[step]}</p>
                <hr className={s.rule} />
                <p className={s.facts}><span>Module Focus</span> <strong>{activeLesson.desc}</strong></p>
                <motion.button
                  type="button"
                  className={`sd-button sd-primary ${s.button} ${s.primary} ${s.full}`}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setStep(step + 1)}
                >
                  {step < activeLesson.concepts.length - 1 ? 'Calibrate Next Concept' : 'Enter Decision Test'}
                  <span aria-hidden>›</span>
                </motion.button>
              </motion.article>
            )}

            {isQuizPhase && currentQuestion && (
              <motion.article
                className={`sp-coach-console sp-coach-console--quiz sd-panel ${s.panel}`}
                key={quizIdx}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
              >
                <figure className={s.visual}>
                  <img src={activeLesson.art} alt="" width="1200" height="751" />
                  <figcaption>
                    <span className={s.eyebrow}>Decision {String(quizIdx + 1).padStart(2, '0')}</span>
                    <strong className={s.subTitle}>{activeLesson.name}</strong>
                  </figcaption>
                </figure>
                <p className={s.eyebrow}>Read The Table</p>
                <h2 className={s.sectionTitle}>{currentQuestion.q}</h2>
                <div className={s.options} role="group" aria-label="Answer Choices">
                  {currentQuestion.opts.map((opt, i) => {
                    const optionState = selected === null
                      ? undefined
                      : i === currentQuestion.answer
                        ? 'correct'
                        : selected === i
                          ? 'incorrect'
                          : 'muted';
                    return (
                      <motion.button
                        type="button"
                        key={i}
                        className={`sd-button ${s.option}`}
                        data-state={optionState}
                        whileTap={selected === null ? { scale: 0.985 } : {}}
                        onClick={() => handleAnswer(i)}
                        aria-pressed={selected === i}
                        aria-disabled={selected !== null}
                      >
                        <span className={s.optionKey}>{String.fromCharCode(65 + i)}</span>
                        <span>{opt}</span>
                        <span className={s.optionMark}>
                          {optionState === 'correct' ? 'Correct' : optionState === 'incorrect' ? 'Your Pick' : ''}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
                {selected !== null && (
                  <motion.section
                    className={s.verdict}
                    data-correct={answerIsCorrect ? 'true' : 'false'}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    aria-live="assertive"
                    aria-atomic="true"
                  >
                    <div className={s.panelHead}>
                      <span className={s.metricLabel}>Analysis Result</span>
                      <strong className={`${answerIsCorrect ? s.up : s.down} ${s.verdictWord}`}>{answerIsCorrect ? 'Correct' : 'Incorrect'}</strong>
                    </div>
                    <dl className={s.list}>
                      <div className={s.row}><dt className={s.rowValue}>Your Answer</dt><dd className={s.rowLabel}>{currentQuestion.opts[selected]}</dd></div>
                      <div className={s.row}><dt className={s.rowValue}>Correct Answer</dt><dd className={s.rowLabel}>{currentQuestion.opts[currentQuestion.answer]}</dd></div>
                    </dl>
                    <p className={s.copy}>{COACH_EXPLANATIONS[activeLesson.id]?.[quizIdx] || 'Review The Lesson Concept Before Moving To The Next Question.'}</p>
                    <p className={`${s.metricLabel} ${s.italic}`}>This Result Will Stay Open Until You Click Next.</p>
                    <motion.button
                      type="button"
                      className={`sd-button sd-primary ${s.button} ${s.primary} ${s.full}`}
                      whileTap={{ scale: 0.98 }}
                      onClick={nextQuizQuestion}
                    >
                      {quizIdx < activeLesson.quiz.length - 1 ? 'Next Question' : 'See Results'}
                      <span aria-hidden>›</span>
                    </motion.button>
                  </motion.section>
                )}
              </motion.article>
            )}

            {isResults && (
              <motion.article
                className={`sp-coach-console sp-coach-console--results sd-panel ${s.panel}`}
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
              >
                <figure className={s.visual}>
                  <img src={activeLesson.art} alt="" width="1200" height="751" />
                  <figcaption>
                    <span className={`${s.ice} ${s.inlineIcon}`} aria-hidden>
                      <ScoreIcon score={score} total={activeLesson.quiz.length} size={36} />
                    </span>
                  </figcaption>
                </figure>
                <p className={s.eyebrow}>Local Review Finished</p>
                <h2 className={s.sectionTitle}>Practice Review Finished</h2>
                <p className={s.copy}>{activeLesson.name}</p>
                <div className={s.score}>
                  <span>{score}<span className={s.scoreOf}>/{activeLesson.quiz.length}</span></span>
                  <small>Questions Correct</small>
                </div>
                <p className={s.note}>This Local Reference Result Is Not Saved And Does Not Unlock Progress Or Issue Rewards. Use The Verified Training Arena For Recorded Mastery.</p>
                <motion.button type="button" className={`sd-button sd-primary ${s.button} ${s.primary} ${s.full}`} whileTap={{ scale: 0.98 }} onClick={() => setActiveLesson(null)}>
                  Return To Training Chambers
                  <span aria-hidden>›</span>
                </motion.button>
              </motion.article>
            )}
          </div>
        </div>
        <HubPageSummary page="training-coach-mode" />
      </>
    );
  }

  // Lesson list
  const recommendedLesson = LESSONS.find((lesson) => !reviewedThisVisit.has(lesson.id)) || LESSONS[0];

  return (
    <>
      <SEOHead
        title="Guided GTO Coach Mode Lessons"
        description="Master Poker Strategy Through Guided GTO Coach Mode Lessons And Interactive Quizzes On Preflop Ranges, 3-Bet Pots, C-Betting, And River Play Free."
        canonical="/hub/training/coach-mode"
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(COACH_MODE_FAQ_SCHEMA).replace(/</g, '\\u003c'),
        }}
      />
      <div className={`sp-coach-casino ${s.shell}`}>
        <TrainingPageHead
          slug="training-coach-mode"
          note="Private Strategy Chamber / Local Practice"
          help="Review Audited Concepts With Local Feedback. Recorded Progress, Unlocks, And Rewards Exist Only In The Verified Training Arena."
        />
        <main className={s.page}>
          <section
            className={`sd-panel ${s.panel}`}
            aria-labelledby="coach-start-title"
            data-coach-hero-launch={recommendedLesson?.id || undefined}
            onClick={(event) => {
              if (!recommendedLesson) return;
              if (event.target?.closest?.('button, a, input, select, textarea, [role="button"]')) return;
              startLesson(recommendedLesson);
            }}
          >
            <div className={s.panelHead}>
              <h2 id="coach-start-title" className={s.sectionTitle}>Local Coach Review</h2>
              <p className={s.facts} role="status" aria-label={`${reviewedThisVisit.size} of ${LESSONS.length} lessons reviewed this visit`}>
                <span><strong className={s.ice}>{reviewedThisVisit.size}</strong> Of {LESSONS.length} Reviewed This Visit</span>
              </p>
            </div>
            <motion.button type="button" className={`sd-button sd-primary ${s.button} ${s.primary} ${s.full}`} whileTap={{ scale: 0.98 }} onClick={() => startLesson(recommendedLesson)}>
              {reviewedThisVisit.size ? 'Continue Local Module' : 'Start Local Coach Review'}
            </motion.button>
          </section>

          <section className={`sd-panel ${s.panel}`} aria-labelledby="coach-study-room">
            <h2 id="coach-study-room" className={s.sectionTitle}>Study With A Partner</h2>
            <div className={s.actions}>
              <button type="button" data-launch-coop-study-room="true" data-coop-room-href={coopStudyRoomHref}
                onClick={() => router.push(coopStudyRoomHref)} className={`sd-button sd-primary ${s.button}`}>
                Start A Study Room
              </button>
              <button type="button" data-copy-coop-study-room="true" onClick={handleCopyCoopStudyRoom} className={`sd-button ${s.button}`}>
                Copy Study Room Link
              </button>
            </div>
            {coopCopyStatus === 'copied' && <p role="status" className={s.note}>Link Copied.</p>}
            {coopCopyStatus === 'failed' && (
              <label className={s.label}>Copy This Link <input className={s.input} readOnly value={`${window.location.origin}${coopStudyRoomHref}`} onFocus={(event) => event.target.select()} /></label>
            )}
          </section>

          <section
            data-coach-mode-homework="true"
            className={`sd-panel ${s.panel}`}
            aria-labelledby="coach-homework-title"
          >
            <div className={s.panelHead}>
              <div>
                <p className={s.eyebrow}>Server-Verified Training Quotas</p>
                <h2 id="coach-homework-title" className={s.sectionTitle}>Active Coach Homework Quotas</h2>
              </div>
              {homeworkSignedIn && (
                <span className={s.tag}>
                  {countLabel(homeworkAssignments.length, 'Quota')}
                </span>
              )}
            </div>

            {!homeworkSignedIn ? (
              <div className={s.panel}>
                <p className={s.copy}>
                  Sign In To Track Assigned Coach Homework Quotas With Server-Verified Arena Hand Counts And Accuracy Targets.
                </p>
                <div className={s.actions}>
                  <Link href="/hub/training/weakness-scanner" className={`sd-button ${s.button}`}>
                    Scan Leaks To Assign Homework
                  </Link>
                </div>
              </div>
            ) : homeworkLoading ? (
              <p role="status" className={s.copy}>Loading Server-Verified Homework Quotas...</p>
            ) : homeworkError ? (
              <p role="status" className={s.error}>{homeworkError}</p>
            ) : homeworkAssignments.length === 0 ? (
              <div className={s.panel}>
                <p className={s.copy}>
                  No Active Coach Homework Quotas Yet. Assign A 20-Hand Quota From Weakness Scanner To Track Verified Progress Here.
                </p>
                <div className={s.actions}>
                  <Link href="/hub/training/weakness-scanner" className={`sd-button sd-primary ${s.button}`}>
                    Open Weakness Scanner
                  </Link>
                </div>
              </div>
            ) : (
              <div className={s.panel}>
                {homeworkAssignments.map((hw) => {
                  const prog = hw.progress || {};
                  const handsCompleted = Number(prog.handsCompleted) || 0;
                  const targetHands = Math.max(1, Number(hw.targetHands) || 20);
                  const accuracyPct = Number(prog.accuracyPct) || 0;
                  const targetAccuracyPct = Number(hw.targetAccuracyPct) || 85;
                  const progressPct = Math.min(100, Math.max(0, Number(prog.progressPct) || Math.round((handsCompleted / targetHands) * 100)));
                  const isVerifiedComplete = Boolean(prog.verifiedComplete);
                  const drillHref = `/hub/training/arena/${encodeURIComponent(hw.gameId || 'cash-002')}?level=1&homeworkKey=${encodeURIComponent(hw.recordKey || hw.id || '')}&source=coach-mode-homework`;

                  return (
                    <article key={hw.recordKey || hw.id} className={`sd-metric ${s.card}`}>
                      <div className={s.panelHead}>
                        <strong className={s.subTitle}>{hw.title}</strong>
                        <span className={isVerifiedComplete ? `${s.tag} ${s.up}` : s.tag}>
                          {isVerifiedComplete ? 'Verified Complete' : 'In Progress'}
                        </span>
                      </div>

                      <div className={s.facts}>
                        <span>
                          Progress:{' '}
                          <strong>
                            {countLabel(handsCompleted, 'Hand')} / {countLabel(targetHands, 'Hand')}
                          </strong>
                        </span>
                        <span>
                          Accuracy:{' '}
                          <strong className={accuracyPct >= targetAccuracyPct ? s.up : s.ice}>
                            {accuracyPct}%
                          </strong>{' '}
                          (Target {targetAccuracyPct}%)
                        </span>
                      </div>

                      <div
                        className={s.track}
                        role="progressbar"
                        aria-label={`${hw.title} Progress`}
                        aria-valuenow={progressPct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <motion.div
                          className={isVerifiedComplete ? `${s.fill} ${s.fillUp}` : s.fill}
                          animate={{ width: `${progressPct}%` }}
                        />
                      </div>

                      <div className={s.actions}>
                        <Link href={drillHref} className={`sd-button sd-primary ${s.button}`}>
                          Launch Homework Drill
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className={s.panel} aria-labelledby="coach-modules-title">
            <header className={`sd-panel ${s.panel}`}>
              <p className={s.eyebrow}>Choose Your Discipline</p>
              <h2 id="coach-modules-title" className={s.sectionTitle}>Enter A Training Chamber</h2>
              <p className={s.facts}><span>30 Audited Scenarios</span><span>Four Meaningful Choices</span><span>Manual Analysis</span></p>
            </header>
            <div className={s.cardGrid}>
              {LESSONS.map((lesson, i) => (
                <motion.button
                  type="button"
                  key={lesson.id}
                  className={`sd-panel ${s.moduleCard}`}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.055 }}
                  whileTap={{ scale: 0.99 }}
                  onClick={() => startLesson(lesson)}
                >
                  <span className={s.moduleArt}>
                    <img src={lesson.art} alt="" width="1200" height="751" loading={i < 3 ? 'eager' : 'lazy'} />
                    <span className={s.tag}>{lesson.code}</span>
                    {reviewedThisVisit.has(lesson.id) && <span className={`${s.tag} ${s.moduleDone}`}><CheckIcon size={14} /> Reviewed This Visit</span>}
                  </span>
                  <span className={s.moduleBody}>
                    <span className={s.sectionTitle}>{lesson.name}</span>
                    <span className={s.copy}>{lesson.desc}</span>
                    <span className={s.facts}>
                      <span><strong className={s.ice}>{lesson.concepts.length}</strong> Concepts</span>
                      <span><strong className={s.ice}>{lesson.quiz.length}</strong> Decisions</span>
                    </span>
                  </span>
                  <span className={s.moduleFoot}>Enter Module <b aria-hidden>›</b></span>
                </motion.button>
              ))}
            </div>
          </section>

          {/* Server-Rendered Educational Methodology & FAQ Guide */}
          <section
            data-coach-seo-guide="true"
            aria-labelledby="coach-methodology-heading"
            style={{
              marginTop: 24,
              padding: '22px 20px',
              borderRadius: 8,
              background: '#0a1a2b',
              border: '1px solid rgba(56, 189, 248, 0.24)',
              color: '#E4E6EB',
              display: 'grid',
              gap: 18,
            }}
          >
            <header style={{ display: 'grid', gap: 6 }}>
              <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#00D4FF' }}>
                Structured Poker Coaching Curriculum
              </p>
              <h2 id="coach-methodology-heading" style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#E4E6EB', lineHeight: 1.3 }}>
                How Guided GTO Coach Mode Builds Street-By-Street Poker Mastery
              </h2>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.65, color: '#94a3b8' }}>
                Jumping Straight Into High-Speed Solver Drills Without Understanding Underlying Range Mechanics Often Leads To Rote Memorization That Breaks Down On Unfamiliar Runouts. Smarter.Poker Coach Mode Bridges Theory And Execution Through Six Calibrated Strategy Chambers, Synchronized Partner Study Rooms, And Server-Verified Homework Quotas Linked Directly To Your Real Weaknesses.
              </p>
            </header>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
              <article style={{ padding: 14, borderRadius: 6, background: '#071321', border: '1px solid rgba(56, 189, 248, 0.18)', display: 'grid', gap: 6 }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#38BDF8' }}>
                  1. Concept Calibration Before Decision Testing
                </h3>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                  Every Chamber Opens With Three Focused Concept Calibrations Explaining Exact Quantitative Baselines Such As 100BB 6-Max Opening Frequencies, Polarized Versus Linear 3-Bet Ranges, Flop Texture Range Advantage, Minimum Defense Frequency Math, Turn Range Evolution, And River Bluff-To-Value Ratios Before Testing Your Retention Across Five Audited Decisions.
                </p>
              </article>

              <article style={{ padding: 14, borderRadius: 6, background: '#071321', border: '1px solid rgba(56, 189, 248, 0.18)', display: 'grid', gap: 6 }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#38BDF8' }}>
                  2. Collaborative Partner Study Rooms
                </h3>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                  Talking Through Poker Spots Aloud With A Study Partner Exposes Blind Spots Faster Than Solo Browsing. Generate A Shared Study Room Link Directly From Coach Mode To Load Identical Holdem Positions, Stack Depths, And Street Contexts On Both Screens For Structured Group Hand Reviews And Coaching Calls.
                </p>
              </article>

              <article style={{ padding: 14, borderRadius: 6, background: '#071321', border: '1px solid rgba(56, 189, 248, 0.18)', display: 'grid', gap: 6 }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#38BDF8' }}>
                  3. Server-Verified Homework Accountability
                </h3>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                  Once Conceptual Calibration Is Complete, Transition Straight Into Your Active Coach Homework Quotas. Each Assignment Tracks Verified Arena Hand Volume Against An 85 Percent Accuracy Goal So Every Study Week Produces Auditable Skill Gains Across Preflop, Flop, Turn, And River Trees.
                </p>
              </article>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <Link href="/hub/training/weakness-scanner" style={{ color: '#00D4FF', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                Assign Quotas From Weakness Scanner
              </Link>
              <Link href="/hub/training/preflop-charts" style={{ color: '#00D4FF', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                Browse Multi-Stack Preflop Charts
              </Link>
              <Link href="/hub/training/spot-lab" style={{ color: '#38BDF8', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                Explore 52-Card Runouts In Spot Lab
              </Link>
              <Link href="/hub/poker-academy" style={{ color: '#38BDF8', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                Start Free 100-Lesson Poker Academy
              </Link>
            </div>

            <div style={{ display: 'grid', gap: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#E4E6EB' }}>
                Frequently Asked Questions
              </h3>
              {COACH_MODE_FAQS.map((faq) => (
                <article
                  key={faq.q}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 6,
                    background: '#040d18',
                    border: '1px solid rgba(56, 189, 248, 0.16)',
                    display: 'grid',
                    gap: 6,
                  }}
                >
                  <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#38BDF8', lineHeight: 1.4 }}>
                    {faq.q}
                  </h4>
                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                    {faq.a}
                  </p>
                </article>
              ))}
            </div>
          </section>
        </main>
      </div>
      <HubPageSummary page="training-coach-mode" />
    </>
  );
}
