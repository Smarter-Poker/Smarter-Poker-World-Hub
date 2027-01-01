/**
 * AcademyContextualBridge.jsx
 * Lightweight, zero-network interactive 1-spot micro-tryout and matched
 * Zero-To-Hero Poker Academy course bridge for /learn/* SEO guides.
 * SSR-safe, pure React state, #SMARTERDESIGN compliant.
 */

import React, { useState } from 'react';
import Link from 'next/link';
import {
  GraduationCap,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Play,
} from 'lucide-react';
import { recordAcademyFunnelEvent } from '../../lib/academy/academyTelemetry';
import SmarterScheduleAlertBar from './SmarterScheduleAlertBar';

export const ACADEMY_CONTEXTUAL_SPOTS = Object.freeze({
  hands: {
    badge: 'Starting Hands Tryout',
    headline: 'Master The 169 Starting Hand Matrix In Zero-To-Hero Academy',
    prompt: 'You are dealt A\u2660 J\u2660 on the Button in a 6-Max cash game after everyone folds to you. What is the winning default play?',
    choices: [
      { id: 'limp', label: 'Limp Behind To See A Cheap Flop' },
      { id: 'open-raise', label: 'Open-Raise 2.5x To Build The Pot In Position' },
      { id: 'fold', label: 'Fold Because Ace-Jack Can Be Dominated' },
    ],
    correctId: 'open-raise',
    explanation: 'Ace-Jack suited is a strong top-10% hand on the Button. Open-raising takes initiative, denies blind equity, and builds a pot where you act last on every street.',
    courseHref: '/hub/training/academy/phase-3/course-3-1',
    courseTitle: 'Course 3.1: Starting Hand Strength & The 169 Matrix',
    ctaLabel: 'Open Starting Hands Course',
  },
  positions: {
    badge: 'Position Advantage Tryout',
    headline: 'Turn Seat Position Into Free Information Every Orbit',
    prompt: 'Why should your opening hand range from the Button (BTN) be dramatically wider than your range from Under The Gun (UTG)?',
    choices: [
      { id: 'postflop-last', label: 'Fewer Players Left To Wake Up + You Act Last Postflop' },
      { id: 'better-cards', label: 'The Dealer Deals Stronger Cards To Late Seats' },
      { id: 'smaller-blinds', label: 'Button Raises Cost Half As Many Chips' },
    ],
    correctId: 'postflop-last',
    explanation: 'From the Button, only two blinds remain preflop and you act last on the flop, turn, and river, giving you maximum control over pot size and bluff timing.',
    courseHref: '/hub/training/academy/phase-1/course-1-4',
    courseTitle: 'Course 1.4: Table Positions & Clockwise Flow',
    ctaLabel: 'Open Position Mastery Course',
  },
  'board-textures': {
    badge: 'Board Texture Tryout',
    headline: 'Read Dry, Wet & Monotone Flops Instantly',
    prompt: 'You open-raise from the Cutoff and the Big Blind calls. The flop comes K\u2660 7\u2666 2\u2663 (rainbow, dry). Which c-bet strategy fits best?',
    choices: [
      { id: 'high-freq-small', label: 'High-Frequency Small C-Bet (25% To 33% Pot)' },
      { id: 'check-everything', label: 'Check 100% Of Hands Including Pocket Kings' },
      { id: 'overbet-always', label: 'Overbet 150% Pot With Every Bluff' },
    ],
    correctId: 'high-freq-small',
    explanation: 'Dry King-high boards heavily favor the preflop raiser range. A small 25% to 33% c-bet puts immediate pressure on missed floats while risking very little.',
    courseHref: '/hub/training/academy/phase-4/course-4-1',
    courseTitle: 'Course 4.1: Hand Buckets & Board Texture Reading',
    ctaLabel: 'Open Board Texture Course',
  },
  leaks: {
    badge: 'Leak Plugger Tryout',
    headline: 'Plug The Top Low-Stakes Leaks Before They Drain Your Roll',
    prompt: 'Which common beginner habit leaks the most big blinds per 100 hands in low-stakes cash games?',
    choices: [
      { id: 'open-limp-call', label: 'Open-Limping Weak Offsuit Hands & Calling 3-Bets Out Of Position' },
      { id: 'folding-utg', label: 'Folding Junk Hands Like 9-3 Offsuit Under The Gun' },
      { id: 'value-bet-thin', label: 'Betting Strong Top Pairs For Value Against Calling Stations' },
    ],
    correctId: 'open-limp-call',
    explanation: 'Open-limping surrenders initiative and invites multiway pots with dominated hands. Tightening up preflop and entering pots with a raise plugs the single biggest leak fast.',
    courseHref: '/hub/training/academy/phase-5/course-5-1',
    courseTitle: 'Course 5.1: Exploiting Low-Stakes Pools & Player Profiling',
    ctaLabel: 'Open Leak-Fixing Course',
  },
  stakes: {
    badge: 'Stakes & Bankroll Tryout',
    headline: 'Move Up Stakes With Disciplined Bankroll Rules',
    prompt: 'You are grinding a live 1/2 BB No-Limit Holdem game with 100 BB (200 Chips) buy-ins. What is a safe recreational bankroll buffer to absorb normal variance?',
    choices: [
      { id: '3-buyins', label: '3 Buy-Ins (300 BB) So You Can Reload Twice' },
      { id: '20-30-buyins', label: '20 To 30 Buy-Ins (2,000 To 3,000 BB)' },
      { id: '1-buyin', label: '1 Buy-In (100 BB) Because Good Players Rarely Lose' },
    ],
    correctId: '20-30-buyins',
    explanation: 'Even winning players regularly experience 5 to 10 buy-in downswings. Holding 20 to 30 buy-ins (2,000 to 3,000 BB) protects your A-game from pressured decisions.',
    courseHref: '/hub/training/academy/phase-5/course-5-3',
    courseTitle: 'Course 5.3: Bankroll Discipline, Variance & Tilt-Proof Mindset',
    ctaLabel: 'Open Bankroll & Stakes Course',
  },
  'hud-stats': {
    badge: 'HUD Stat Reading Tryout',
    headline: 'Decode VPIP, PFR & 3-Bet Profiles In Seconds',
    prompt: 'An opponent shows 48 VPIP / 6 PFR over 200 hands (huge gap between calling and raising). How should you adjust?',
    choices: [
      { id: 'triple-barrel-air', label: 'Triple-Barrel Bluff Air Frequently' },
      { id: 'value-bet-wider', label: 'Value Bet Wider & Trim Pure Bluffs Against This Calling Station' },
      { id: 'fold-top-pair', label: 'Fold Top Pair Whenever They Call Your Flop Bet' },
    ],
    correctId: 'value-bet-wider',
    explanation: 'A 48/6 profile is a classic loose-passive calling station. They call far too wide and rarely fold, so expand your thin value bets and cut low-equity bluffs.',
    courseHref: '/hub/training/academy/phase-5/course-5-1',
    courseTitle: 'Course 5.1: Exploiting Low-Stakes Pools & Player Profiling',
    ctaLabel: 'Open Player Profiling Course',
  },
  matchups: {
    badge: 'Preflop Equity Tryout',
    headline: 'Know Exact All-In Equities Without Guessing',
    prompt: 'Before the flop in Texas Holdem, what is the approximate all-in equity matchup of Pocket Jacks (J\u2660 J\u2665) versus Ace-King Offsuit (A\u2666 K\u2663)?',
    choices: [
      { id: 'classic-flip', label: 'Classic Coin Flip: Roughly 57% For JJ vs 43% For AKo' },
      { id: 'huge-dog', label: 'AKo Is An 80% Favorite Because Both Cards Are Overcards' },
      { id: 'jj-90', label: 'Pocket Jacks Win Over 90% Of The Time' },
    ],
    correctId: 'classic-flip',
    explanation: 'A pocket pair against two overcards is a classic poker race, with the pair holding a slight edge (about 57% vs 43% against offsuit overcards).',
    courseHref: '/hub/training/academy/phase-3/course-3-4',
    courseTitle: 'Course 3.4: Effortless Poker Math: Outs, Rule Of 4 & 2 & Pot Odds',
    ctaLabel: 'Open Equity & Math Course',
  },
  'famous-hands': {
    badge: 'Pro Hand Breakdown Tryout',
    headline: 'Think Street By Street Like High-Stakes Pros',
    prompt: 'When studying a famous televised river bluff, what matters most for deciding if the bluff makes money long term?',
    choices: [
      { id: 'whether-it-worked', label: 'Only Whether The Opponent Folded That One Time' },
      { id: 'blockers-fold-equity', label: 'Blockers, Credible Value Story & Required Fold Equity' },
      { id: 'speech-play', label: 'Talking Loudly To Intimidate The Table' },
    ],
    correctId: 'blockers-fold-equity',
    explanation: 'Avoid results-oriented thinking. Great bluffs block the opponent strongest calling hands, tell a believable story across all streets, and clear their breakeven fold threshold.',
    courseHref: '/hub/training/academy/phase-4/course-4-4',
    courseTitle: 'Course 4.4: Smart Bluffing, Semi-Bluffing & Turn/River Plans',
    ctaLabel: 'Open Street-By-Street Course',
  },
  'tournament-stages': {
    badge: 'Tournament Stage Tryout',
    headline: 'Adapt Seamlessly From Early Levels To The Bubble & Final Table',
    prompt: 'You have 22 big blinds on the direct money bubble against a 65-BB chip leader raising wide. How does ICM change your calling range?',
    choices: [
      { id: 'tighter-calls', label: 'Call Tighter Because Busting Costs More Than Doubling Wins' },
      { id: 'wider-calls', label: 'Call Much Wider Than Cash Games To Build A Stack' },
      { id: 'no-change', label: 'Play Identically To A 100-BB Cash Game' },
    ],
    correctId: 'tighter-calls',
    explanation: 'Independent Chip Model (ICM) pressure makes survival chips worth more than newly won chips near pay jumps, so medium stacks must tighten all-in calls significantly.',
    courseHref: '/hub/training/academy/phase-5/course-5-2',
    courseTitle: 'Course 5.2: Cash Games vs. Tournament (MTT) Strategy',
    ctaLabel: 'Open MTT Strategy Course',
  },
  formulas: {
    badge: 'Poker Formula Tryout',
    headline: 'Master Pot Odds, MDF & EV Formulas In Minutes',
    prompt: 'The pot is 100 Chips and your opponent bets 50 Chips on the river. What exact percentage of the time must your call win to break even?',
    choices: [
      { id: '25-pct', label: '25% (50 Chips Risked Divided By 200-Chip Final Pot)' },
      { id: '50-pct', label: '50% Because They Bet Half The Pot' },
      { id: '33-pct', label: '33% (50 Chips Risked Divided By 150 Chips Before Calling)' },
    ],
    correctId: '25-pct',
    explanation: 'Pot odds divide your call (50 Chips) by the total final pot after you call (100 + 50 + 50 = 200 Chips). 50 / 200 equals 25% required equity.',
    courseHref: '/hub/training/academy/phase-3/course-3-4',
    courseTitle: 'Course 3.4: Effortless Poker Math: Outs, Rule Of 4 & 2 & Pot Odds',
    ctaLabel: 'Open Poker Math Course',
  },
  'player-types': {
    badge: 'Exploitative Profiling Tryout',
    headline: 'Spot Every Archetype & Counter Them Automatically',
    prompt: 'Against a super-tight "Nit" who only plays 12% of hands and suddenly check-raises your turn bet on a dry board, what is the disciplined exploit?',
    choices: [
      { id: 'hero-call-pair', label: 'Hero-Call One Pair Because You Hate Being Bluffed' },
      { id: 'fold-one-pair', label: 'Over-Fold One-Pair Hands Because Their Range Is Heavily Value-Weighted' },
      { id: 'min-click-bluff', label: 'Min-Re-Raise With Air To Assert Dominance' },
    ],
    correctId: 'fold-one-pair',
    explanation: 'Tight passive players severely under-bluff big turn and river raises. Respect their aggression and save huge amounts by folding medium-strength bluff-catchers.',
    courseHref: '/hub/training/academy/phase-5/course-5-1',
    courseTitle: 'Course 5.1: Exploiting Low-Stakes Pools & Player Profiling',
    ctaLabel: 'Open Player Archetypes Course',
  },
  roadmaps: {
    badge: 'Study Roadmap Tryout',
    headline: 'Follow A Proven 30-Day Path From Fundamentals To Profitable Play',
    prompt: 'What is the highest-return weekly study loop for an improving poker player with 30 minutes a day?',
    choices: [
      { id: 'memorize-random', label: 'Watch Random Highlight Clips Without Reviewing Your Own Hands' },
      { id: 'structured-plus-review', label: '1 Structured Lesson + 1 Interactive Lab + Tagging 3 Real Hands' },
      { id: 'play-12-tables', label: 'Immediately Open 12 Tables To Force Volume' },
    ],
    correctId: 'structured-plus-review',
    explanation: 'Pairing structured lessons with active decision drills and quick hand reviews builds pattern recognition far faster than passive watching or autopilot volume.',
    courseHref: '/hub/training/academy/phase-5/course-5-4',
    courseTitle: 'Course 5.4: The 30-Day Winning Playbook & 15-Second Hand Logging',
    ctaLabel: 'Open 30-Day Playbook Course',
  },
  'mental-game': {
    badge: 'Tilt-Proof Mindset Tryout',
    headline: 'Build A Bulletproof Stop-Loss & Tilt Reset Routine',
    prompt: 'You lose two straight all-ins as an 80% favorite in the first hour and feel an urge to play loose to get even. What is the pro move?',
    choices: [
      { id: 'move-up', label: 'Move Up Stakes To Win The Losses Back Faster' },
      { id: 'stop-loss-reset', label: 'Trigger Your Stop-Loss Or Take A 15-Minute Reset Walk' },
      { id: 'play-every-hand', label: 'Play Every Hand Until Variance Balances Out Tonight' },
    ],
    correctId: 'stop-loss-reset',
    explanation: 'Chasing losses turns normal variance into compounding C-game errors. Stepping away preserves your bankroll so you return playing your A-game tomorrow.',
    courseHref: '/hub/training/academy/phase-5/course-5-3',
    courseTitle: 'Course 5.3: Bankroll Discipline, Variance & Tilt-Proof Mindset',
    ctaLabel: 'Open Mindset & Tilt Course',
  },
  'live-poker-tells': {
    badge: 'Live Tells Tryout',
    headline: 'Separate Reliable Physical Tells From Hollywood Myths',
    prompt: 'A recreational player bets large on the river, freezes motionless, and stares straight down at the felt after looking away quickly. What does this classic pattern usually lean toward?',
    choices: [
      { id: 'often-bluff-tension', label: 'Elevated Tension Often Leaning Toward A Bluff Or Marginal Hand' },
      { id: 'guaranteed-nuts', label: '100% Guaranteed Pocket Aces Every Single Time' },
      { id: 'ignore-betting', label: 'Ignore All Betting Lines And Decide Purely On Eye Contact' },
    ],
    correctId: 'often-bluff-tension',
    explanation: 'Reliable live tells are tie-breakers layered on top of solid hand reading. Freezing up after a big river bet often signals stress, while relaxed posture leans strong.',
    courseHref: '/hub/training/academy/phase-2/course-2-4',
    courseTitle: 'Course 2.4: Your First Live Cardroom Or Home Game',
    ctaLabel: 'Open Live Poker Course',
  },
  'online-vs-live-poker': {
    badge: 'Live vs Online Tryout',
    headline: 'Adjust Instantly Between Online 6-Max & Live 1/2 BB Tables',
    prompt: 'Compared to online 6-Max tables, what is the biggest preflop adjustment required in a typical live 1/2 BB cardroom game?',
    choices: [
      { id: 'larger-isos-multiway', label: 'Expect Multiway Limped Pots & Use Larger Isolation Raises (4x To 5x+)' },
      { id: 'min-raise-all', label: 'Min-Raise 2x Over Four Limpers Every Orbit' },
      { id: 'bluff-five-way', label: 'Bluff Dry Flops Into Five Calling Stations' },
    ],
    correctId: 'larger-isos-multiway',
    explanation: 'Live low-stakes tables feature far more limpers and wider calling ranges. Sizing up isolation raises and tightening multiway bluffs unlocks massive live win rates.',
    courseHref: '/hub/training/academy/phase-2/course-2-4',
    courseTitle: 'Course 2.4: Your First Live Cardroom Or Home Game',
    ctaLabel: 'Open Live Cardroom Course',
  },
  'poker-as-a-business': {
    badge: 'Pro Economics Tryout',
    headline: 'Treat Poker Like A Real Edge-And-Variance Business',
    prompt: 'Why can a winning live player with a solid 7 BB/hour edge still finish a 100-hour month in the red?',
    choices: [
      { id: 'short-term-variance', label: 'Normal Standard Deviation Easily Swings Outcomes Over 100 Hours' },
      { id: 'edge-vanished', label: 'A Losing Month Proves You Have Zero Edge Forever' },
      { id: 'rake-doubles', label: 'Casinos Double The Rake During Losing Sessions' },
    ],
    correctId: 'short-term-variance',
    explanation: 'Live poker runs roughly 25 to 30 hands per hour, so 100 hours is only around 2,800 hands. Separating process quality from short-term results is essential for longevity.',
    courseHref: '/hub/training/academy/phase-5/course-5-3',
    courseTitle: 'Course 5.3: Bankroll Discipline, Variance & Tilt-Proof Mindset',
    ctaLabel: 'Open Pro Bankroll Course',
  },
  'poker-myths-debunked': {
    badge: 'Poker Myths Tryout',
    headline: 'Replace Table Myths With Real Mathematical Truth',
    prompt: 'Someone at the table says "Always slow-play Pocket Aces preflop to trap." Why is that myth costly at low stakes?',
    choices: [
      { id: 'multiway-equity-drop', label: 'Limping Lets Multiple Trash Hands Crack Aces Cheaply & Shrinks The Pot' },
      { id: 'aces-illegal-limp', label: 'House Rules Forbid Limping Pocket Pairs' },
      { id: 'aces-lose-heads-up', label: 'Pocket Aces Perform Worse Heads-Up Than 6-Way' },
    ],
    correctId: 'multiway-equity-drop',
    explanation: 'Pocket Aces dominate heads-up (over 80% equity) but lose huge equity multiway. Raising builds the pot immediately while isolating fewer opponents.',
    courseHref: '/hub/training/academy/phase-1/course-1-1',
    courseTitle: 'Course 1.1: The Deck, Chips & Objective',
    ctaLabel: 'Start Zero-To-Hero Basics',
  },
  'format-migration-guide': {
    badge: 'Format Transition Tryout',
    headline: 'Switch Between Cash Games & Tournaments Without Carrying Leaks',
    prompt: 'When a 100-BB cash-game player enters a tournament at 25 BB effective with antes in play, what must change first?',
    choices: [
      { id: 'high-card-steals', label: 'Value High-Card Blockers More & Trim Speculative Small Suited Connectors' },
      { id: 'set-mine-all', label: 'Call 4x Raises With 2-2 To Set Mine At 20 BB Deep' },
      { id: 'never-3bet-shove', label: 'Never Re-Steal All-In Preflop Under 25 BB' },
    ],
    correctId: 'high-card-steals',
    explanation: 'Shallow stacks reduce implied odds for suited connectors and small pairs while antes reward aggressive steals and re-shoves with strong high-card blockers.',
    courseHref: '/hub/training/academy/phase-5/course-5-2',
    courseTitle: 'Course 5.2: Cash Games vs. Tournament (MTT) Strategy',
    ctaLabel: 'Open Cash vs MTT Course',
  },
  'best-poker-players-of-all-time': {
    badge: 'Champion Habits Tryout',
    headline: 'Build The Core Skills Shared By Every Hall-Of-Fame Pro',
    prompt: 'What fundamental edge separates consistent long-term winners from break-even regulars across every poker era?',
    choices: [
      { id: 'thin-value-discipline', label: 'Relentless Thin Value Betting, Game Selection & Emotional Discipline' },
      { id: 'hero-calling-always', label: 'Never Folding Top Pair On Any River' },
      { id: 'playing-every-pot', label: 'Entering 60% Of Pots To Stay Unpredictable' },
    ],
    correctId: 'thin-value-discipline',
    explanation: 'Elite pros compound small edges every orbit: picking softer games, extracting thin value when ahead, making disciplined folds, and protecting their mindset.',
    courseHref: '/hub/training/academy/phase-4/course-4-3',
    courseTitle: 'Course 4.3: Value Betting, Pot Control & Winning Folds',
    ctaLabel: 'Open Value & Discipline Course',
  },
  'cheat-sheets': {
    badge: 'Cheat Sheet Drill Tryout',
    headline: 'Turn Reference Charts Into Automatic Felt Instincts',
    prompt: 'You are in the Big Blind facing a 2.5x Button open-raise in a 6-Max cash game. Why does a preflop chart defend wider here than from Early Position?',
    choices: [
      { id: 'discount-closes-action', label: 'You Already Posted 1 BB (Better Pot Odds) & Your Call Closes Action' },
      { id: 'bb-acts-last', label: 'The Big Blind Acts Last On The Flop, Turn, And River' },
      { id: 'button-always-bluffs', label: 'Button Opens Never Contain Strong Pairs' },
    ],
    correctId: 'discount-closes-action',
    explanation: 'Closing the preflop action with 1 BB already invested gives the Big Blind an attractive price against a wide Button range, justifying disciplined wide defense.',
    courseHref: '/hub/training/academy/phase-3/course-3-2',
    courseTitle: 'Course 3.2: Winning Preflop Opening (RFI By Seat)',
    ctaLabel: 'Open Preflop Charts Course',
  },
  category: {
    badge: 'Academy Quick Check',
    headline: 'Put This Strategy Guide Into Action Inside Zero-To-Hero Academy',
    prompt: 'In Texas Holdem, what are the four betting streets of a complete hand in exact order?',
    choices: [
      { id: 'correct-order', label: 'Preflop, Flop (3 Cards), Turn (1 Card), River (1 Card)' },
      { id: 'wrong-order', label: 'Flop, Preflop, River, Showdown' },
      { id: 'three-streets', label: 'Preflop, Turn (3 Cards), River (2 Cards)' },
    ],
    correctId: 'correct-order',
    explanation: 'Every hand progresses across Preflop (2 hole cards), Flop (3 community cards), Turn (4th card), and River (5th card) with a betting round on each street.',
    courseHref: '/hub/training/academy/phase-1/course-1-3',
    courseTitle: 'Course 1.3: Anatomy Of A Hand: Streets & Actions',
    ctaLabel: 'Start Guided Academy Course',
  },
  general: {
    badge: '1-Spot Academy Tryout',
    headline: 'Go From Reading Poker Guides To Mastering The Felt In 30 Days',
    prompt: 'You face a 20 BB bet into a 40 BB pot on the flop with a 9-out flush draw (2 cards to come). Should you call?',
    choices: [
      { id: 'call-profitable', label: 'Call: 36% Draw Equity Beats The 25% Pot Odds Required' },
      { id: 'fold-miss', label: 'Fold Because You Only Have High Card Right Now' },
      { id: 'min-raise-always', label: 'Never Call Draws Unless You Already Made A Pair' },
    ],
    correctId: 'call-profitable',
    explanation: 'Using the Rule of 4, 9 outs on the flop give roughly 36% equity. Calling 20 BB to contest an 80 BB total pot only requires 25% equity, making this a clear profitable call.',
    courseHref: '/hub/training/academy/phase-1/course-1-1',
    courseTitle: 'Course 1.1: The Deck, Chips & Objective',
    ctaLabel: 'Start Zero-To-Hero Free',
  },
});

function resolveSpotLessonMeta(courseHref) {
  const match = /\/(phase-[1-5])\/(course-([1-5])-([1-4]))$/.exec(String(courseHref || ''));
  if (!match) {
    return {
      phaseId: 'phase-1',
      courseId: 'course-1-1',
      lessonId: 'lesson-1-1-1',
    };
  }
  return {
    phaseId: match[1],
    courseId: match[2],
    lessonId: 'lesson-' + match[3] + '-' + match[4] + '-1',
  };
}

export function resolveAcademyContextualSpot(topic) {
  const key = String(topic || 'general').trim().toLowerCase();
  const base = ACADEMY_CONTEXTUAL_SPOTS[key]
    ? { key, ...ACADEMY_CONTEXTUAL_SPOTS[key] }
    : { key: 'general', ...ACADEMY_CONTEXTUAL_SPOTS.general };
  return {
    ...base,
    ...resolveSpotLessonMeta(base.courseHref),
  };
}

export default function AcademyContextualBridge({ topic = 'general', customHeadline = null }) {
  const spot = resolveAcademyContextualSpot(topic);
  const [selectedId, setSelectedId] = useState(null);

  const isAnswered = Boolean(selectedId);
  const isCorrect = Boolean(isAnswered && selectedId === spot.correctId);
  const displayHeadline = customHeadline || spot.headline;

  function handleSelectChoice(choiceId) {
    setSelectedId(choiceId);
    recordAcademyFunnelEvent('seo_micro_try', {
      phaseId: spot.phaseId,
      courseId: spot.courseId,
      lessonId: spot.lessonId,
      result: choiceId === spot.correctId ? 'pass' : 'fail',
    });
  }

  return (
    <section
      aria-label="Zero-To-Hero Poker Academy Interactive Tryout"
      data-academy-contextual-bridge={spot.key}
      data-training-authority="authored-curriculum-server-graded"
      style={{
        width: '100%',
        boxSizing: 'border-box',
        margin: '28px 0 24px',
        padding: '20px',
        borderRadius: 10,
        background:
          'linear-gradient(135deg, rgba(0, 212, 255, 0.11) 0%, rgba(11, 18, 32, 0.96) 58%, rgba(56, 189, 248, 0.1) 100%)',
        border: '1px solid rgba(56, 189, 248, 0.34)',
        boxShadow: '0 10px 28px rgba(4, 13, 24, 0.42)',
        display: 'grid',
        gap: 14,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div style={{ display: 'grid', gap: 6, flex: '1 1 280px', minWidth: 0 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              width: 'fit-content',
              padding: '3px 9px',
              borderRadius: 4,
              background: 'rgba(0, 212, 255, 0.12)',
              border: '1px solid rgba(0, 212, 255, 0.34)',
              fontSize: 12,
              fontWeight: 800,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              color: '#00D4FF',
            }}
          >
            <GraduationCap size={14} aria-hidden="true" />
            <span>Zero-To-Hero Academy {'\u00B7'} {spot.badge}</span>
          </div>

          <h2
            style={{
              margin: 0,
              fontSize: 'clamp(17px, 2.2vw, 21px)',
              fontWeight: 800,
              lineHeight: 1.25,
              color: '#F8FAFC',
            }}
          >
            {displayHeadline}
          </h2>
        </div>

        {isAnswered && (
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            style={{
              minHeight: 44,
              padding: '4px 12px',
              borderRadius: 6,
              border: '1px solid rgba(148, 163, 184, 0.34)',
              background: 'rgba(255, 255, 255, 0.05)',
              color: '#CBD5E1',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <RotateCcw size={12} aria-hidden="true" />
            <span>Try Again</span>
          </button>
        )}
      </div>

      <div
        style={{
          padding: '14px 16px',
          borderRadius: 8,
          background: 'rgba(6, 16, 31, 0.9)',
          border: '1px solid rgba(0, 212, 255, 0.24)',
          display: 'grid',
          gap: 10,
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            color: '#38BDF8',
          }}
        >
          <Sparkles size={13} color="#00D4FF" aria-hidden="true" />
          <span>1-Spot Interactive Micro-Tryout</span>
        </div>

        <p
          style={{
            margin: 0,
            fontSize: 14,
            fontWeight: 700,
            lineHeight: 1.45,
            color: '#F8FAFC',
          }}
        >
          {spot.prompt}
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: 8,
          }}
        >
          {spot.choices.map((choice, idx) => {
            const chosen = selectedId === choice.id;
            const isRightOption = choice.id === spot.correctId;
            let borderColor = 'rgba(148, 163, 184, 0.28)';
            let background = 'rgba(15, 23, 42, 0.88)';
            let textColor = '#E2E8F0';

            if (isAnswered) {
              if (isRightOption) {
                borderColor = '#7DD3FC';
                background = 'rgba(125, 211, 252, 0.16)';
                textColor = '#E0F2FE';
              } else if (chosen) {
                borderColor = '#F87171';
                background = 'rgba(248, 113, 113, 0.16)';
                textColor = '#FECACA';
              }
            }

            return (
              <button
                key={choice.id}
                type="button"
                aria-pressed={chosen}
                onClick={() => handleSelectChoice(choice.id)}
                style={{
                  minHeight: 44,
                  padding: '9px 12px',
                  borderRadius: 6,
                  border: '1px solid ' + borderColor,
                  background,
                  color: textColor,
                  fontSize: 13,
                  fontWeight: chosen || (isAnswered && isRightOption) ? 800 : 600,
                  lineHeight: 1.35,
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span style={{ color: '#38BDF8', fontWeight: 800, flexShrink: 0 }}>
                  {String.fromCharCode(65 + idx)}.
                </span>
                <span>{choice.label}</span>
              </button>
            );
          })}
        </div>

        {isAnswered && (
          <div
            role="status"
            style={{
              padding: '10px 12px',
              borderRadius: 6,
              background: isCorrect
                ? 'rgba(125, 211, 252, 0.12)'
                : 'rgba(56, 189, 248, 0.12)',
              border: isCorrect
                ? '1px solid rgba(125, 211, 252, 0.42)'
                : '1px solid rgba(56, 189, 248, 0.4)',
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
            }}
          >
            {isCorrect ? (
              <CheckCircle2 size={17} color="#7DD3FC" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
            ) : (
              <XCircle size={17} color="#F87171" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
            )}
            <div style={{ fontSize: 13, lineHeight: 1.5, color: '#E2E8F0' }}>
              <strong style={{ color: isCorrect ? '#F4F8FF' : '#BAE6FD', marginRight: 6 }}>
                {isCorrect ? 'Spot On!' : 'Great Check - Here Is Why:'}
              </strong>
              <span>{spot.explanation}</span>
            </div>
          </div>
        )}
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ fontSize: 12.5, fontWeight: 600, color: '#BAE6FD' }}>
          Matched Course: <strong style={{ color: '#F8FAFC' }}>{spot.courseTitle}</strong>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <Link
            href={spot.courseHref}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 7,
              minHeight: 44,
              padding: '0 16px',
              borderRadius: 6,
              background: '#00D4FF',
              color: '#06101F',
              fontSize: 13.5,
              fontWeight: 800,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            <Play size={14} aria-hidden="true" />
            <span>{spot.ctaLabel}</span>
          </Link>

          <Link
            href="/hub/training/academy/felt-lab"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              minHeight: 44,
              padding: '0 14px',
              borderRadius: 6,
              background: 'rgba(11, 18, 32, 0.85)',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              color: '#E2E8F0',
              fontSize: 13,
              fontWeight: 700,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            <span>Try Felt Lab Free</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>

          <Link
            href="/hub/poker-academy"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              minHeight: 44,
              padding: '0 14px',
              borderRadius: 6,
              background: 'rgba(56, 189, 248, 0.14)',
              border: '1px solid rgba(125, 211, 252, 0.38)',
              color: '#BAE6FD',
              fontSize: 13,
              fontWeight: 800,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            <span>All 20 Free Courses</span>
          </Link>
        </div>
      </div>
      <div style={{ marginTop: 14 }}>
        <SmarterScheduleAlertBar
          variant="learn"
          label={spot.badge || 'Poker Strategy'}
          redirectPath={spot.courseHref || '/hub/poker-academy'}
        />
      </div>
    </section>
  );
}
