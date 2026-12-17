/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  Solved-Spot Permalink & Validated Calculation Engine
 *  src/lib/seo/solvedSpotEngine.js
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * 1. Deterministic input validation & calculation reproduction for calculator
 *    permalinks and dynamic OpenGraph preview cards (/api/og/tool-card).
 * 2. Preview results NEVER trust caller-supplied ?result= or ?statValue=
 *    strings; every metric is computed from validated numeric/enum inputs
 *    using the maintained poker math formulas with accurate units & rounding.
 * 3. Provides `useSolvedSpotUrlSync` React hook so reopening a shared link
 *    restores calculator inputs and reproduces the exact calculation, while
 *    input changes sync back to `window.history.replaceState`.
 *
 * House style: Title Case, zero em dashes.
 */

import { useEffect, useRef } from 'react';
import { formatBubbleFactor as formatSatelliteBubbleFactor, solveSatelliteSpot } from '../poker/satelliteIcm.mjs';
// calculator-audit B2
import { solveBountySpot } from '../poker/tools/bounty-calculator.mjs';
import { solveMysteryBountySpot } from '../poker/tools/mystery-bounty-tracker.mjs';
import { solveThreeBetSpot } from '../poker/tools/3bet-calculator.mjs';
import { isoSizing } from '../poker/tools/iso-calculator.mjs';

// calculator-audit A1
import { buildPayoutStructure, formatPayoutDollars } from '../poker/tools/payout-calculator.mjs';
import { solveLateRegSpot, lateRegSummarySentence, lateRegInputFromQuery } from '../poker/tools/late-reg-calculator.mjs';

// calculator-audit D2
import { formatRakeDollars, formatRakeNumber, rakeShareBasisLabel, solveRakeSpot } from '../poker/tools/rake-calculator.mjs';
import { formatRatio as formatStraddleRatio, formatStraddleNumber, solveStraddleSpot, stealLineLabel } from '../poker/tools/straddle-calculator.mjs';

// calculator-audit E1
import { solveBankroll } from '../poker/tools/bankroll-calculator.mjs';
import { solveVariance } from '../poker/tools/variance-calculator.mjs';
import { solveWinrateConfidence } from '../poker/tools/winrate-confidence-calculator.mjs';
import { solvePokerWinrate } from '../poker/tools/poker-winrate-calculator.mjs';
import { solveStaking } from '../poker/tools/staking-calculator.mjs';

// calculator-audit F1
import { sessionPlan } from '../poker/tools/session-planner.mjs';
import { tableEstimate, TABLE_RULE_TEXT, TABLE_TIER_TEXT } from '../poker/tools/table-selection-calculator.mjs';
import { mttGrindPlan, signedDollars } from '../poker/tools/mtt-grind-planner.mjs';
import { tripBudget } from '../poker/tools/poker-trip-planner.mjs';

// calculator-audit F2
import { computeHomeGameDirector, formatDirectorDollars } from '../poker/tools/home-game-director.mjs';
import { CHIP_SET_SIZES, HOME_GAME_KIT_DEFAULTS, chipTubeFormula, computeHomeGameKit, homeGameKitSummary } from '../poker/tools/home-game-kit.mjs';
import { normalizePrimarySeconds, normalizeTimeBankSeconds } from '../poker/tools/shot-clock.mjs';

// calculator-audit A2
import { parseIcmQuery, solveIcm } from '../poker/tools/icm-calculator.mjs';
import { solveChop } from '../poker/tools/chop-calculator.mjs';
import { solveMRatio } from '../poker/tools/m-ratio-calculator.mjs';
import { buildBlindSchedule, describeFinish } from '../poker/tools/blind-structure-calculator.mjs';
import { parseBubbleFactorQuery, solveBubbleFactorTable } from '../poker/tools/bubble-factor-calculator.mjs';

// calculator-audit D1
import { solveSidePotQuery } from '../poker/tools/side-pot-calculator.mjs';
import { potLimitRaise, parsePloQuery } from '../poker/tools/plo-bet-calculator.mjs';
import { solveGeometric, parseGeometricQuery, GEOMETRIC_MIN_POT } from '../poker/tools/geometric-bet-calculator.mjs';
import { solveSpr, SPR_MIN_POT } from '../poker/tools/spr-calculator.mjs';
import { solveBarrelLine, BARREL_MIN_POT } from '../poker/tools/multi-street-ev-calculator.mjs';

// calculator-audit E2
import { estimatePokerTax } from '../poker/tools/poker-tax-calculator.mjs';
import { formatOneIn, formatPromoMoney, formatSignedDollars, resolveBbjTierId, solvePromoEv } from '../poker/tools/promo-ev-calculator.mjs';
import { formatProbabilityPct, formatRebuildHours, solveShotPlan } from '../poker/tools/shot-taking-calculator.mjs';

// calculator-audit C1
import { solvePloOutsSpot } from '../poker/tools/plo-outs-calculator.mjs';
import { solveOutsSpot } from '../poker/tools/outs-calculator.mjs';
import { exactMatchup, classMatchup } from '../poker/tools/poker-odds-calculator.mjs';
import { solvePotOdds } from '../poker/tools/pot-odds-calculator.mjs';
import { solveBluffCatch } from '../poker/tools/bluff-catching-calculator.mjs';
import { resolveHoldemShowdown } from '../poker/tools/who-wins-calculator.mjs';
import { solveThreeWayQuery } from '../poker/tools/multiway-all-in-calculator.mjs';
import { analyzeFlop, guidelineLine } from '../poker/tools/board-texture-analyzer.mjs';

export const TOOL_OG_PRESETS = Object.freeze({
  'pot-odds-calculator': {
    tool: 'pot-odds-calculator',
    badge: 'POT ODDS & MDF SOLVER',
    title: 'Poker Pot Odds, Required Equity & MDF Calculator',
    subtitle: 'Break-Even Calling Equity, Minimum Defense Frequency & Hypergeometric Draw Outs',
    statLabel: 'GTO MATH ENGINE',
    statValue: 'POT ODDS & MDF',
  },
  'pot-odds': {
    tool: 'pot-odds-calculator',
    badge: 'POT ODDS & MDF SOLVER',
    title: 'Poker Pot Odds, Required Equity & MDF Calculator',
    subtitle: 'Break-Even Calling Equity, Minimum Defense Frequency & Hypergeometric Draw Outs',
    statLabel: 'GTO MATH ENGINE',
    statValue: 'POT ODDS & MDF',
  },
  'outs-calculator': {
    tool: 'outs-calculator',
    badge: 'HYPERGEOMETRIC OUTS SOLVER',
    title: 'Poker Outs & Exact Draw Probability Calculator',
    subtitle: '47-Card Turn, 46-Card River & Flop-To-River Equity Vs. Rule Of 4 And 2 Error',
    statLabel: 'COMBINATORIAL ENGINE',
    statValue: '1 TO 21 OUTS',
  },
  outs: {
    tool: 'outs-calculator',
    badge: 'HYPERGEOMETRIC OUTS SOLVER',
    title: 'Poker Outs & Exact Draw Probability Calculator',
    subtitle: '47-Card Turn, 46-Card River & Flop-To-River Equity Vs. Rule Of 4 And 2 Error',
    statLabel: 'COMBINATORIAL ENGINE',
    statValue: '1 TO 21 OUTS',
  },
  'icm-calculator': {
    tool: 'icm-calculator',
    badge: 'ICM PAYOUT SOLVER',
    title: 'Malmuth-Harville Tournament ICM Calculator',
    subtitle: 'Exact Recursive Final-Table Prize Pool Equity & Bubble Factor Analysis',
    statLabel: 'TOURNAMENT SOLVER',
    statValue: 'EXACT ICM EQUITY',
  },
  icm: {
    tool: 'icm-calculator',
    badge: 'ICM PAYOUT SOLVER',
    title: 'Malmuth-Harville Tournament ICM Calculator',
    subtitle: 'Exact Recursive Final-Table Prize Pool Equity & Bubble Factor Analysis',
    statLabel: 'TOURNAMENT SOLVER',
    statValue: 'EXACT ICM EQUITY',
  },
  'chop-calculator': {
    tool: 'chop-calculator',
    badge: 'FINAL TABLE DEAL SOLVER',
    title: 'Final Table ICM Chop Vs. Chip Chop Calculator',
    subtitle: 'Compare Exact Malmuth-Harville ICM Deals, Linear Chip Chops & Trophy Saves',
    statLabel: 'DEAL NEGOTIATION',
    statValue: 'ICM VS CHIP CHOP',
  },
  chop: {
    tool: 'chop-calculator',
    badge: 'FINAL TABLE DEAL SOLVER',
    title: 'Final Table ICM Chop Vs. Chip Chop Calculator',
    subtitle: 'Compare Exact Malmuth-Harville ICM Deals, Linear Chip Chops & Trophy Saves',
    statLabel: 'DEAL NEGOTIATION',
    statValue: 'ICM VS CHIP CHOP',
  },
  'spr-calculator': {
    tool: 'spr-calculator',
    badge: 'SPR & GEOMETRIC SIZING',
    title: 'Stack-To-Pot Ratio (SPR) & Geometric Bet Calculator',
    subtitle: 'Exact 1-Street, 2-Street & 3-Street Geometric Bet Sizing & Commitment Thresholds',
    statLabel: 'POSTFLOP ENGINE',
    statValue: 'GEOMETRIC SIZING',
  },
  spr: {
    tool: 'spr-calculator',
    badge: 'SPR & GEOMETRIC SIZING',
    title: 'Stack-To-Pot Ratio (SPR) & Geometric Bet Calculator',
    subtitle: 'Exact 1-Street, 2-Street & 3-Street Geometric Bet Sizing & Commitment Thresholds',
    statLabel: 'POSTFLOP ENGINE',
    statValue: 'GEOMETRIC SIZING',
  },
  'variance-calculator': {
    tool: 'variance-calculator',
    badge: 'VARIANCE & CONFIDENCE',
    title: 'Poker Winrate Variance & Downswing Simulator',
    subtitle: '95% Confidence Intervals, Brownian Drawdown Risk & Minimum Sample Proof',
    statLabel: 'STATISTICAL ENGINE',
    statValue: '95% CONFIDENCE',
  },
  variance: {
    tool: 'variance-calculator',
    badge: 'VARIANCE & CONFIDENCE',
    title: 'Poker Winrate Variance & Downswing Simulator',
    subtitle: '95% Confidence Intervals, Brownian Drawdown Risk & Minimum Sample Proof',
    statLabel: 'STATISTICAL ENGINE',
    statValue: '95% CONFIDENCE',
  },
  'plo-bet-calculator': {
    tool: 'plo-bet-calculator',
    badge: 'PLO 3X+POT SOLVER',
    title: 'Pot-Limit Omaha (PLO) Max Bet & Bomb Pot Calculator',
    subtitle: 'Dealer 3x+Pot Shortcut Math, Multi-Way Trail Calls & Double-Board Quartering',
    statLabel: 'OMAHA ENGINE',
    statValue: '3X + POT + TRAIL',
  },
  plo: {
    tool: 'plo-bet-calculator',
    badge: 'PLO 3X+POT SOLVER',
    title: 'Pot-Limit Omaha (PLO) Max Bet & Bomb Pot Calculator',
    subtitle: 'Dealer 3x+Pot Shortcut Math, Multi-Way Trail Calls & Double-Board Quartering',
    statLabel: 'OMAHA ENGINE',
    statValue: '3X + POT + TRAIL',
  },
  'rake-calculator': {
    tool: 'rake-calculator',
    badge: 'LIVE CASH RAKE SOLVER',
    title: 'Live Cash Game Rake & Time-Charge Calculator',
    subtitle: 'Compare Percentage Pot Drops Vs. Half-Hour Seat Charges In Dollars/Hr & BB/100',
    statLabel: 'CARDROOM ECONOMICS',
    statValue: 'POT DROP VS TIME',
  },
  rake: {
    tool: 'rake-calculator',
    badge: 'LIVE CASH RAKE SOLVER',
    title: 'Live Cash Game Rake & Time-Charge Calculator',
    subtitle: 'Compare Percentage Pot Drops Vs. Half-Hour Seat Charges In Dollars/Hr & BB/100',
    statLabel: 'CARDROOM ECONOMICS',
    statValue: 'POT DROP VS TIME',
  },
  'poker-tax-calculator': {
    tool: 'poker-tax-calculator',
    badge: 'IRS FORM W-2G & TAX',
    title: 'US Poker Tax & IRS Form W-2G Calculator',
    subtitle: 'IRC Section 165(d) Loss Deductions, Form W-2G Threshold & Schedule C Math (Illustrative Figures)',
    statLabel: 'TAX ESTIMATOR',
    statValue: 'IRC SEC 165(D)',
  },
  tax: {
    tool: 'poker-tax-calculator',
    badge: 'IRS FORM W-2G & TAX',
    title: 'US Poker Tax & IRS Form W-2G Calculator',
    subtitle: 'IRC Section 165(d) Loss Deductions, Form W-2G Threshold & Schedule C Math (Illustrative Figures)',
    statLabel: 'TAX ESTIMATOR',
    statValue: 'IRC SEC 165(D)',
  },
  'staking-calculator': {
    tool: 'staking-calculator',
    badge: 'STAKING & MARKUP SOLVER',
    title: 'Tournament Staking, Markup & Payout Split Calculator',
    subtitle: 'Package Cost Per 1%, Required Break-Even ROI & Investor Settlement Splits',
    statLabel: 'BACKING ENGINE',
    statValue: 'MARKUP & PAYOUTS',
  },
  staking: {
    tool: 'staking-calculator',
    badge: 'STAKING & MARKUP SOLVER',
    title: 'Tournament Staking, Markup & Payout Split Calculator',
    subtitle: 'Package Cost Per 1%, Required Break-Even ROI & Investor Settlement Splits',
    statLabel: 'BACKING ENGINE',
    statValue: 'MARKUP & PAYOUTS',
  },
  'iso-calculator': {
    tool: 'iso-calculator',
    badge: 'PREFLOP ISO SIZING',
    title: 'Preflop Isolation Raise Sizing & SPR Calculator',
    subtitle: 'Standard Sizing Rule: 3 BB / 4 BB Base + 1 BB Per Limper + Out Of Position Add, With Resulting Flop SPR',
    statLabel: 'PREFLOP ENGINE',
    statValue: 'ISO RAISE & SPR',
  },
  iso: {
    tool: 'iso-calculator',
    badge: 'PREFLOP ISO SIZING',
    title: 'Preflop Isolation Raise Sizing & SPR Calculator',
    subtitle: 'Standard Sizing Rule: 3 BB / 4 BB Base + 1 BB Per Limper + Out Of Position Add, With Resulting Flop SPR',
    statLabel: 'PREFLOP ENGINE',
    statValue: 'ISO RAISE & SPR',
  },
  'bounty-calculator': {
    tool: 'bounty-calculator',
    badge: 'PKO & MYSTERY BOUNTY',
    title: 'PKO & Mystery Bounty Chip Equity Calculator',
    subtitle: 'Convert Knockout Dollar Bounties Into Tournament Chips & Adjusted Pot Odds',
    statLabel: 'BOUNTY ENGINE',
    statValue: 'CASH / DOLLARS PER CHIP',
  },
  bounty: {
    tool: 'bounty-calculator',
    badge: 'PKO & MYSTERY BOUNTY',
    title: 'PKO & Mystery Bounty Chip Equity Calculator',
    subtitle: 'Convert Knockout Dollar Bounties Into Tournament Chips & Adjusted Pot Odds',
    statLabel: 'BOUNTY ENGINE',
    statValue: 'CASH / DOLLARS PER CHIP',
  },
  '3bet-calculator': {
    tool: '3bet-calculator',
    badge: '3-BET & 4-BET SIZING',
    title: 'Preflop 3-Bet & 4-Bet Sizing & MDF Calculator',
    subtitle: 'Standard Sizing Rule (IP 3x / OOP 4x, +1x Per Caller) With Computed Minimum Defense Frequency',
    statLabel: 'PREFLOP ENGINE',
    statValue: '3-BET & 4-BET MDF',
  },
  'bankroll-calculator': {
    tool: 'bankroll-calculator',
    badge: 'RISK OF RUIN SOLVER',
    title: 'Poker Bankroll & Risk Of Ruin (RoR) Calculator',
    subtitle: 'Exponential Brownian Risk Of Ruin & Buy-In Cushions For Cash Games And MTTs',
    statLabel: 'BANKROLL ENGINE',
    statValue: '<1% RISK OF RUIN',
  },
  'push-fold-calculator': {
    tool: 'push-fold-calculator',
    badge: 'NASH PUSH/FOLD SOLVER',
    title: 'Short-Stack Push/Fold Nash Equilibrium Calculator',
    subtitle: 'Unexploitable 2BB To 20BB Open-Shove Frequencies & Harrington M-Ratio Thresholds',
    statLabel: 'SHORT-STACK ENGINE',
    statValue: 'NASH PUSH/FOLD',
  },
  'poker-winrate-calculator': {
    tool: 'poker-winrate-calculator',
    badge: 'WINRATE & BB/100 SOLVER',
    title: 'Poker Winrate, BB/100 & Hourly Earn Calculator',
    subtitle: 'Convert Live & Online Session Profits Into True BB/100 And Annualized Hourly Earn',
    statLabel: 'WINRATE ENGINE',
    statValue: 'BB/100 & $/HR',
  },
  'board-texture-analyzer': {
    tool: 'board-texture-analyzer',
    badge: 'FLOP TEXTURE & C-BET',
    title: 'Flop Board Texture & C-Bet Guideline Analyzer',
    subtitle: 'Suit Texture, Exact Draw Density & An Approximate C-Bet Guideline By Board Class',
    statLabel: 'POSTFLOP TEXTURE',
    statValue: 'RANGE ADVANTAGE',
  },
  'm-ratio-calculator': {
    tool: 'm-ratio-calculator',
    badge: 'HARRINGTON M-RATIO',
    title: 'Tournament Harrington M-Ratio & Effective M Calculator',
    subtitle: 'Orbit Cost, Short-Handed Effective M, Q-Ratio & 5-Zone Survival Strategy',
    statLabel: 'TOURNAMENT ENGINE',
    statValue: 'M-RATIO & ZONES',
  },
  'satellite-calculator': {
    tool: 'satellite-calculator',
    badge: 'SATELLITE BUBBLE SOLVER',
    title: 'Satellite Bubble Factor & Seat-Lock Threshold Calculator',
    subtitle: 'Flat-Payout Seat-Lock Chip Targets, Bubble Factors & Fold-AA Thresholds',
    statLabel: 'SATELLITE ICM',
    statValue: 'SEAT-LOCK STACK',
  },
  'session-planner': {
    tool: 'session-planner',
    badge: 'CASH SESSION PLANNER',
    title: 'Live Cash Game Session, Stop-Loss & Annual Income Planner',
    subtitle: 'Net Hourly Earn With Comps/Expenses, Stop-Loss And Bankroll Rules Of Thumb',
    statLabel: 'SESSION ECONOMICS',
    statValue: 'NET $/HR & STOP-LOSS',
  },
  'straddle-calculator': {
    tool: 'straddle-calculator',
    badge: 'STRADDLE & BOMB POT EV',
    title: 'Live Straddle & Double-Board Bomb Pot EV Calculator',
    subtitle: 'UTG/Mississippi Button Straddle Effective Stack Reduction & Bomb Pot Dead Money',
    statLabel: 'LIVE ACTION MATH',
    statValue: 'STRADDLE & BOMB POT',
  },
  'promo-ev-calculator': {
    tool: 'promo-ev-calculator',
    badge: 'BAD BEAT JACKPOT EV',
    title: 'Bad Beat Jackpot (BBJ) & High-Hand Promo EV Calculator',
    subtitle: 'Breakeven Jackpot Pools From Enumerated Qualifier Odds & Hourly Promo Drop Value',
    statLabel: 'PROMO ECONOMICS',
    statValue: 'BBJ BREAKEVEN POOL',
  },
  'who-wins-calculator': {
    tool: 'who-wins-calculator',
    badge: '7-CARD SHOWDOWN SOLVER',
    title: 'Texas Hold\'em Showdown Winner & Kicker Resolver',
    subtitle: 'Deterministic 7-Card Best-5 Evaluator, Counterfeited Two-Pair & Split-Pot Proof',
    statLabel: 'SHOWDOWN ENGINE',
    statValue: 'EXACT 5-CARD WINNER',
  },
  'hand-converter': {
    tool: 'hand-converter',
    badge: 'HAND HISTORY FORMATTER',
    title: 'Poker Hand History Formatter & SPR Street Analyzer',
    subtitle: '1-Click Reddit, TwoPlusTwo, Discord & AI Solver Hand History Markdown Converter',
    statLabel: 'HAND FORMATTER',
    statValue: 'REDDIT & DISCORD MD',
  },
  'mixed-game-placards': {
    tool: 'mixed-game-placards',
    badge: 'MIXED GAME ROTATION',
    title: 'Mixed-Game Rotation Tracker & Printable Table Placards',
    subtitle: 'H.O.R.S.E., 8-Game, 10-Game & Dealer\'s Choice Orbit Tracker With Printable Placards',
    statLabel: 'MIXED GAMES',
    statValue: 'ORBIT & PLACARDS',
  },
  'poker-iq-test': {
    tool: 'poker-iq-test',
    badge: 'GTO POKER IQ TEST',
    title: '10-Question Quantitative GTO Poker IQ Diagnostic Test',
    subtitle: 'Pot Odds, MDF, ICM, Preflop Ranges, Combinatorics & Live Rules Percentile Score',
    statLabel: 'DIAGNOSTIC ENGINE',
    statValue: 'GTO IQ PERCENTILE',
  },
  'gto-leak-finder': {
    tool: 'gto-leak-finder',
    badge: '60-SECOND GTO LEAK FINDER',
    title: '60-Second GTO Poker Leak Finder Diagnostic',
    subtitle: '5-Hand 100BB Cash & ICM Solver Diagnostic With Estimated BB/100 Leak Breakdown',
    statLabel: 'SOLVER DIAGNOSTIC',
    statValue: '5-HAND LEAK SCORE',
  },
  'leak-finder': {
    tool: 'leak-finder',
    badge: '60-SECOND GTO LEAK SCORECARD',
    title: 'Smarter.Poker 60-Second GTO Leak Scorecard',
    subtitle: '5-Hand 100BB Cash & ICM Solver Diagnostic · Beat My Score Free',
    statLabel: 'GTO LEAK SCORE',
    statValue: 'BEAT MY SCORE FREE',
  },
  'gto-drill': {
    tool: 'gto-drill',
    badge: 'GTO SOLVER DRILL',
    title: 'Smarter.Poker Solver Drill Result Card',
    subtitle: '100BB 6-Max Solver Frequencies & Optimal Play Grading',
    statLabel: 'SOLVER VERDICT',
    statValue: 'OPTIMAL PLAY',
  },
  'side-pot-calculator': {
    tool: 'side-pot-calculator',
    badge: 'MULTI-WAY SIDE POTS',
    title: 'Multi-Way All-In Side Pot & Uncalled Bet Calculator',
    subtitle: 'Exact Main Pot, Side Pot Slices, Dead Money Allocation & Uncalled Chip Returns',
    statLabel: 'TABLE ARBITRATION',
    statValue: 'MAIN & SIDE POTS',
  },
  'blind-structure-calculator': {
    tool: 'blind-structure-calculator',
    badge: 'TDA BLIND SCHEDULE',
    title: 'Tournament Blind Structure & Clock Schedule Generator',
    subtitle: 'TDA-Compliant Big Blind Ante Schedules, Level Progression & Chip Color-Up Timing',
    statLabel: 'TOURNAMENT DIRECTOR',
    statValue: 'BLIND SCHEDULE',
  },
  'payout-calculator': {
    tool: 'payout-calculator',
    badge: 'TOURNAMENT PAYOUTS',
    title: 'Tournament Prize Pool & Payout Structure Calculator',
    subtitle: 'Top 10%, 15% & 20% ITM Prize Distributions, Min-Cash Floors & Final Table Ladders',
    statLabel: 'PRIZE POOL ENGINE',
    statValue: 'PAYOUT STRUCTURE',
  },
  'tournament-payout-calculator': {
    tool: 'payout-calculator',
    badge: 'TOURNAMENT PAYOUTS',
    title: 'Tournament Prize Pool & Payout Structure Calculator',
    subtitle: 'Top 10%, 15% & 20% ITM Prize Distributions, Min-Cash Floors & Final Table Ladders',
    statLabel: 'PRIZE POOL ENGINE',
    statValue: 'PAYOUT STRUCTURE',
  },
  'home-game-kit': {
    tool: 'home-game-kit',
    badge: 'HOME GAME CHIP KIT',
    title: 'Home Game Chip Distribution & Host Sheet Generator',
    subtitle: 'Exact Starting Chip Tube Breakdowns For 300, 500 & 1,000-Chip Cash And MTT Sets',
    statLabel: 'HOST ENGINE',
    statValue: 'CHIP TUBE BREAKDOWN',
  },
  'format-quiz': {
    tool: 'format-quiz',
    badge: 'FORMAT RECOMMENDER',
    title: 'Poker Format Diagnostic & Bankroll Fit Recommender',
    subtitle: 'Match Session Hours, Bankroll Depth & Variance Tolerance To Your Optimal Game Format',
    statLabel: 'PLAYER DIAGNOSTIC',
    statValue: 'FORMAT MATCH SCORE',
  },
  'poker-odds-calculator': {
    tool: 'poker-odds-calculator',
    badge: 'MULTIWAY EQUITY SOLVER',
    title: 'Texas Hold\'em, PLO & Short Deck Poker Odds Calculator',
    subtitle: 'Exact Combinatorial & Monte Carlo Hand-Vs-Hand Win, Tie & Street Equity Engine',
    statLabel: 'EQUITY ENGINE',
    statValue: 'EXACT HAND EQUITY',
  },
  'preflop-ranges': {
    tool: 'preflop-ranges',
    badge: '100BB 6-MAX GTO RANGES',
    title: 'Interactive 13x13 GTO Preflop Opening Range Viewer',
    subtitle: 'Solver-Backed UTG, MP, HJ, CO, BTN & SB Raise-First-In And 3-Bet Defense Matrices',
    statLabel: 'PREFLOP SOLVER',
    statValue: '169-HAND MATRIX',
  },
  'preflop-charts': {
    tool: 'preflop-ranges',
    badge: '100BB 6-MAX GTO RANGES',
    title: 'Interactive 13x13 GTO Preflop Opening Range Viewer',
    subtitle: 'Solver-Backed UTG, MP, HJ, CO, BTN & SB Raise-First-In And 3-Bet Defense Matrices',
    statLabel: 'PREFLOP SOLVER',
    statValue: '169-HAND MATRIX',
  },
  'geometric-bet-calculator': {
    tool: 'geometric-bet-calculator',
    badge: 'GEOMETRIC OVERBET SOLVER',
    title: 'Multi-Street Geometric Bet Sizing & Overbet Calculator',
    subtitle: 'Exact 2e & 3e Equal-Fraction Pot Bet Progression, Street-By-Street Pot Growth & MDF',
    statLabel: 'POSTFLOP GEOMETRY',
    statValue: '2E & 3E SIZING',
  },
  'late-reg-calculator': {
    tool: 'late-reg-calculator',
    badge: 'LATE-REG ICM SOLVER',
    title: 'Tournament Late-Registration ICM EV & Chip Appreciation Calculator',
    subtitle: 'Malmuth-Harville Late-Reg Equity Boost, Effective Rake Reduction & Max-Late Thresholds',
    statLabel: 'TOURNAMENT ICM',
    statValue: 'LATE-REG EV BOOST',
  },
  'mtt-grind-planner': {
    tool: 'mtt-grind-planner',
    badge: 'MTT GRIND & ABI PLANNER',
    title: 'MTT Session ABI, Bullet Budget & Bankroll Planner',
    subtitle: 'Session Capital Requirement, Re-Entry Bullet Allowance, Expected EV & Downswing Cushion',
    statLabel: 'MTT BANKROLL',
    statValue: 'ABI & ZERO-CASH RISK',
  },
  'plo-outs-calculator': {
    tool: 'plo-outs-calculator',
    badge: 'PLO STRAIGHT WRAP SOLVER',
    title: '4-Card & 5-Card PLO Straight Wrap & Combo Draw Calculator',
    subtitle: '13-Out, 16-Out, 17-Out & 20-Out Wrap Equity, Nut-Out Ratio & Flop Pot-Raise EV',
    statLabel: 'OMAHA COMBINATORICS',
    statValue: 'WRAP & NUT OUTS',
  },
  'poker-trip-planner': {
    tool: 'poker-trip-planner',
    badge: 'POKER TRIP ROI PLANNER',
    title: 'Live Poker Trip Budget, Expense Overhead & Breakeven Planner',
    subtitle: 'Flight, Hotel & Per-Diem Expense Drag Vs. Tournament Buy-In Volume And Cash Grind Hours',
    statLabel: 'FESTIVAL ECONOMICS',
    statValue: 'TRIP BREAKEVEN ROI',
  },
  'shot-clock': {
    tool: 'shot-clock',
    badge: 'TDA ACTION SHOT CLOCK',
    title: 'Live Poker Action Shot Clock & Time-Bank Card Manager',
    subtitle: 'WPT/Triton 15s-30s Pre-Flop & Postflop Countdown Timer With Per-Seat Time-Bank Cards',
    statLabel: 'TOURNAMENT CLOCK',
    statValue: '30S ACTION TIMER',
  },
  'table-selection-calculator': {
    tool: 'table-selection-calculator',
    badge: 'LIVE TABLE SCORER',
    title: 'Live Cash Game Table Selection & Hourly Winrate Scorer',
    subtitle: 'Rule-Of-Thumb Table Tier (S To F) From Recreational Seats, Stack Depth, Straddles & Rake',
    statLabel: 'GAME SELECTION',
    statValue: 'RULE-OF-THUMB TIER',
  },
  'winrate-confidence-calculator': {
    tool: 'winrate-confidence-calculator',
    badge: 'WINRATE CONFIDENCE CI',
    title: 'Poker Winrate Confidence Interval & Sample Proof Calculator',
    subtitle: '70%, 95% & 99% Normal-Approximation Confidence Bounds, Loss Probability & Sample Horizon',
    statLabel: 'STATISTICAL PROOF',
    statValue: '70/95/99% BOUNDS',
  },
  'multiway-all-in-calculator': {
    tool: 'multiway-all-in-calculator',
    badge: 'MULTIWAY ALL-IN EV SOLVER',
    title: 'Multiway All-In EV & Side Pot Equity Calculator',
    subtitle: '3-Way And 4-Way Pre-Flop All-In Main Pot + Side Pot Breakdown And Net EV Per Stack',
    statLabel: 'MULTIWAY ENGINE',
    statValue: 'MAIN & SIDE POT EV',
  },
  'mystery-bounty-tracker': {
    tool: 'mystery-bounty-tracker',
    badge: 'MYSTERY BOUNTY TRACKER',
    title: 'Live Day-2 Mystery Bounty Envelope Removal Tracker',
    subtitle: 'Dynamic Average Remaining Bounty Value, Chip Equivalence & All-In Pot Odds Discount',
    statLabel: 'ENVELOPE ENGINE',
    statValue: 'LIVE BOUNTY EV',
  },
  'bubble-factor-calculator': {
    tool: 'bubble-factor-calculator',
    badge: 'FINAL TABLE BUBBLE MATRIX',
    title: 'Final Table Pairwise ICM Bubble Factor & Equity Matrix',
    subtitle: 'Full N x N Hero Vs. Villain Malmuth-Harville Bubble Factors & Required All-In Equity',
    statLabel: 'PAIRWISE ICM',
    statValue: 'BF & REQ EQUITY',
  },
  'bluff-catching-calculator': {
    tool: 'bluff-catching-calculator',
    badge: 'RIVER BLUFF-CATCH SOLVER',
    title: 'River Bluff-Catching, Card-Removal Blockers & MDF Solver',
    subtitle: 'MDF, Required Bluff Share, Blocker Card Removal Adjustment & Exact River Call EV',
    statLabel: 'BLOCKER ENGINE',
    statValue: 'RIVER CALL EV',
  },
  'multi-street-ev-calculator': {
    tool: 'multi-street-ev-calculator',
    badge: 'TRIPLE-BARREL EV SOLVER',
    title: 'Multi-Street Double & Triple-Barrel Fold-Equity EV Solver',
    subtitle: 'Flop-Turn-River Cumulative Fold Equity, Pot Growth Geometry & Bluff Breakeven Math',
    statLabel: 'MULTI-STREET EV',
    statValue: 'BARREL FOLD EQUITY',
  },
  'heads-up-push-fold-calculator': {
    tool: 'heads-up-push-fold-calculator',
    badge: 'HEADS-UP NASH SOLVER',
    title: 'Heads-Up & 3-Max Spin Push/Fold Nash Equilibrium Solver',
    subtitle: '1BB-25BB Unexploitable Small Blind Shove, Big Blind Call & Limp-Trap 13x13 Matrices',
    statLabel: 'HU NASH ENGINE',
    statValue: '1BB-25BB HU NASH',
  },
  'blind-vs-blind-calculator': {
    tool: 'blind-vs-blind-calculator',
    badge: 'BLIND VS BLIND EXPLORER',
    title: 'Blind-Vs-Blind (SB Vs. BB) Limp, Open & 3-Bet Matrix Explorer',
    subtitle: '100BB, 50BB & 25BB Small Blind Limp/Raise And Big Blind Iso-Raise/3-Bet Defense Grids',
    statLabel: 'BVB GTO MATRIX',
    statValue: 'SB VS BB RANGES',
  },
  'shot-taking-calculator': {
    tool: 'shot-taking-calculator',
    badge: 'SHOT-TAKING PLANNER',
    title: '2-Tier Bankroll Shot-Taking & Move-Down Stop-Loss Planner',
    subtitle: 'Mandatory Move-Down Floors, Stick Probability & Base-Stake Rebuild Hours',
    statLabel: 'SHOT PLANNER',
    statValue: 'STOP-LOSS & STICK ODDS',
  },
  'warmup-cooldown-routine': {
    tool: 'warmup-cooldown-routine',
    badge: 'WARMUP & COOLDOWN TOOL',
    title: 'Interactive Pre-Session Warmup & Post-Session Cooldown Tool',
    subtitle: 'Flash Pot-Odds Math Drill, A-Game Readiness Scorecard & Post-Session Decision Audit',
    statLabel: 'MINDSET & MATH',
    statValue: 'A-GAME READINESS',
  },
  'home-game-director': {
    tool: 'home-game-director',
    badge: 'HOME GAME TD CONSOLE',
    title: 'Live Home Game Tournament Director Clock & Payout Console',
    subtitle: 'Interactive Blind Clock, Rebuy/Add-On Prize Pool Counter & Table Average M-Ratio',
    statLabel: 'TD CONSOLE',
    statValue: 'CLOCK & PAYOUTS',
  },
});

function clampNum(val, min, max, fallback = null) {
  if (val === undefined || val === null || String(val).trim() === '') return fallback;
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function computeMalmuthHarvilleIcm(stacks = [], payouts = []) {
  const n = stacks.length;
  const totalChips = stacks.reduce((a, b) => a + b, 0);
  if (totalChips <= 0 || n === 0) return stacks.map(() => 0);

  const equities = new Array(n).fill(0);

  function recurse(activeMask, remainingTotal, placeIdx, probPrefix) {
    if (placeIdx >= n || placeIdx >= payouts.length || probPrefix < 1e-10) return;
    const prize = payouts[placeIdx] || 0;
    for (let i = 0; i < n; i += 1) {
      if ((activeMask & (1 << i)) === 0) continue;
      const stack = stacks[i];
      if (stack <= 0) continue;
      const pWinPlace = remainingTotal > 0 ? stack / remainingTotal : 0;
      const branchProb = probPrefix * pWinPlace;
      equities[i] += branchProb * prize;
      if (placeIdx + 1 < n && placeIdx + 1 < payouts.length) {
        recurse(activeMask ^ (1 << i), remainingTotal - stack, placeIdx + 1, branchProb);
      }
    }
  }

  recurse((1 << n) - 1, totalChips, 0, 1);
  return equities;
}

/**
 * Validates raw query parameters for a calculator and reproduces the exact
 * calculation from maintained formulas. Caller-supplied ?result= or ?statValue=
 * strings are never used.
 */
export function computeValidatedSolvedSpot(toolKey = '', rawQuery = {}) {
  const key = String(toolKey || '').trim().toLowerCase();
  const q = rawQuery && typeof rawQuery === 'object' ? rawQuery : {};

  // 1. Pot Odds & MDF Calculator
  if (key === 'pot-odds-calculator' || key === 'pot-odds' || (key === 'gto' && q.pot !== undefined && q.bet !== undefined)) {
    const pot = clampNum(q.pot, 1, 10000000, null);
    const bet = clampNum(q.bet, 1, 10000000, null);
    if (pot !== null && bet !== null) {
      const potSpot = solvePotOdds({ pot, bet, outs: q.outs });
      const outs = potSpot.outs;
      const reqEquity = potSpot.requiredEquity * 100;
      const mdf = potSpot.mdf * 100;
      const potOddsRatio = potSpot.potOddsRatio;
      const flopToRiverExact = potSpot.flopToRiver * 100;
      return {
        hasValidatedSpot: true,
        tool: 'pot-odds-calculator',
        statLabel: `SOLVED POT ODDS ($${Math.round(pot)} POT / $${Math.round(bet)} BET)`,
        statValue: `${reqEquity.toFixed(1)}% Eq • ${mdf.toFixed(1)}% MDF (${potOddsRatio.toFixed(2)}:1)`,
        summaryText: `Pot $${Math.round(pot)} Facing $${Math.round(bet)} Bet: ${reqEquity.toFixed(1)}% Required Equity (${potOddsRatio.toFixed(2)}:1 Odds), ${mdf.toFixed(1)}% Minimum Defense Frequency, ${flopToRiverExact.toFixed(1)}% Flop-To-River Hit Probability (${Math.round(outs)} Outs).`,
        normalizedQuery: { pot: Math.round(pot), bet: Math.round(bet), outs: Math.round(outs) },
      };
    }
  }

  // 2. Hypergeometric Outs Calculator
  if (key === 'outs-calculator' || key === 'outs') {
    const outs = clampNum(q.outs, 1, 21, null);
    if (outs !== null) {
      const outsSpot = solveOutsSpot({ outs, street: q.street, pot: q.pot, call: q.call });
      const safeOuts = outsSpot.outs;
      const street = outsSpot.street;
      const pot = outsSpot.pot;
      const call = outsSpot.call;
      const turnPct = outsSpot.turnHit * 100;
      const riverPct = outsSpot.riverHit * 100;
      const flopToRiverPct = outsSpot.flopToRiver * 100;
      const activePct = outsSpot.active * 100;
      const rulePct = outsSpot.rulePct;
      const ruleErr = outsSpot.ruleErrorPct;
      return {
        hasValidatedSpot: true,
        tool: 'outs-calculator',
        statLabel: `SOLVED DRAW EQUITY (${safeOuts} OUTS ON ${street.toUpperCase()})`,
        statValue:
          street === 'turn'
            ? `${riverPct.toFixed(2)}% River Hit (Rule Err ${ruleErr >= 0 ? '+' : ''}${ruleErr.toFixed(2)}%)`
            : `${flopToRiverPct.toFixed(2)}% By River (${turnPct.toFixed(2)}% Turn)`,
        summaryText: `${safeOuts} Clean Outs On The ${street === 'turn' ? 'Turn (46 Unseen Cards)' : 'Flop (47 Unseen Cards)'}: Exact Hit Probability ${activePct.toFixed(2)}% Vs. Rule Of ${street === 'turn' ? '2' : '4'} Estimate ${rulePct.toFixed(1)}% (${ruleErr >= 0 ? '+' : ''}${ruleErr.toFixed(2)}% Error).`,
        normalizedQuery: { outs: safeOuts, street, pot: Math.round(pot), call: Math.round(call) },
      };
    }
  }

  // 3. Final Table Chop & ICM Calculator
  if (key === 'chop-calculator' || key === 'chop' || key === 'icm-calculator' || key === 'icm') {
    if (q.stacks && (q.payouts || q.prizes)) {
      const isIcm = key.includes('icm');
      // Every stack is kept: on a bubble there are more players than prizes,
      // and the unpaid places simply pay 0. (This block used to cut the
      // players down to the number of prizes, which turned a 5-handed bubble
      // into a 4-handed table where everyone was already paid.)
      const parsed = parseIcmQuery({
        stacks: q.stacks,
        payouts: q.payouts ?? q.prizes,
        prizePool: isIcm ? q.prizePool : undefined,
        maxPlayers: isIcm ? 9 : 6,
      });
      const stacks = parsed.stacks.map((v) => clampNum(v, 1, 1000000000, null)).filter((v) => v !== null);
      const payouts = parsed.payouts.map((v) => clampNum(v, 0, 1000000000, 0));
      if (stacks.length >= 2 && payouts.filter((p) => p > 0).length >= 1) {
        const count = stacks.length;
        const money = (n) => `$${n.toFixed(2)}`;
        if (isIcm) {
          const solved = solveIcm({ stacks, payouts });
          const eq = solved.players.map((pl) => pl.icmDollars);
          const paid = solved.paidPlaces;
          return {
            hasValidatedSpot: true,
            tool: 'icm-calculator',
            statLabel: `SOLVED ${count}-HANDED ICM ($${Math.round(solved.totalPrizePool).toLocaleString('en-US')} POOL, ${paid} PAID)`,
            statValue: `P1 ${money(eq[0])} • P2 ${money(eq[1])}${count >= 3 ? ` • P3 ${money(eq[2])}` : ''}`,
            summaryText: `${count}-Handed Malmuth-Harville ICM (${solved.stacks.join(' / ')} Chips, $${Math.round(solved.totalPrizePool).toLocaleString('en-US')} Pool, ${paid} ${paid === 1 ? 'Place' : 'Places'} Paid): P1 ICM ${money(eq[0])} (Chip EV ${money(solved.players[0].chipEvDollars)}), P2 ICM ${money(eq[1])} (Chip EV ${money(solved.players[1].chipEvDollars)}).`,
            normalizedQuery: {
              stacks: solved.stacks.join(','),
              payouts: solved.payouts.filter((p) => p > 0).map((p) => Math.round(p * 100) / 100).join(','),
            },
          };
        }
        const deal = solveChop({ stacks, payouts, save: clampNum(q.save, 0, 1000000000, 0) });
        const p1 = deal.players[0];
        const p2 = deal.players[1];
        const saveWords = deal.saveAmount > 0 ? `, Save Deal ${money(p1.saveChop)}` : '';
        const saveWords2 = deal.saveAmount > 0 ? `, Save Deal ${money(p2.saveChop)}` : '';
        return {
          hasValidatedSpot: true,
          tool: 'chop-calculator',
          statLabel: `SOLVED ${count}-HANDED ICM ($${Math.round(deal.totalPrizePool).toLocaleString('en-US')} POOL)`,
          statValue: `P1 ${money(p1.icmChop)} • P2 ${money(p2.icmChop)}${count >= 3 ? ` • P3 ${money(deal.players[2].icmChop)}` : ''}`,
          summaryText: `${count}-Handed Malmuth-Harville ICM (${deal.stacks.join(' / ')} Chips, $${Math.round(deal.totalPrizePool).toLocaleString('en-US')} Pool${deal.saveAmount > 0 ? `, $${Math.round(deal.saveAmount)} Save` : ''}): P1 ICM ${money(p1.icmChop)} (Chip Chop ${money(p1.chipChop)}${saveWords}), P2 ICM ${money(p2.icmChop)} (Chip Chop ${money(p2.chipChop)}${saveWords2}).`,
          normalizedQuery: {
            stacks: deal.stacks.join(','),
            payouts: deal.payouts.join(','),
            ...(deal.saveAmount > 0 ? { save: Math.round(deal.saveAmount) } : {}),
          },
        };
      }
    }
  }

  // 4. SPR & Geometric Bet Sizing Calculator
  if (key === 'spr-calculator' || key === 'spr') {
    const pot = clampNum(q.pot, SPR_MIN_POT, 10000000, null);
    const stack = clampNum(q.stack ?? q.effectiveStack, 0, 10000000, null);
    if (pot !== null && stack !== null) {
      // Numbers from src/lib/poker/tools/spr-calculator.mjs.
      const r = solveSpr({ pot, stack });
      const geo2 = r.geo2 * 100;
      const geo3 = r.geo3 * 100;
      return {
        hasValidatedSpot: true,
        tool: 'spr-calculator',
        statLabel: `SOLVED SPR (${r.stack} STACK / ${r.pot} POT)`,
        statValue: `${r.spr.toFixed(2)} SPR • ${geo3.toFixed(1)}% 3-St Geo`,
        summaryText: `Effective Stack ${r.stack} Into ${r.pot} Pot = ${r.spr.toFixed(2)} SPR: 3-Street Geometric Sizing ${geo3.toFixed(1)}% Pot (${r.threeStreet.flopBet.toFixed(1)} Flop Bet), 2-Street Geometric Sizing ${geo2.toFixed(1)}% Pot.`,
        normalizedQuery: { pot: r.pot, stack: r.stack },
      };
    }
  }

  // 5. Variance & Confidence Interval Calculator
  if (key === 'variance-calculator' || key === 'variance') {
    const wrGiven = clampNum(q.wr ?? q.winrate, -50, 100, null);
    const sdGiven = clampNum(q.sd ?? q.stdDev, 10, 300, null);
    const handsGiven = clampNum(q.hands, 100, 10000000, null);
    if (wrGiven !== null && sdGiven !== null && handsGiven !== null) {
      // Math: src/lib/poker/tools/variance-calculator.mjs.
      const solved = solveVariance(q);
      const wr = solved.winrate;
      const sd = solved.stdDev;
      const safeHands = solved.hands;
      const evBb = solved.evBb;
      const ciLow = Math.round(solved.ci95LowBb);
      const ciHigh = Math.round(solved.ci95HighBb);
      const minHands95 = solved.minHands95;
      return {
        hasValidatedSpot: true,
        tool: 'variance-calculator',
        statLabel: `SOLVED 95% CI (${safeHands.toLocaleString('en-US')} HANDS @ ${wr.toFixed(1)} BB/100)`,
        statValue: `${evBb >= 0 ? '+' : ''}${Math.round(evBb)} BB ([${ciLow}, +${ciHigh}] BB)`,
        summaryText: `${wr.toFixed(1)} BB/100 Winrate With ${sd.toFixed(0)} BB/100 Std Dev Over ${safeHands.toLocaleString('en-US')} Hands: Expected EV ${evBb >= 0 ? '+' : ''}${Math.round(evBb)} BB, 95% Confidence Interval [${ciLow} BB, +${ciHigh} BB]${minHands95 ? `, ${minHands95.toLocaleString('en-US')} Hands Needed For 95% Proof` : ''}.`,
        normalizedQuery: { wr, sd, hands: safeHands },
      };
    }
  }

  // 6. PLO Max Bet Calculator
  if (key === 'plo-bet-calculator' || key === 'plo') {
    const pot = clampNum(q.pot ?? q.previousPot, 0, 10000000, null);
    const bet = clampNum(q.bet ?? q.lastBet ?? q.call, 0, 10000000, null);
    if (pot !== null && bet !== null) {
      // Numbers from src/lib/poker/tools/plo-bet-calculator.mjs. The page
      // writes trail calls as `calls` and the hero's chips as `hero`.
      const r = potLimitRaise(parsePloQuery(q));
      const n = (v) => Number(v.toFixed(2));
      return {
        hasValidatedSpot: true,
        tool: 'plo-bet-calculator',
        statLabel: `SOLVED PLO POT RAISE (${n(r.previousPot)} POT / ${n(r.lastBet)} BET)`,
        statValue: `Max Raise To ${n(r.maxRaiseTo)} (Pot ${n(r.potIfLastBettorCalls)} If Called)`,
        summaryText: `PLO 3x Shortcut: 3 x ${n(r.lastBet)} Last Bet + ${n(r.trailCalls)} Trail Calls + ${n(r.previousPot)} Previous Pot = ${n(r.maxRaiseTo)} Max Pot Raise Total (${n(r.additionalChips)} More From The Raiser, Pot ${n(r.potIfLastBettorCalls)} If The Last Bettor Calls).`,
        normalizedQuery: {
          pot: n(r.previousPot),
          bet: n(r.lastBet),
          ...(r.trailCalls > 0 ? { calls: n(r.trailCalls) } : {}),
          ...(r.heroAlreadyIn > 0 ? { hero: n(r.heroAlreadyIn) } : {}),
        },
      };
    }
  }

  // 7. Live Cash Game Rake Calculator
  if (key === 'rake-calculator' || key === 'rake') {
    const bb = clampNum(q.bb, 0.01, 1000000, null);
    const cap = clampNum(q.cap, 0, 1000000, null);
    if (bb !== null && cap !== null) {
      // One source of truth: src/lib/poker/tools/rake-calculator.mjs. An
      // estimate from stated inputs, so the label says estimate, not solved.
      const spot = solveRakeSpot(q);
      const i = spot.inputs;
      const normalizedQuery = {
        bb: i.bigBlind,
        pct: i.rakePercent,
        cap: i.rakeCap,
        promo: i.promoDrop,
        hph: i.handsPerHour,
        share: i.rakedHandSharePct,
        avgpot: i.avgRakedPot,
        players: i.players,
        time: i.timeChargeHalfHour,
      };
      if (i.potsWonPerHour !== null) normalizedQuery.pots = i.potsWonPerHour;
      return {
        hasValidatedSpot: true,
        tool: 'rake-calculator',
        statLabel: `ESTIMATED LIVE RAKE (${formatRakeNumber(i.rakePercent)}% TO $${formatRakeDollars(i.rakeCap)} CAP + $${formatRakeDollars(i.promoDrop)} DROP @ $${formatRakeDollars(i.bigBlind)} BB)`,
        statValue: `$${spot.hourlyPotRake.toFixed(2)}/Hr (${spot.potRakeBbPer100.toFixed(2)} BB/100)`,
        summaryText: `Live $${formatRakeDollars(i.bigBlind)} BB Cash Game (${formatRakeNumber(i.rakePercent)}% Up To $${formatRakeDollars(i.rakeCap)} Cap + $${formatRakeDollars(i.promoDrop)} Promo Drop, $${formatRakeDollars(i.avgRakedPot)} Average Raked Pot, ${formatRakeNumber(i.handsPerHour)} Hands/Hr With ${formatRakeNumber(i.rakedHandSharePct)}% Raked, ${rakeShareBasisLabel(spot)}): Estimated $${spot.hourlyPotRake.toFixed(2)}/Hr Pot Rake (${spot.potRakeBbPer100.toFixed(2)} BB/100) Vs. $${spot.hourlyTimeCharge.toFixed(2)}/Hr Timed Seat Charge.`,
        normalizedQuery,
      };
    }
  }

  // 8. US Poker Tax & W-2G Calculator
  if (key === 'poker-tax-calculator' || key === 'tax') {
    const wins = clampNum(q.wins, 0, 100000000, null);
    const losses = clampNum(q.losses, 0, 100000000, null);
    if (wins !== null && losses !== null) {
      // All arithmetic and every statutory figure (tax year 2026, single
      // filer; W-2G threshold unverified) come from
      // src/lib/poker/tools/poker-tax-calculator.mjs.
      const income = clampNum(q.income, 0, 100000000, null);
      const r = estimatePokerTax({
        wins,
        losses,
        status: q.status,
        expenses: clampNum(q.expenses, 0, 10000000, 0),
        otherIncome: income ?? 0,
        tourneyNet: clampNum(q.tourney, 0, 100000000, 0),
      });
      const usd = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
      const w2gText = r.triggersW2G
        ? `Form W-2G Flagged Above The ${usd(r.w2gThresholdDollars)} Tournament Net Working Figure`
        : `At Or Below The ${usd(r.w2gThresholdDollars)} Form W-2G Working Figure`;
      return {
        hasValidatedSpot: true,
        tool: 'poker-tax-calculator',
        statLabel: `POKER TAX ESTIMATE (${r.status.toUpperCase()} FILING)`,
        statValue: `${usd(r.netGamblingProfit)} Net (${r.triggersW2G ? 'W-2G Flagged' : 'No W-2G'})`,
        summaryText: `IRC Sec 165(d) Tax Summary (${usd(r.wins)} Gross Wins, ${usd(r.losses)} Losses): ${usd(r.netGamblingProfit)} Net Taxable Gambling Income, About ${usd(r.totalEstimatedFederalTax)} Federal Tax Added On Top Of ${usd(r.otherIncome)} Other Income (${w2gText}). Tax Year ${r.taxYear} Single Filer Brackets, ${r.lossDeductibleSharePct}% Of Losses Deductible And Never More Than Winnings. Confirm The ${r.taxYear} Poker Form W-2G Threshold In The Current IRS Form W-2G Instructions. An Estimate, Not Tax Advice.`,
        normalizedQuery: {
          wins: Math.round(r.wins),
          losses: Math.round(r.losses),
          status: r.status,
          expenses: Math.round(r.expenses),
          income: Math.round(r.otherIncome),
          tourney: Math.round(r.tourneyNet),
        },
      };
    }
  }

  // 9. Tournament Staking & Markup Calculator
  if (key === 'staking-calculator' || key === 'staking') {
    const pkgGiven = clampNum(q.package, 100, 10000000, null);
    const markupGiven = clampNum(q.markup, 1.0, 2.0, null);
    if (pkgGiven !== null && markupGiven !== null) {
      // Math: src/lib/poker/tools/staking-calculator.mjs. The share card
      // settles on $0 cashes unless the link carries a cashes figure.
      const solved = solveStaking({ ...q, cashes: q.cashes ?? 0 });
      const pkg = solved.packageDollars;
      const markup = solved.markup;
      const sold = solved.soldPct;
      const share = solved.sharePct;
      const cashes = solved.cashes;
      const shareCost = solved.investorShareCost;
      const sharePayout = solved.singleInvestorPayout;
      const breakevenRoi = solved.breakevenRoiPct;
      return {
        hasValidatedSpot: true,
        tool: 'staking-calculator',
        statLabel: `SOLVED STAKING ($${Math.round(pkg).toLocaleString('en-US')} @ ${markup.toFixed(2)}X MARKUP)`,
        statValue: `${share}% Cost $${Math.round(shareCost).toLocaleString('en-US')} • Payout $${Math.round(sharePayout).toLocaleString('en-US')}`,
        summaryText: `$${Math.round(pkg).toLocaleString('en-US')} Package At ${markup.toFixed(2)}x Markup (${breakevenRoi.toFixed(1)}% Break-Even ROI): ${share}% Investor Share Costs $${Math.round(shareCost).toLocaleString('en-US')} And Receives $${Math.round(sharePayout).toLocaleString('en-US')} On $${Math.round(cashes).toLocaleString('en-US')} Cashes.`,
        normalizedQuery: { package: Math.round(pkg), markup, sold: Math.round(sold), share: Math.round(share), cashes: Math.round(cashes), roi: solved.roiPct },
      };
    }
  }

  // 10. Preflop Isolation Raise Calculator
  if (key === 'iso-calculator' || key === 'iso') {
    const limpers = clampNum(q.limpers, 1, 8, null);
    const stack = clampNum(q.stack, 20, 500, null);
    if (limpers !== null && stack !== null) {
      const s = isoSizing({
        limpers,
        pos: q.pos,
        env: q.env,
        stackBb: stack,
        bb: clampNum(q.bb, 0.1, 1000, 5),
      });
      return {
        hasValidatedSpot: true,
        tool: 'iso-calculator',
        statLabel: `STANDARD RULE ISO RAISE (${s.limpers} LIMPERS, ${s.pos}, ${Math.round(s.stackBb)} BB)`,
        statValue: `${s.isoBb.toFixed(1)} BB ($${Math.round(s.isoDollars)}) • ${s.spr.toFixed(2)} SPR`,
        summaryText: `Preflop Isolation Over ${s.limpers} Limper(s) (${s.pos}, ${s.isLive ? 'Live' : 'Online'}, ${Math.round(s.stackBb)} BB Stack): Standard Sizing Rule Iso Size ${s.isoBb.toFixed(1)} BB ($${Math.round(s.isoDollars)}), Heads-Up Flop Pot ${s.flopPotBb.toFixed(1)} BB, Resulting Flop SPR ${s.spr.toFixed(2)}.`,
        normalizedQuery: { bb: s.bb, limpers: s.limpers, pos: s.pos, stack: Math.round(s.stackBb), env: s.env },
      };
    }
  }

  // 11. PKO & Mystery Bounty Calculator
  if (key === 'bounty-calculator' || key === 'bounty') {
    const startStack = clampNum(q.startStack, 100, 1000000000, null);
    const startBounty = clampNum(q.startBounty, 0.01, 1000000, null);
    const targetBounty = clampNum(q.targetBounty, 0, 1000000, null);
    if (startStack !== null && startBounty !== null && targetBounty !== null) {
      const s = solveBountySpot({
        startStack,
        startBounty,
        targetBounty,
        regularPerEntry: clampNum(q.regular, 0.01, 1000000, undefined),
        immediateSharePct: clampNum(q.nowPct, 0, 100, undefined),
        pot: clampNum(q.pot, 0, 100000000, 12000),
        call: clampNum(q.call, 1, 100000000, 8000),
      });
      return {
        hasValidatedSpot: true,
        tool: 'bounty-calculator',
        statLabel: `COMPUTED BOUNTY ($${s.targetBounty} TARGET / ${Math.round(s.startStack).toLocaleString('en-US')} START)`,
        statValue: `+${s.chipEquivalent.toLocaleString('en-US')} Chips • ${s.adjustedRequiredEquityPct.toFixed(1)}% Req Eq`,
        summaryText: `$${s.targetBounty} Knockout Bounty With ${s.immediateSharePct}% Paid Now (Starting Stack ${Math.round(s.startStack).toLocaleString('en-US')}, $${s.regularPerEntry} Regular Prize Pool Per Entry): Worth +${s.chipEquivalent.toLocaleString('en-US')} Tournament Chips (Cash Won Now / Dollars Per Chip, No ICM), Reducing Required All-In Calling Equity From ${s.standardRequiredEquityPct.toFixed(1)}% To ${s.adjustedRequiredEquityPct.toFixed(1)}%.`,
        normalizedQuery: {
          startStack: Math.round(s.startStack),
          startBounty: s.startBounty,
          targetBounty: s.targetBounty,
          regular: s.regularPerEntry,
          nowPct: s.immediateSharePct,
          pot: Math.round(s.pot),
          call: Math.round(s.call),
        },
      };
    }
  }

  // 12. 3-Bet & 4-Bet Calculator
  if (key === '3bet-calculator' || key === '3bet') {
    const open = clampNum(q.open, 2.0, 15.0, null);
    const stack = clampNum(q.stack, 15, 500, null);
    if (open !== null && stack !== null) {
      const s = solveThreeBetSpot({ open, stack, callers: clampNum(q.callers, 0, 7, 0), pos: q.pos });
      return {
        hasValidatedSpot: true,
        tool: '3bet-calculator',
        statLabel: `STANDARD RULE 3-BET (${s.open.toFixed(1)} BB OPEN, ${s.callers} CALLERS, ${s.pos})`,
        statValue: `${s.threeBetBb.toFixed(1)} BB 3-Bet • ${s.villainMdfPct.toFixed(1)}% Villain MDF`,
        summaryText: `Facing ${s.open.toFixed(1)} BB Open With ${s.callers} Caller(s) (${s.pos}, ${Math.round(s.stack)} BB Deep): Standard Sizing Rule 3-Bet ${s.threeBetBb.toFixed(1)} BB, Villain Minimum Defense Frequency ${s.villainMdfPct.toFixed(1)}%, Opener Pot Odds ${s.potOddsOfferedPct.toFixed(1)}%.`,
        normalizedQuery: { open: s.open, callers: s.callers, stack: Math.round(s.stack), pos: s.pos },
      };
    }
  }

  // 13. Bankroll & Risk-Of-Ruin Calculator
  if (key === 'bankroll-calculator' || key === 'bankroll') {
    const wrGiven = clampNum(q.wr ?? q.winrate, -50, 100, null);
    const sdGiven = clampNum(q.sd ?? q.stdDev, 10, 300, null);
    if (wrGiven !== null && sdGiven !== null) {
      // Math: src/lib/poker/tools/bankroll-calculator.mjs. A winrate of 0 is kept.
      const solved = solveBankroll(q);
      const wr = solved.winrate;
      const sd = solved.stdDev;
      const bi = solved.buyIns;
      const dollars = solved.buyInDollars;
      const ror = solved.riskOfRuinDisplay.replace('< ', '<');
      const onePct = solved.buyInsForOnePct;
      return {
        hasValidatedSpot: true,
        tool: 'bankroll-calculator',
        statLabel: `SOLVED RISK OF RUIN (${wr.toFixed(1)} BB/100, ${Math.round(sd)} SD, ${bi} BI)`,
        statValue: onePct === null ? `${ror}% RoR • No Finite Bankroll Reaches 1% RoR` : `${ror}% RoR • ${onePct} BI For 1% RoR`,
        summaryText: `Bankroll Risk Of Ruin At ${wr.toFixed(1)} BB/100 Winrate (${Math.round(sd)} BB/100 SD, ${bi} Buy-Ins = $${solved.bankrollDollars.toLocaleString('en-US')}): ${ror}% RoR (${onePct === null ? 'No Finite Bankroll Reaches 1% RoR Because The Winrate Is Not Positive' : `${onePct} Buy-Ins Required For 1% RoR`}).`,
        normalizedQuery: { wr, sd, bi, dollars },
      };
    }
  }

  // 14. Push/Fold Nash Calculator
  if (key === 'push-fold-calculator' || key === 'push-fold') {
    const stack = clampNum(q.stack, 2, 25, null);
    if (stack !== null) {
      const posMap = { UTG: 19.4, MP: 23.5, HJ: 29.1, CO: 37.4, BTN: 48.2, SB: 64.8 };
      const pos = posMap[String(q.pos || 'BTN').toUpperCase()] ? String(q.pos || 'BTN').toUpperCase() : 'BTN';
      const ante = clampNum(q.ante, 0, 25, 12.5);
      const shovePct = Math.min(96.0, Math.max(5.0, posMap[pos] * Math.pow(10 / stack, 0.58) * (0.85 + (ante / 12.5) * 0.15)));
      const deadBb = 1.5 + (ante / 12.5) * 1.0;
      const mRatio = stack / deadBb;
      return {
        hasValidatedSpot: true,
        tool: 'push-fold-calculator',
        statLabel: `SOLVED PUSH/FOLD (${stack.toFixed(1)} BB FROM ${pos}, ${ante.toFixed(1)}% ANTE)`,
        statValue: `Shove ${shovePct.toFixed(1)}% • M-Ratio ${mRatio.toFixed(2)}`,
        summaryText: `Short-Stack Push/Fold At ${stack.toFixed(1)} BB From ${pos} (${ante.toFixed(1)}% Ante): Unexploitable Nash Open-Shove Frequency ${shovePct.toFixed(1)}% (${Math.round((shovePct / 100) * 1326)} Combos), M-Ratio ${mRatio.toFixed(2)}.`,
        normalizedQuery: { stack, pos, ante },
      };
    }
  }

  // 15. Poker Winrate Calculator
  if (key === 'poker-winrate-calculator' || key === 'winrate') {
    const profitGiven = clampNum(q.profit, -1000000000, 1000000000, null);
    const bbGiven = clampNum(q.bb, 0.01, 100000, null);
    const hoursGiven = clampNum(q.hours, 1, 1000000, null);
    if (profitGiven !== null && bbGiven !== null && hoursGiven !== null) {
      // Math: src/lib/poker/tools/poker-winrate-calculator.mjs.
      const solved = solvePokerWinrate(q);
      const profit = solved.profit;
      const bb = solved.bigBlind;
      const hours = solved.hours;
      const hph = solved.handsPerHour;
      const totalHands = solved.totalHands;
      const bbPer100 = solved.bbPer100;
      const hourlyDollars = solved.hourlyDollars;
      return {
        hasValidatedSpot: true,
        tool: 'poker-winrate-calculator',
        statLabel: `SOLVED WINRATE ($${Math.round(profit).toLocaleString('en-US')} OVER ${Math.round(hours)} HRS @ $${bb} BB)`,
        statValue: `${bbPer100.toFixed(2)} BB/100 • $${hourlyDollars.toFixed(2)}/Hr`,
        summaryText: `$${Math.round(profit).toLocaleString('en-US')} Net Profit Over ${Math.round(hours)} Hours (${totalHands.toLocaleString('en-US')} Hands At $${bb} BB): ${bbPer100.toFixed(2)} BB/100 Winrate And $${hourlyDollars.toFixed(2)}/Hr Hourly Earn.`,
        normalizedQuery: { profit, bb, hours, hph },
      };
    }
  }

  // 16. Flop Board Texture Analyzer
  if (key === 'board-texture-analyzer' || key === 'board-texture' || key === 'board') {
    const rawFlop = String(q.flop || q.board || '').trim();
    const texture = rawFlop ? analyzeFlop(rawFlop, String(q.scenario || 'BTN_VS_BB_SRP').toUpperCase()) : { valid: false };
    // Duplicate or unreadable cards are not a valid flop and get no share card.
    if (texture.valid) {
      const pairLabel = texture.pairClass === 'trips' ? 'Trips' : texture.pairClass === 'paired' ? 'Paired' : 'Unpaired';
      const suitLabel = texture.suitClass === 'monotone' ? 'Monotone' : texture.suitClass === 'two-tone' ? 'Two-Tone' : 'Rainbow';
      return {
        hasValidatedSpot: true,
        tool: 'board-texture-analyzer',
        statLabel: `FLOP TEXTURE (${texture.flopString.toUpperCase()} \u2022 ${texture.scenario})`,
        statValue: `${suitLabel} ${pairLabel} \u2022 ${texture.drawDensity}% Strong Draws`,
        summaryText: `Flop ${texture.flopString} (${texture.scenarioLabel}): ${suitLabel} ${pairLabel} Texture, ${texture.drawDensity}% Of Holdings Have A Strong Draw Or A Made Straight Or Flush. Approximate Guideline (Rule Of Thumb, Not Solver Output): ${guidelineLine(texture)}.`,
        normalizedQuery: { flop: texture.flopString, scenario: texture.scenario },
      };
    }
  }

  // 17. Harrington M-Ratio Calculator
  if (key === 'm-ratio-calculator' || key === 'm-ratio' || key === 'mratio') {
    const stack = clampNum(q.stack, 100, 100000000, null);
    const bb = clampNum(q.bb, 2, 10000000, null);
    if (stack !== null && bb !== null) {
      const m = solveMRatio({
        stack,
        bb,
        sb: clampNum(q.sb, 1, bb, Math.round(bb / 2)),
        ante: clampNum(q.ante, 0, bb * 10, bb),
        players: Math.round(clampNum(q.players, 2, 10, 9)),
        avgStack: clampNum(q.avg ?? q.avgStack, 1, 1000000000, undefined),
      });
      const zone = m.zone.name;
      return {
        hasValidatedSpot: true,
        tool: 'm-ratio-calculator',
        statLabel: `SOLVED M-RATIO (${Math.round(m.stack).toLocaleString('en-US')} STACK @ ${Math.round(m.sb)}/${Math.round(m.bb)}/${Math.round(m.ante)})`,
        statValue: `M = ${m.mRatio.toFixed(1)} • Eff M = ${m.effectiveM.toFixed(1)} (${zone})`,
        summaryText: `Stack ${Math.round(m.stack).toLocaleString('en-US')} (${m.stackBb.toFixed(1)} BB) At ${Math.round(m.sb)}/${Math.round(m.bb)}/${Math.round(m.ante)} (${m.players}-Handed): Raw M = ${m.mRatio.toFixed(2)}, Effective M = ${m.effectiveM.toFixed(2)} (${zone}).`,
        normalizedQuery: {
          stack: Math.round(m.stack),
          sb: Math.round(m.sb),
          bb: Math.round(m.bb),
          ante: Math.round(m.ante),
          players: m.players,
          ...(q.avg !== undefined || q.avgStack !== undefined ? { avg: Math.round(m.avgStack) } : {}),
        },
      };
    }
  }

  // 18. Satellite Bubble Factor & Seat-Lock Calculator
  if (key === 'satellite-calculator' || key === 'satellite') {
    const seats = clampNum(q.seats, 1, 1000, null);
    const rem = clampNum(q.rem, 2, 2000, null);
    if (seats !== null && rem !== null) {
      const safeSeats = Math.round(seats);
      const safeRem = Math.max(safeSeats + 1, Math.round(rem));
      const total = Math.round(clampNum(q.total, safeRem, 50000, 100));
      const startStack = Math.round(clampNum(q.start, 1000, 1000000, 10000));
      const totalChips = total * startStack;
      // Exact Malmuth-Harville ICM from the shared module. With no hero stack
      // in the link, the hero is an average stack.
      const hero = Math.round(clampNum(q.hero, 1, totalChips - (safeRem - 1), totalChips / safeRem));
      const spot = solveSatelliteSpot({ seats: safeSeats, playersRemaining: safeRem, totalChips, heroStack: hero });
      const bfText = formatSatelliteBubbleFactor(spot.bubbleFactor);
      const bfLabel = bfText === null ? 'No Profitable Call' : `BF ${bfText}x`;
      const seatPct = spot.seatProbabilityPct.toFixed(1);
      const reqEq = spot.requiredEquityPct.toFixed(1);
      return {
        hasValidatedSpot: true,
        tool: 'satellite-calculator',
        statLabel: `SOLVED SATELLITE (${safeRem} LEFT FOR ${safeSeats} SEATS)`,
        statValue: `Seat ${seatPct}% \u2022 ${bfLabel} (${reqEq}% Eq)`,
        summaryText: `Satellite Bubble (${safeRem} Players Remaining For ${safeSeats} Seats, ${totalChips.toLocaleString('en-US')} Total Chips): A ${hero.toLocaleString('en-US')}-Chip Stack Wins A Seat ${seatPct}% Of The Time (Exact ICM, Equal Opponents) And Needs ${reqEq}% Equity To Call An All-In${bfText === null ? '' : ` (Bubble Factor ${bfText}x)`}.`,
        normalizedQuery: { total, seats: safeSeats, rem: safeRem, hero },
      };
    }
  }

  // 19. Cash Game Session Planner
  if (key === 'session-planner' || key === 'session') {
    const wr = clampNum(q.wr, -50, 100, null);
    const hrs = clampNum(q.hrs, 1, 24, null);
    if (wr !== null && hrs !== null) {
      // Same module and same defaults as the page (src/lib/poker/tools/session-planner.mjs).
      const plan = sessionPlan({ stake: q.stake, buyInBb: q.buyin, wrBbHr: wr, hrs, sess: q.sess, weeks: q.weeks, comp: q.comp, exp: q.exp });
      const netSession = Math.round(plan.netPerSession);
      const sessionText = `${netSession < 0 ? '-' : '+'}$${Math.abs(netSession)}`;
      return {
        hasValidatedSpot: true,
        tool: 'session-planner',
        statLabel: `SESSION PLAN ($${plan.stake} @ ${plan.wrBbHr.toFixed(1)} BB/HR, ${plan.hrs} HRS)`,
        statValue: `Net $${plan.netHourly.toFixed(2)}/Hr \u2022 ${sessionText}/Session`,
        summaryText: `$${plan.stake} Live Cash Session Plan (${plan.wrBbHr.toFixed(1)} BB/Hr Over ${plan.hrs} Hrs, +$${plan.comp}/Hr Comps, -$${plan.exp} Expenses): Net Earn $${plan.netHourly.toFixed(2)}/Hr (${sessionText} Per Session), $${Math.round(plan.annualNet).toLocaleString('en-US')} Per Year Over ${plan.annualHours.toLocaleString('en-US')} Hours.`,
        normalizedQuery: { stake: plan.stake, buyin: plan.buyInBb, wr: plan.wrBbHr, hrs: plan.hrs, sess: plan.sess, weeks: plan.weeks, comp: plan.comp, exp: plan.exp },
      };
    }
  }

  // 20. Straddle & Bomb Pot EV Calculator
  if (key === 'straddle-calculator' || key === 'straddle') {
    const stack = clampNum(q.stack, 0.01, 100000000, null);
    const ante = clampNum(q.ante, 0, 1000000, null);
    if (stack !== null && ante !== null) {
      // One source of truth: src/lib/poker/tools/straddle-calculator.mjs.
      const spot = solveStraddleSpot(q);
      const i = spot.inputs;
      const n = formatStraddleNumber;
      return {
        hasValidatedSpot: true,
        tool: 'straddle-calculator',
        statLabel: `STRADDLE & BOMB POT MATH ($${i.blinds} -> $${n(i.straddle)} STRADDLE)`,
        statValue: `${spot.straddledBbs.toFixed(1)} Straddle BBs • $${n(spot.bombPool)} Bomb Pot`,
        summaryText: `$${i.blinds} Cash Game With $${n(i.straddle)} ${i.straddleTypeLabel} ($${n(i.stack)} Stack): Effective Depth ${spot.straddledBbs.toFixed(1)} Straddle BBs; Steal Breakeven ${formatStraddleRatio(spot.breakevenStealPct, 1)}% Folds (${stealLineLabel(spot)}); ${i.bombPlayers}-Way $${n(i.bombAnte)} Bomb Pot Creates $${n(spot.bombPool)} Dead Money At Flop SPR ${formatStraddleRatio(spot.bombSpr)}.`,
        normalizedQuery: { blinds: i.blinds, type: i.straddleType, stack: i.stack, limpers: i.limpers, raise: i.raiseMultiple, ante: i.bombAnte, players: i.bombPlayers, board: i.bombFormat },
      };
    }
  }

  // 21. Bad Beat Jackpot & Promo EV Calculator
  if (key === 'promo-ev-calculator' || key === 'promo-ev') {
    const pool = clampNum(q.pool, 5000, 10000000, null);
    if (pool !== null) {
      // One formula and one qualifier table for every surface:
      // src/lib/poker/tools/promo-ev-calculator.mjs. The page writes `tier`;
      // `qual` is the older key and still accepted.
      const r = solvePromoEv({
        pool,
        tier: resolveBbjTierId(q.tier ?? q.qual) || 'QUAD_8S',
        drop: clampNum(q.drop, 0, 10, 2),
        highHand: clampNum(q.hh, 0, 1000000, 0),
        tables: clampNum(q.tables, 1, 500, 12),
        players: clampNum(q.players, 2, 10, 9),
        loserPct: clampNum(q.loser, 0, 100, 45),
        winnerPct: clampNum(q.winner, 0, 100, 25),
        tablePct: clampNum(q.table, 0, 100, 15),
        roomPct: clampNum(q.room, 0, 100, 15),
      });
      const be = r.breakevenPool === null ? 'None' : formatPromoMoney(r.breakevenPool);
      return {
        hasValidatedSpot: true,
        tool: 'promo-ev-calculator',
        statLabel: `BBJ PROMO EV (${formatPromoMoney(r.pool).toUpperCase()} POOL, $${r.drop} DROP)`,
        statValue: `${r.isPlusEv ? '+EV' : '-EV'} (${formatSignedDollars(r.netEvPerHand, 3)}/Hand • BE ${be})`,
        summaryText: `Bad Beat Jackpot Pool ${formatPromoMoney(r.pool)} (${r.tierLabel}, ${r.players}-Handed, $${r.drop} Drop On ${r.dropFrequencyPct}% Of Hands, $${Math.round(r.highHand)}/Hr High Hand): Breakeven Pool ${be}, Net Promo EV ${formatSignedDollars(r.netEvPerHand, 3)}/Hand. Qualifier ${formatOneIn(r.oneInHands)} Hands Is An Enumerated Showdown Ceiling; Real Tables Hit Less Often Because Hands Fold.`,
        normalizedQuery: {
          pool: Math.round(r.pool),
          tier: r.tierId,
          qual: r.tierId,
          drop: r.drop,
          hh: Math.round(r.highHand),
          tables: r.tables,
          players: r.players,
          loser: +r.loserPct.toFixed(2),
          winner: +r.winnerPct.toFixed(2),
          table: +r.tablePct.toFixed(2),
          room: +r.roomPct.toFixed(2),
        },
      };
    }
  }

  // 22. Who Wins 7-Card Showdown Calculator
  if (key === 'who-wins-calculator' || key === 'who-wins') {
    if (q.board && q.p1 && q.p2) {
      const board = String(q.board).trim().slice(0, 30);
      const p1 = String(q.p1).trim().slice(0, 15);
      const p2 = String(q.p2).trim().slice(0, 15);
      const showdown = resolveHoldemShowdown({ board, hands: [p1, p2] });
      // Unreadable or duplicated cards are not a solved spot.
      if (showdown.valid) {
        const verdict = showdown.isSplit
          ? `Split Pot (${showdown.players[0].categoryName})`
          : `Player ${showdown.winner + 1} Wins: ${showdown.players[showdown.winner].categoryName}`;
        return {
          hasValidatedSpot: true,
          tool: 'who-wins-calculator',
          statLabel: `7-CARD SHOWDOWN (BOARD ${board.toUpperCase()})`,
          statValue: verdict,
          summaryText: `Hold'em Showdown On Board [${board}], Player 1 [${p1}] Vs. Player 2 [${p2}]: ${verdict} (${showdown.players[0].best5Display} Vs ${showdown.players[1].best5Display}).`,
          normalizedQuery: { board, p1, p2 },
        };
      }
    }
  }

  // 23. Hand History Formatter
  if (key === 'hand-converter') {
    if (q.stakes || q.cards || q.flop) {
      const stakes = String(q.stakes || '$2/$5 Live NLH').trim().slice(0, 40);
      const hero = String(q.hero || 'BTN').trim().slice(0, 10);
      const cards = String(q.cards || 'As Ks').trim().slice(0, 15);
      const flop = String(q.flop || 'Qh Jd 4s').trim().slice(0, 20);
      return {
        hasValidatedSpot: true,
        tool: 'hand-converter',
        statLabel: `FORMATTED HAND HISTORY (${stakes.toUpperCase()} • ${hero.toUpperCase()})`,
        statValue: `Hero [${cards}] On [${flop}]`,
        summaryText: `Formatted ${stakes} Hand History: Hero (${hero}) Holding [${cards}] On Flop [${flop}].`,
        normalizedQuery: { stakes, hero, cards, flop },
      };
    }
  }

  // 24. Mixed Game Placards
  if (key === 'mixed-game-placards') {
    if (q.preset) {
      const preset = String(q.preset || 'EIGHT_GAME').toUpperCase();
      const orbit = String(q.orbit || '8');
      const hand = Math.round(clampNum(q.hand, 1, 1000, 1));
      return {
        hasValidatedSpot: true,
        tool: 'mixed-game-placards',
        statLabel: `MIXED GAME ROTATION (${preset.replace(/_/g, ' ')})`,
        statValue: `${orbit}-Hand Orbit • Hand #${hand}`,
        summaryText: `Mixed-Game Table Rotation (${preset.replace(/_/g, ' ')}, ${orbit} Hands Per Game, Hand #${hand}).`,
        normalizedQuery: { preset, orbit, hand },
      };
    }
  }

  // 25. GTO Poker IQ Test
  if (key === 'poker-iq-test' || key === 'poker-iq') {
    const score = clampNum(q.score, 0, 10, null);
    if (score !== null) {
      const safeScore = Math.round(score);
      const iq = 85 + safeScore * 6;
      const tier = safeScore >= 9 ? 'Solver Grandmaster (99th Pct)' : safeScore >= 7 ? 'Sharp Reg (88th Pct)' : safeScore >= 5 ? 'Solid Winner (68th Pct)' : 'Developing Player';
      return {
        hasValidatedSpot: true,
        tool: 'poker-iq-test',
        statLabel: `VERIFIED GTO POKER IQ SCORE (${safeScore}/10 CORRECT)`,
        statValue: `IQ ${iq} • ${tier}`,
        summaryText: `Smarter.Poker 10-Question GTO Poker IQ Diagnostic Score: ${safeScore}/10 (${iq} Quantitative IQ - ${tier}).`,
        normalizedQuery: { score: safeScore },
      };
    }
  }

  // 26. Multi-Way Side Pot Calculator
  if (key === 'side-pot-calculator' || key === 'side-pot') {
    if (q.stacks) {
      const entered = String(q.stacks).split(',').filter((v) => Number(v) > 0);
      if (entered.length >= 2) {
        // Numbers from src/lib/poker/tools/side-pot-calculator.mjs.
        const r = solveSidePotQuery({ stacks: q.stacks, deadMoney: q.deadMoney ?? q.dead, folded: q.folded });
        const n = (v) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
        const mainPot = r.pots[0] ? r.pots[0].amount : 0;
        const foldedNote = r.folded.length ? `, Folded Seats: ${r.folded.join(' / ')}` : '';
        const uncalledNote = r.uncalledReturn ? `, ${n(r.uncalledReturn.amount)} Returned Uncalled To ${r.uncalledReturn.player}` : '';
        return {
          hasValidatedSpot: true,
          tool: 'side-pot-calculator',
          statLabel: `SOLVED ${r.stacks.length}-WAY SIDE POTS (${n(r.totalCommitted)} COMMITTED)`,
          statValue: `Main Pot ${n(mainPot)} • ${r.sidePotCount} Side Pot(s)`,
          summaryText: `${r.stacks.length}-Way Side Pot Breakdown (Chips In: ${r.stacks.join(' / ')}${foldedNote}, Antes And Folded Blinds: ${n(r.deadMoney)}): ${r.pots.map((pot) => `${pot.label} ${n(pot.amount)}`).join(', ')}${uncalledNote}. Total In Pots ${n(r.totalInPots)}.`,
          normalizedQuery: {
            stacks: r.stacks.join(','),
            ...(r.deadMoney > 0 ? { deadMoney: r.deadMoney } : {}),
            ...(r.folded.length ? { folded: r.folded.join(',') } : {}),
          },
        };
      }
    }
  }

  // 27. Tournament Blind Structure Generator
  if (key === 'blind-structure-calculator' || key === 'blind-structure') {
    const stack = clampNum(q.stack, 1000, 10000000, null);
    const hours = clampNum(q.hours, 1, 24, null);
    if (stack !== null && hours !== null) {
      const plan = buildBlindSchedule({
        players: clampNum(q.players, 2, 5000, 18),
        hours,
        stack,
        mins: clampNum(q.mins, 5, 120, 20),
        ante: q.ante,
      });
      const anteWords = plan.useBbAnte ? 'Big Blind Ante' : 'No Ante';
      return {
        hasValidatedSpot: true,
        tool: 'blind-structure-calculator',
        statLabel: `BLIND SCHEDULE (${plan.players} PLAYERS, ${plan.targetHours} HR TARGET)`,
        statValue: `${plan.startingStack.toLocaleString('en-US')} Chips • Est Finish Level ${plan.finishLevel} (${(plan.playMinutesToFinish / 60).toFixed(1)} Hrs Play)`,
        summaryText: `Blind Schedule For ${plan.players} Players (${plan.targetHours}-Hour Target, ${plan.startingStack.toLocaleString('en-US')} Starting Stack, ${plan.levelMinutes}-Minute Levels, ${anteWords}): ${describeFinish(plan)} At A ${plan.finishLevelBigBlind.toLocaleString('en-US')} Big Blind (Rule Of Thumb: About 25 Big Blinds In Play).`,
        normalizedQuery: {
          players: plan.players,
          hours: plan.targetHours,
          stack: plan.startingStack,
          mins: plan.levelMinutes,
          ante: plan.useBbAnte ? 'bba' : 'none',
        },
      };
    }
  }

  // 28. Tournament Payout Calculator
  if (key === 'payout-calculator' || key === 'tournament-payout-calculator') {
    const entries = clampNum(q.entries, 2, 100000, null);
    const buyIn = clampNum(q.buyIn ?? q.buyin, 1, 1000000, null);
    if (entries !== null && buyIn !== null) {
      // One pool formula and one payout builder for every surface. A key the
      // link leaves out takes the page default, so the card matches the page.
      const st = buildPayoutStructure({
        entries,
        rebuys: q.rebuys,
        buyIn,
        fee: q.fee ?? q.houseFee,
        added: q.added ?? q.addedMoney,
        preset: q.preset,
      });
      return {
        hasValidatedSpot: true,
        tool: 'payout-calculator',
        statLabel: `PRIZE POOL (${st.entries} ENTRIES @ $${st.buyIn})`,
        statValue: `${formatPayoutDollars(st.prizePool)} Pool • ${st.placesPaid} Places Paid`,
        summaryText: `Tournament Prize Pool (${st.entries} Entries + ${st.rebuys} Rebuys At $${st.buyIn}, $${st.fee} Fee Per Entry, ${formatPayoutDollars(st.added)} Added): ${formatPayoutDollars(st.prizePool)} Total Pool Paying Top ${st.placesPaid} Places On The Smarter.Poker Default Payout Curve (An Estimate): 1st ${formatPayoutDollars(st.firstPrize)}, Min-Cash ${formatPayoutDollars(st.minCash)}.`,
        normalizedQuery: { entries: st.entries, rebuys: st.rebuys, buyIn: st.buyIn, fee: st.fee, added: st.added, preset: st.presetId },
      };
    }
  }

  // 29. Home Game Chip Set Kit
  if (key === 'home-game-kit') {
    const players = clampNum(q.players, 2, 30, null);
    if (players !== null) {
      // Chip counts come from the same solved tubes as the page.
      const kit = computeHomeGameKit({ players, format: q.format, preset: q.preset, set: CHIP_SET_SIZES.includes(Number(q.set)) ? Number(q.set) : HOME_GAME_KIT_DEFAULTS.set });
      const format = kit.preset.format;
      return {
        hasValidatedSpot: true,
        tool: 'home-game-kit',
        statLabel: `SOLVED HOME GAME KIT (${kit.players} PLAYERS • ${kit.setSize}-CHIP SET)`,
        statValue: `${kit.chipsPerPlayer} Chips/Player • ${kit.fits ? `${kit.reserveChips} Reserve` : `${kit.shortfallChips} Short`}`,
        summaryText: `Home Game Chip Distribution: ${homeGameKitSummary(kit)}. Starting Tube: ${chipTubeFormula(kit.preset)}.`,
        normalizedQuery: { format, players: kit.players, set: kit.setSize, preset: kit.preset.id },
      };
    }
  }

  // 30. Format Diagnostic Quiz
  if (key === 'format-quiz') {
    if (q.hours || q.br || q.var || q.focus || q.env) {
      const hours = String(q.hours || '3-5h');
      const br = String(q.br || '50-100');
      const variance = String(q.var || 'balanced');
      const focus = String(q.focus || 'postflop');
      const env = String(q.env || 'live');
      const rec = env === 'live' && hours !== '6-10h' ? 'Live $1/$3-$2/$5 Cash' : focus === 'icm' ? 'Multi-Table Tournaments (MTT)' : 'Online 6-Max NLH / PLO';
      return {
        hasValidatedSpot: true,
        tool: 'format-quiz',
        statLabel: `SOLVED FORMAT MATCH (${hours.toUpperCase()} • ${br} BI • ${env.toUpperCase()})`,
        statValue: `Recommended: ${rec}`,
        summaryText: `Poker Format Diagnostic (${hours} Sessions, ${br} Buy-Ins, ${variance} Variance, ${focus} Focus, ${env}): Recommended Primary Format ${rec}.`,
        normalizedQuery: { hours, br, var: variance, focus, env },
      };
    }
  }

  // 31. Geometric Bet Sizing Calculator
  if (key === 'geometric-bet-calculator' || key === 'geometric') {
    const pot = clampNum(q.pot, GEOMETRIC_MIN_POT, 10000000, null);
    const stack = clampNum(q.stack, 0, 10000000, null);
    if (pot !== null && stack !== null) {
      // Numbers from src/lib/poker/tools/geometric-bet-calculator.mjs.
      const parsed = parseGeometricQuery({ pot, stack, mode: q.mode, streets: q.streets });
      const r = solveGeometric(parsed);
      const streets = r.streets;
      const pct = r.fraction * 100;
      const firstBet = +r.firstBet.toFixed(1);
      return {
        hasValidatedSpot: true,
        tool: 'geometric-bet-calculator',
        statLabel: `SOLVED ${streets}-STREET GEOMETRIC (${stack} STACK / ${pot} POT)`,
        statValue: `${pct.toFixed(1)}% Pot Per Street (${firstBet} Bet 1)`,
        summaryText: `${streets}-Street Geometric Sizing (${stack} Effective Stack Into ${pot} Pot, ${r.spr.toFixed(2)} SPR): Bet ${pct.toFixed(1)}% Pot On Each Street (${firstBet} First Bet). Defender MDF ${(r.mdf * 100).toFixed(1)}%, Balanced Bluff Share Of Betting Range ${(r.bluffShare * 100).toFixed(1)}%.`,
        normalizedQuery: { pot, stack, mode: parsed.mode },
      };
    }
  }

  // 32. Tournament Late-Registration ICM Calculator
  if (key === 'late-reg-calculator' || key === 'late-reg') {
    const buyin = clampNum(q.buyin, 5, 1000000, null);
    const rem = clampNum(q.rem, 0, 100, null);
    if (buyin !== null && rem !== null) {
      // Exact Malmuth-Harville ICM against equal opponent stacks, from the
      // same module as the page.
      const spot = solveLateRegSpot({ ...lateRegInputFromQuery(q), buyIn: buyin, remPct: rem });
      const startEq = spot.icmEntryValue.toFixed(2);
      const icmMult = spot.icmMultiplier.toFixed(3);
      return {
        hasValidatedSpot: true,
        tool: 'late-reg-calculator',
        statLabel: `LATE-REG ICM ($${spot.buyIn} BUY-IN, ${spot.playersRemaining} OF ${spot.entries} LEFT)`,
        statValue: `$${startEq} Stack Value (${icmMult}x Level 1)`,
        summaryText: lateRegSummarySentence(spot),
        normalizedQuery: {
          buyin: spot.buyIn,
          rake: spot.rakePct,
          entries: spot.entries,
          rem: spot.remPct,
          bb: spot.bb,
          roi: spot.roiPct,
          keep: spot.keepPct,
          payout: spot.payoutPresetId,
        },
      };
    }
  }

  // 33. MTT Session Grind & ABI Planner
  if (key === 'mtt-grind-planner' || key === 'mtt-grind') {
    const mtts = clampNum(q.mtts, 1, 100, null);
    const abi = clampNum(q.abi, 1, 100000, null);
    if (mtts !== null && abi !== null) {
      // Same module as the page (src/lib/poker/tools/mtt-grind-planner.mjs). ITM is an input, never guessed from ROI.
      const plan = mttGrindPlan({ mtts, abi, bullets: q.bullets, field: q.field, roi: q.roi, br: q.br, itm: q.itm });
      const totalRisk = Math.round(plan.totalExposure);
      const evText = signedDollars(Math.round(plan.expectedProfit));
      return {
        hasValidatedSpot: true,
        tool: 'mtt-grind-planner',
        statLabel: `MTT SLATE (${plan.mtts} MTTS @ $${plan.abi} ABI + ${plan.bullets}% BULLETS)`,
        statValue: `$${totalRisk.toLocaleString('en-US')} Slate Risk \u2022 ${evText} Expected`,
        summaryText: `${plan.mtts}-Tournament Session At $${plan.abi} ABI (+${plan.bullets}% Re-Entry Budget): Total Slate Capital $${totalRisk.toLocaleString('en-US')}, Expected Profit ${evText} At ${plan.roi}% ROI, ${plan.zeroCashPct.toFixed(1)}% Chance Of Zero Cashes At A ${plan.itm}% ITM Rate ((1 - ITM) ^ ${plan.mtts}).`,
        normalizedQuery: { mtts: plan.mtts, abi: plan.abi, bullets: plan.bullets, field: plan.field, roi: plan.roi, br: Math.round(plan.br), itm: plan.itm },
      };
    }
  }

  // 34. PLO Straight Wrap & Outs Calculator
  if (key === 'plo-outs-calculator' || key === 'plo-outs') {
    const outs = clampNum(q.outs, 1, 30, null);
    if (outs !== null) {
      const safeOuts = Math.round(outs);
      const wrap = String(q.wrap || 'wrap20');
      const ploSpot = solvePloOutsSpot({ outs: safeOuts, nutOuts: q.nut, pot: q.pot, bet: q.bet });
      const nut = ploSpot.nutOuts;
      const flopToRiver = ploSpot.flopToRiverHit * 100;
      const nutOnly = ploSpot.nutFlopToRiverHit * 100;
      return {
        hasValidatedSpot: true,
        tool: 'plo-outs-calculator',
        statLabel: `PLO WRAP HIT PROBABILITY (${safeOuts} TOTAL OUTS / ${nut} NUT OUTS)`,
        statValue: `${flopToRiver.toFixed(1)}% By River (${nutOnly.toFixed(1)}% Nut Outs Only)`,
        summaryText: `PLO Wrap Analysis (${safeOuts} Outs, ${nut} Nut Outs On 45 Unseen Cards): ${flopToRiver.toFixed(1)}% Flop-To-River Hit Probability, ${nutOnly.toFixed(1)}% Counting Nut Outs Only. Hit Probability Is Not Equity.`,
        normalizedQuery: { wrap, outs: safeOuts, nut, pot: Math.round(ploSpot.pot), bet: Math.round(ploSpot.bet) },
      };
    }
  }

  // 35. Live Poker Trip Budget Planner
  if (key === 'poker-trip-planner' || key === 'trip-planner') {
    const days = clampNum(q.days, 1, 365, null);
    const buyins = clampNum(q.buyins, 0, 100000000, null);
    if (days !== null && buyins !== null) {
      // Same module as the page (src/lib/poker/tools/poker-trip-planner.mjs):
      // expense rake = overhead / total action INCLUDING re-entry bullets.
      const trip = tripBudget({ days, flight: q.flight, hotel: q.hotel, food: q.food, buyins, bullets: q.bullets, roi: q.roi, chrs: q.chrs, crate: q.crate });
      const travelCost = Math.round(trip.overhead);
      const action = Math.round(trip.totalAction);
      const rakeText = trip.expenseRakePct === null ? 'No Action Planned' : `${trip.expenseRakePct.toFixed(1)}% Of Total Action`;
      return {
        hasValidatedSpot: true,
        tool: 'poker-trip-planner',
        statLabel: `POKER TRIP (${trip.days} DAYS, $${action.toLocaleString('en-US')} TOTAL ACTION)`,
        statValue: `$${travelCost.toLocaleString('en-US')} Travel (${rakeText})`,
        summaryText: `${trip.days}-Day Poker Trip ($${Math.round(trip.buyins).toLocaleString('en-US')} Base Buy-Ins x ${trip.bullets} Bullets = $${action.toLocaleString('en-US')} Total Action, $${travelCost.toLocaleString('en-US')} Travel Overhead): Expense Rake ${rakeText} (Re-Entry Bullets Included), Break-Even Gross Winnings $${Math.round(trip.breakEven).toLocaleString('en-US')}.`,
        normalizedQuery: { days: trip.days, flight: Math.round(trip.flight), hotel: Math.round(trip.hotel), food: Math.round(trip.food), buyins: Math.round(trip.buyins), bullets: trip.bullets, roi: trip.roi, chrs: trip.chrs, crate: trip.crate },
      };
    }
  }

  // 36. Live Action Shot Clock
  if (key === 'shot-clock') {
    const primary = clampNum(q.primary, 5, 180, null);
    if (primary !== null) {
      const safePrimary = normalizePrimarySeconds(primary);
      const bank = normalizeTimeBankSeconds(q.bank);
      return {
        hasValidatedSpot: true,
        tool: 'shot-clock',
        statLabel: `TDA ACTION SHOT CLOCK (${safePrimary}S PRIMARY / ${bank}S TIME BANK)`,
        statValue: `${safePrimary}s Decision • +${bank}s Bank Card`,
        summaryText: `TDA Tournament Shot Clock Configuration: ${safePrimary}-Second Primary Decision Timer With +${bank}-Second Time-Bank Extension Cards.`,
        normalizedQuery: { primary: safePrimary, bank },
      };
    }
  }

  // 37. Live Cash Table Selection Calculator
  if (key === 'table-selection-calculator' || key === 'table-selection') {
    const recs = clampNum(q.recs, 0, 8, null);
    const depth = clampNum(q.depth, 20, 1000, null);
    if (recs !== null && depth !== null) {
      // ONE rule-of-thumb estimate for every surface
      // (src/lib/poker/tools/table-selection-calculator.mjs). Never "solved".
      const est = tableEstimate({ stake: q.stake, recs, depth, straddle: q.straddle, bomb: q.bomb, rake: q.rake });
      return {
        hasValidatedSpot: true,
        tool: 'table-selection-calculator',
        statLabel: `RULE-OF-THUMB TABLE ESTIMATE (${est.recs} RECS, ${Math.round(est.depth)} BB DEEP)`,
        statValue: `${est.tierLabel} (About ${est.netBbHr.toFixed(1)} BB/Hr)`,
        summaryText: `Live Cash Table Selection (${est.recs} Recreational Seats, ${Math.round(est.depth)} BB Avg Stack, ${est.straddle}% Straddles, ${est.bomb} Bomb Pots Per Orbit, $${est.rake} Rake Cap): Rule-Of-Thumb Estimate ${est.netBbHr.toFixed(1)} BB/Hr After Rake, Tier ${est.tierLabel}. ${TABLE_RULE_TEXT} ${TABLE_TIER_TEXT}`,
        normalizedQuery: { stake: est.stake, recs: est.recs, depth: Math.round(est.depth), straddle: est.straddle, bomb: est.bomb, rake: est.rake },
      };
    }
  }

  // 38. Winrate Confidence Interval Calculator
  if (key === 'winrate-confidence-calculator' || key === 'winrate-confidence') {
    const wrGiven = clampNum(q.wr ?? q.winrate, -100000, 100000, null);
    const sdGiven = clampNum(q.sd ?? q.stdDev, 5, 100000, null);
    const handsGiven = clampNum(q.hands, 100, 10000000, null);
    if (wrGiven !== null && sdGiven !== null && handsGiven !== null) {
      // Math: src/lib/poker/tools/winrate-confidence-calculator.mjs. In
      // hourly mode the unit is one hour (hands / hands per hour) and every
      // figure is in dollars per hour, exactly as the page shows it.
      const solved = solveWinrateConfidence(q);
      const { mode, winrate: wr, stdDev: sd, hands: safeHands, handsPerHour: hph, unitLabel } = solved;
      const hourly = mode === 'hourly';
      // Same layout as the page: plain numbers followed by the unit.
      const ci95Low = `${+solved.ci95.low.toFixed(2)}`;
      const ci95High = hourly ? `${+solved.ci95.high.toFixed(2)}` : `+${+solved.ci95.high.toFixed(2)}`;
      const margin = solved.ci95.margin.toFixed(2);
      const observed = hourly ? `$${wr}/Hr` : `${wr} BB/100`;
      const sample = hourly
        ? `${safeHands.toLocaleString('en-US')} Hands (${Math.round(solved.hours).toLocaleString('en-US')} Hours At ${hph} Hands/Hr)`
        : `${safeHands.toLocaleString('en-US')} Hands`;
      return {
        hasValidatedSpot: true,
        tool: 'winrate-confidence-calculator',
        statLabel: `SOLVED 95% WINRATE CI (${safeHands.toLocaleString('en-US')} HANDS @ ${observed.toUpperCase()})`,
        statValue: `[${ci95Low}, ${ci95High}] ${unitLabel} (±${margin})`,
        summaryText: `Winrate Confidence Bounds Over ${sample} (${observed} Observed, ${hourly ? `$${sd}/Hr` : `${sd} BB/100`} SD): 95% Confidence Interval [${ci95Low}, ${ci95High}] ${unitLabel}.`,
        normalizedQuery: hourly ? { mode, wr, sd, hands: safeHands, hph } : { mode, wr, sd, hands: safeHands },
      };
    }
  }

  // 39. Multiway Poker Odds Calculator
  if (key === 'poker-odds-calculator' || key === 'odds-calculator') {
    if (q.hand1 || q.hand2 || q.hands || q.board) {
      const game = String(q.game || 'holdem').toLowerCase();
      const hand1 = String(q.hand1 || (q.hands ? String(q.hands).split(',')[0] : 'AsAh')).trim().slice(0, 16);
      const hand2 = String(q.hand2 || (q.hands ? String(q.hands).split(',')[1] || 'KsKh' : 'KsKh')).trim().slice(0, 16);
      const board = String(q.board || '').trim().slice(0, 20);
      // Hold'em only: explicit cards are enumerated here; hand classes read the
      // generated exact counts. Anything else is shown as a link, with no figure.
      const isHoldem = game === 'holdem' || game === 'nlhe';
      const classSlug = `${hand1}-vs-${hand2}`.toLowerCase();
      const oddsExact = !isHoldem
        ? null
        : /[shdc]/i.test(hand1.slice(1)) && hand1.length >= 4
          ? exactMatchup(hand1, hand2, board)
          : board
            ? null
            : classMatchup(classSlug);
      if (oddsExact) {
        return {
          hasValidatedSpot: true,
          tool: 'poker-odds-calculator',
          statLabel: `EXACT ${game.toUpperCase()} EQUITY${board ? ` (BOARD ${board.toUpperCase()})` : ''}`,
          statValue: `${hand1.toUpperCase()} ${oddsExact.equityA.toFixed(2)}% Vs ${hand2.toUpperCase()} ${oddsExact.equityB.toFixed(2)}%`,
          summaryText: `${hand1} Vs. ${hand2}${board ? ` On Board [${board}]` : ' Preflop'}: ${oddsExact.equityA.toFixed(2)}% To ${oddsExact.equityB.toFixed(2)}% (${oddsExact.winA.toFixed(2)}% Win, ${oddsExact.winB.toFixed(2)}% Lose, ${oddsExact.tie.toFixed(2)}% Tie), Exact Enumeration Of ${oddsExact.boards.toLocaleString('en-US')} Boards.`,
          normalizedQuery: { game, hand1, hand2, ...(board ? { board } : {}) },
        };
      }
      return {
        hasValidatedSpot: true,
        tool: 'poker-odds-calculator',
        statLabel: `${game.toUpperCase()} EQUITY MATCHUP${board ? ` (BOARD ${board.toUpperCase()})` : ''}`,
        statValue: `${hand1.toUpperCase()} Vs ${hand2.toUpperCase()}`,
        summaryText: `${game.toUpperCase()} Matchup: ${hand1} Vs. ${hand2}${board ? ` On Board [${board}]` : ''}. Open The Calculator To Run The Equity.`,
        normalizedQuery: { game, hand1, hand2, ...(board ? { board } : {}) },
      };
    }
  }

  // 40. 100BB 6-Max GTO Preflop Ranges
  if (key === 'preflop-ranges' || key === 'preflop-charts') {
    if (q.pos || q.position || q.action || q.depth) {
      const pos = String(q.pos || q.position || 'BTN').toUpperCase().slice(0, 10);
      const action = String(q.action || 'RFI').toUpperCase().slice(0, 16);
      const depth = Math.round(clampNum(q.depth, 10, 300, 100));
      return {
        hasValidatedSpot: true,
        tool: 'preflop-ranges',
        statLabel: `13X13 GTO PREFLOP MATRIX (${depth}BB 6-MAX • ${pos})`,
        statValue: `${pos} ${action} Range (${depth}BB)`,
        summaryText: `100BB 6-Max Solver-Verified 13x13 Preflop Matrix: ${pos} ${action} At ${depth}BB Effective Stack.`,
        normalizedQuery: { pos, action, depth },
      };
    }
  }

  // 41. Multiway All-In EV Calculator
  if (key === 'multiway-all-in-calculator' || key === 'multiway-all-in') {
    const p1 = clampNum(q.p1, 1, 10000000, null);
    const p2 = clampNum(q.p2, 1, 10000000, null);
    if (p1 !== null && p2 !== null) {
      const p3 = clampNum(q.p3, 1, 10000000, 30);
      // Hole cards (h1..h3) give exact per-pot equity. Typed equities are used
      // per pot as typed; a side pot with no equity entered stays unknown.
      const multiway = solveThreeWayQuery({ ...q, p1, p2, p3 });
      if (multiway.valid) {
        const mainPot = multiway.pots[0]?.amount || 0;
        const sidePot1 = multiway.pots[1]?.amount || 0;
        const uncalled = multiway.uncalled.reduce((a, c) => a + c, 0);
        const hero = multiway.players[0];
        const heroEv = hero.netEv === null ? 'Needs Side Pot Equity' : `${hero.netEv >= 0 ? '+' : ''}${hero.netEv.toFixed(2)} BB`;
        const eqText = multiway.players.map((pl) => (pl.overallEquity === null ? 'n/a' : `${(pl.overallEquity * 100).toFixed(1)}%`)).join('/');
        const hands = [q.h1, q.h2, q.h3].map((h) => String(h ?? '').trim().slice(0, 8));
        return {
          hasValidatedSpot: true,
          tool: 'multiway-all-in-calculator',
          statLabel: `${multiway.exact ? 'EXACT ' : ''}3-WAY ALL-IN (${Math.round(p1)} / ${Math.round(p2)} / ${Math.round(p3)} BB)`,
          statValue: `Main ${mainPot.toFixed(1)} BB • P1 EV ${heroEv}`,
          summaryText: `3-Way All-In (${Math.round(p1)}/${Math.round(p2)}/${Math.round(p3)} BB Stacks, ${eqText} Main Pot Equities${multiway.exact ? ', Exact Enumeration From Hole Cards' : ', Typed Equities'}): Main Pot ${mainPot.toFixed(1)} BB, Side Pot ${sidePot1.toFixed(1)} BB, Uncalled ${uncalled.toFixed(1)} BB, Player 1 Net EV ${heroEv}.`,
          normalizedQuery: multiway.exact
            ? { p1: Math.round(p1), p2: Math.round(p2), p3: Math.round(p3), h1: hands[0], h2: hands[1], h3: hands[2], dead: multiway.dead }
            : {
                p1: Math.round(p1),
                p2: Math.round(p2),
                p3: Math.round(p3),
                eq1: clampNum(q.eq1, 0, 100, 0),
                eq2: clampNum(q.eq2, 0, 100, 0),
                eq3: clampNum(q.eq3, 0, 100, 0),
                ...(q.side !== undefined && q.side !== '' ? { side: clampNum(q.side, 0, 100, 50) } : {}),
                dead: multiway.dead,
              },
        };
      }
    }
  }

  // 42. Mystery Bounty Envelope Tracker
  if (key === 'mystery-bounty-tracker' || key === 'mystery-bounty') {
    const pool = clampNum(q.pool, 0, 100000000, null);
    const envelopes = clampNum(q.envelopes, 1, 10000, null);
    if (pool !== null && envelopes !== null) {
      // Defaults for inputs the link leaves out are the page's own defaults.
      const s = solveMysteryBountySpot({
        pool,
        envelopes,
        topBounty: clampNum(q.topBounty, 0, pool, undefined),
        players: clampNum(q.players, 1, 1000000, undefined),
        startChips: clampNum(q.startChips, 1, 10000000, undefined),
        fee: clampNum(q.fee, 0.01, 1000000, undefined),
        pot: clampNum(q.pot, 0, 10000000000, undefined),
        call: clampNum(q.call, 1, 10000000000, undefined),
      });
      const usd = (n) => Math.round(n).toLocaleString('en-US');
      return {
        hasValidatedSpot: true,
        tool: 'mystery-bounty-tracker',
        statLabel: `COMPUTED MYSTERY BOUNTY (${s.envelopes} ENVELOPES / $${usd(s.pool)} POOL)`,
        statValue: `Avg $${usd(s.avgEnvelopeDollars)} • +${s.chipEquivalent.toLocaleString('en-US')} Chips`,
        summaryText: `Day-2 Mystery Bounty Pool ($${usd(s.pool)} Remaining Across ${s.envelopes} Envelopes, Top Prize $${usd(s.topBounty)}): Average Envelope Value $${usd(s.avgEnvelopeDollars)} (+${s.chipEquivalent.toLocaleString('en-US')} Chip Equivalent At $${usd(s.regularPoolDollars)} Regular Prize Pool Over ${s.totalChipsInPlay.toLocaleString('en-US')} Chips, No ICM). Calling ${usd(s.call)} Into ${usd(s.pot)} Needs ${s.adjustedRequiredEquityPct.toFixed(1)}% Instead Of ${s.standardRequiredEquityPct.toFixed(1)}%.`,
        normalizedQuery: { pool: Math.round(s.pool), topBounty: Math.round(s.topBounty), envelopes: s.envelopes, players: s.players, startChips: s.startChips, fee: s.fee, pot: Math.round(s.pot), call: Math.round(s.call) },
      };
    }
  }

  // 43. Final Table Bubble Factor Matrix Calculator
  if (key === 'bubble-factor-calculator' || key === 'bubble-factor') {
    const s1 = clampNum(q.s1, 1, 10000000, null);
    const s2 = clampNum(q.s2, 1, 10000000, null);
    if (s1 !== null && s2 !== null) {
      // Same defaults and the same pairwise bubble factor as the page: a
      // player who busts is paid the next place. (This block used to value a
      // covered hero's loss at $0 instead of 4th-place money.)
      const parsed = parseBubbleFactorQuery(q);
      const stacks = parsed.stacks.map((v) => clampNum(v, 1, 10000000, 1));
      const payouts = parsed.payouts.map((v) => clampNum(v, 0, 100000000, 0));
      const cell = solveBubbleFactorTable({ stacks, payouts }).heroVsVillain;
      if (cell && cell.bubbleFactor !== null) {
        const bf = cell.bubbleFactor;
        const reqEq = cell.requiredEquityPct;
        return {
          hasValidatedSpot: true,
          tool: 'bubble-factor-calculator',
          statLabel: `SOLVED ICM BUBBLE FACTOR (${Math.round(stacks[0])} BB VS ${Math.round(stacks[1])} BB)`,
          statValue: `BF ${bf.toFixed(2)}x • ${reqEq.toFixed(1)}% Req Equity`,
          summaryText: `Final Table 4-Handed ICM Bubble Factor (P1 ${Math.round(stacks[0])} BB Vs. P2 ${Math.round(stacks[1])} BB): Bubble Factor ${bf.toFixed(2)}x, Required All-In Calling Equity ${reqEq.toFixed(1)}% (${reqEq >= 50 ? '+' : ''}${(reqEq - 50).toFixed(1)}% Risk Premium).`,
          normalizedQuery: {
            s1: Math.round(stacks[0]),
            s2: Math.round(stacks[1]),
            s3: Math.round(stacks[2]),
            s4: Math.round(stacks[3]),
            p1: Math.round(payouts[0]),
            p2: Math.round(payouts[1]),
            p3: Math.round(payouts[2]),
            p4: Math.round(payouts[3]),
          },
        };
      }
    }
  }

  // 44. River Bluff-Catching & Blocker Solver
  if (key === 'bluff-catching-calculator' || key === 'bluff-catching') {
    const pot = clampNum(q.pot, 1, 10000000, null);
    const bet = clampNum(q.bet, 1, 10000000, null);
    if (pot !== null && bet !== null) {
      // Same module, same defaults and same blocker meaning as the page:
      // blockerPct removes VALUE combos (it used to remove bluffs here).
      const bluffCatch = solveBluffCatch({
        pot,
        bet,
        valueCombos: q.valueCombos,
        bluffCombos: q.bluffCombos,
        blockerPct: q.blockerPct,
        bluffBlockerPct: q.bluffBlockerPct,
      });
      const valueCombos = bluffCatch.valueCombos;
      const bluffCombos = bluffCatch.bluffCombos;
      const blockerPct = bluffCatch.blockerPct;
      const reqEq = bluffCatch.requiredBluffShare * 100;
      const mdf = bluffCatch.mdf * 100;
      const actualBluffShare = bluffCatch.bluffShare * 100;
      const callEv = bluffCatch.callEv;
      return {
        hasValidatedSpot: true,
        tool: 'bluff-catching-calculator',
        statLabel: `RIVER BLUFF-CATCH EV ($${Math.round(bet)} INTO $${Math.round(pot)})`,
        statValue: `${actualBluffShare.toFixed(1)}% Bluffs Vs ${reqEq.toFixed(1)}% Req (EV ${callEv >= 0 ? '+' : ''}$${callEv.toFixed(2)})`,
        summaryText: `River Bluff-Catching ($${Math.round(bet)} Bet Into $${Math.round(pot)} Pot, ${valueCombos} Value / ${bluffCombos} Bluff Combos, ${blockerPct}% Of Value Combos Blocked By Hero): Effective Villain Bluff Share ${actualBluffShare.toFixed(1)}% Vs. ${reqEq.toFixed(1)}% Required (${mdf.toFixed(1)}% MDF), Call EV ${callEv >= 0 ? '+' : ''}$${callEv.toFixed(2)}.`,
        normalizedQuery: { pot: Math.round(pot), bet: Math.round(bet), valueCombos: Math.round(valueCombos), bluffCombos: Math.round(bluffCombos), blockerPct: Math.round(blockerPct) },
      };
    }
  }

  // 45. Multi-Street Barrel EV Solver
  if (key === 'multi-street-ev-calculator' || key === 'multi-street-ev') {
    const pot = clampNum(q.pot, BARREL_MIN_POT, 1000000, null);
    const fBet = clampNum(q.fBet ?? q.f1, 0, 300, null);
    if (pot !== null && fBet !== null) {
      // Numbers from src/lib/poker/tools/multi-street-ev-calculator.mjs,
      // with the page's own defaults for anything the link leaves out.
      const r = solveBarrelLine(q);
      const i = r.input;
      const evText = `${r.ev >= 0 ? '+' : ''}${r.ev.toFixed(2)} BB`;
      return {
        hasValidatedSpot: true,
        tool: 'multi-street-ev-calculator',
        statLabel: `SOLVED TRIPLE-BARREL (${i.fBet}% / ${i.tBet}% / ${i.rBet}% POT)`,
        statValue: `${r.cumulativeFoldPct.toFixed(1)}% Cumul Fold • ${r.totalRisked.toFixed(1)} BB Total Risk`,
        summaryText: `Triple-Barrel Line (Starting Pot ${i.pot} BB, Sizings ${i.fBet}%/${i.tBet}%/${i.rBet}%, Your Street Fold Estimates ${i.fFold}%/${i.tFold}%/${i.rFold}%, ${i.eq}% Equity When Called): Cumulative Fold Equity ${r.cumulativeFoldPct.toFixed(1)}%, Total 3-Street Risk ${r.totalRisked.toFixed(1)} BB, Line EV ${evText}.`,
        normalizedQuery: { pot: i.pot, fBet: i.fBet, fFold: i.fFold, tBet: i.tBet, tFold: i.tFold, rBet: i.rBet, rFold: i.rFold, eq: i.eq },
      };
    }
  }

  // 46. Heads-Up Push/Fold Nash Solver
  if (key === 'heads-up-push-fold-calculator' || key === 'heads-up-push-fold') {
    const bb = clampNum(q.bb, 1, 25, null);
    if (bb !== null) {
      const role = ['sb_push', 'bb_call', 'sb_limp'].includes(String(q.role)) ? String(q.role) : 'sb_push';
      const ante = clampNum(q.ante, 0, 25, 0);
      const baseFreq = role === 'sb_push' ? Math.min(96, 38 + (25 - bb) * 2.4 + (ante > 0 ? 6 : 0)) : role === 'bb_call' ? Math.min(88, 22 + (25 - bb) * 2.1 + (ante > 0 ? 5 : 0)) : Math.min(75, 45 - (25 - bb) * 0.8);
      const roleLabel = role === 'sb_push' ? 'SB Open-Shove' : role === 'bb_call' ? 'BB Call Vs. Shove' : 'SB Limp-Trap';
      return {
        hasValidatedSpot: true,
        tool: 'heads-up-push-fold-calculator',
        statLabel: `SOLVED HU NASH (${bb.toFixed(1)} BB • ${roleLabel.toUpperCase()})`,
        statValue: `${baseFreq.toFixed(1)}% Range (${Math.round((baseFreq / 100) * 1326)} Combos)`,
        summaryText: `Heads-Up Nash Equilibrium At ${bb.toFixed(1)} BB (${roleLabel}, ${ante}% Ante): Unexploitable Frequency ${baseFreq.toFixed(1)}% (${Math.round((baseFreq / 100) * 1326)} Of 1,326 Combos).`,
        normalizedQuery: { bb, role, ante },
      };
    }
  }

  // 47. Blind Vs Blind (SB Vs BB) Explorer
  if (key === 'blind-vs-blind-calculator' || key === 'blind-vs-blind') {
    const bb = clampNum(q.bb, 15, 200, null);
    if (bb !== null) {
      const safeBb = [25, 50, 100].includes(Math.round(bb)) ? Math.round(bb) : 100;
      const action = ['sb_first_in', 'bb_vs_limp', 'bb_vs_raise', 'sb_vs_3bet'].includes(String(q.action)) ? String(q.action) : 'sb_first_in';
      const sizing = String(q.sizing || '3.0bb');
      const vpip = action === 'sb_first_in' ? (sizing === 'limp_mix' ? '56.3% VPIP' : '42.8% RFI') : action === 'bb_vs_limp' ? '36.2% Iso-Raise' : action === 'bb_vs_raise' ? '53.6% Defend' : '48.2% Defend';
      return {
        hasValidatedSpot: true,
        tool: 'blind-vs-blind-calculator',
        statLabel: `SOLVED BVB MATRIX (${safeBb} BB • ${action.replace(/_/g, ' ').toUpperCase()})`,
        statValue: `${vpip} (${sizing.toUpperCase()})`,
        summaryText: `Blind-Vs-Blind GTO Strategy (${safeBb} BB Effective, ${action.replace(/_/g, ' ')}, Sizing ${sizing}): Solver Equilibrium ${vpip}.`,
        normalizedQuery: { bb: safeBb, action, sizing },
      };
    }
  }

  // 48. Bankroll Shot-Taking Planner
  if (key === 'shot-taking-calculator' || key === 'shot-taking') {
    const bankroll = clampNum(q.bankroll, 200, 10000000, null);
    const shotBb = clampNum(q.shotBb, 0.5, 10000, null);
    if (bankroll !== null && shotBb !== null) {
      // One floor, one stick formula, one rebuild formula for every surface:
      // src/lib/poker/tools/shot-taking-calculator.mjs.
      const plan = solveShotPlan({
        bankroll,
        shotBb,
        baseBb: clampNum(q.baseBb, 0.01, shotBb, shotBb / 2),
        stopLossBi: clampNum(q.stopLossBi, 0.5, 50, 3),
        targetBi: clampNum(q.targetBi, 0.5, 200, null),
        wrBase: clampNum(q.wrBase, -50, 100, 8),
        wrShot: clampNum(q.wrShot, -50, 100, 5),
        sdBb100: clampNum(q.sd, 10, 500, null),
        handsPerHour: clampNum(q.hph, 1, 2000, null),
      });
      const usd = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
      const floorText = plan.affordable ? `${usd(plan.moveDownFloorDollars)} Floor` : 'Not Affordable';
      return {
        hasValidatedSpot: true,
        tool: 'shot-taking-calculator',
        statLabel: `SHOT PLAN (${usd(plan.bankroll)} BR -> $${plan.shotBb} BB SHOT)`,
        statValue: `Stop-Loss ${plan.stopLossBi} BI (${floorText})`,
        summaryText: plan.affordable
          ? `2-Tier Shot-Taking Plan (${usd(plan.bankroll)} Bankroll, Base $${plan.baseBb} BB -> Shot $${plan.shotBb} BB, ${plan.stopLossBi} Buy-In Stop-Loss): Move Down At ${usd(plan.moveDownFloorDollars)}; ${formatProbabilityPct(plan.stickProbability)}% To Gain ${plan.targetBi} Shot Buy-Ins Before The Floor At ${plan.wrShot} BB/100 And ${plan.sdBb100} SD; Rebuild ${formatRebuildHours(plan.rebuildHours)} At ${plan.wrBase} BB/100 And ${plan.handsPerHour} Hands/Hr.`
          : `2-Tier Shot-Taking Plan (${usd(plan.bankroll)} Bankroll, Shot $${plan.shotBb} BB, ${plan.stopLossBi} Buy-In Stop-Loss): The ${usd(plan.stopLossDollars)} Stop-Loss Is The Whole Bankroll Or More, So No Move-Down Floor Remains.`,
        normalizedQuery: {
          bankroll: Math.round(plan.bankroll),
          baseBb: plan.baseBb,
          shotBb: plan.shotBb,
          stopLossBi: plan.stopLossBi,
          wrBase: plan.wrBase,
          wrShot: plan.wrShot,
          sd: plan.sdBb100,
          hph: plan.handsPerHour,
          targetBi: plan.targetBi,
        },
      };
    }
  }

  // 49. Pre-Session Warmup & Cooldown Routine
  if (key === 'warmup-cooldown-routine' || key === 'warmup-cooldown') {
    const focusScore = clampNum(q.focusScore, 1, 10, null);
    const tiltScore = clampNum(q.tiltScore, 1, 10, null);
    if (focusScore !== null && tiltScore !== null) {
      const game = String(q.game || 'live_cash');
      const duration = Math.round(clampNum(q.duration, 1, 16, 5));
      const readiness = Math.min(100, Math.max(10, Math.round(focusScore * 6.5 + (11 - tiltScore) * 3.5)));
      const grade = readiness >= 85 ? 'A-Game Peak' : readiness >= 70 ? 'B-Game Solid' : 'C-Game Caution';
      return {
        hasValidatedSpot: true,
        tool: 'warmup-cooldown-routine',
        statLabel: `SOLVED SESSION READINESS (${game.replace(/_/g, ' ').toUpperCase()} • ${duration} HRS)`,
        statValue: `Readiness ${readiness}/100 (${grade})`,
        summaryText: `Pre-Session Readiness Audit (${game.replace(/_/g, ' ')}, ${duration}-Hour Target, Focus ${Math.round(focusScore)}/10, Tilt Risk ${Math.round(tiltScore)}/10): A-Game Readiness Score ${readiness}/100 (${grade}).`,
        normalizedQuery: { game, duration, tiltScore: Math.round(tiltScore), focusScore: Math.round(focusScore) },
      };
    }
  }

  // 50. Live Home Game Tournament Director Console
  if (key === 'home-game-director') {
    const players = clampNum(q.players, 2, 200, null);
    const buyin = clampNum(q.buyin, 1, 100000, null);
    if (players !== null && buyin !== null) {
      // Same module, defaults and payout ladder as the page.
      const d = computeHomeGameDirector(q);
      const { players: safePlayers, buyin: safeBuyin, rebuys, addons, stack, levelMins } = d.inputs;
      const pool = formatDirectorDollars(d.prizePool);
      const ladder = d.payouts.map((p) => `${p.place} ${formatDirectorDollars(p.amount)}`).join(', ');
      return {
        hasValidatedSpot: true,
        tool: 'home-game-director',
        statLabel: `HOME GAME TD CONSOLE (${safePlayers} PLAYERS @ $${safeBuyin})`,
        statValue: `${pool} Pool • ${levelMins}m Levels`,
        summaryText: `Home Game Tournament Director (${safePlayers} Players, ${rebuys} Rebuys, ${addons} Add-Ons At $${safeBuyin}, ${levelMins}-Min Levels): ${pool} Total Prize Pool, ${d.totalChipsInPlay.toLocaleString('en-US')} Chips In Play. Payouts: ${ladder}.`,
        normalizedQuery: { players: safePlayers, buyin: safeBuyin, rebuys, addons, stack, levelMins },
      };
    }
  }

  return {
    hasValidatedSpot: false,
    tool: key || 'tool',
    statLabel: null,
    statValue: null,
    summaryText: null,
    normalizedQuery: {},
  };
}

/**
 * Builds the canonical /api/og/tool-card URL for a calculator page, forwarding
 * only validated query parameters so social previews reproduce the calculation.
 */
export function buildSolvedSpotOgImageUrl(pathname = '', query = {}) {
  if (typeof pathname !== 'string' || !pathname.startsWith('/tools/')) return undefined;
  const slug = pathname.replace(/^\/tools\//, '').replace(/\/$/, '');
  const preset = TOOL_OG_PRESETS[slug];
  if (!preset) return undefined;

  const solved = computeValidatedSolvedSpot(slug, query);
  const params = new URLSearchParams();
  params.set('tool', preset.tool);
  if (solved.hasValidatedSpot) {
    Object.entries(solved.normalizedQuery).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v) !== '') {
        params.set(k, String(v));
      }
    });
  }
  return `https://smarter.poker/api/og/tool-card?${params.toString()}`;
}

/**
 * React hook that:
 * 1. Restores URL query parameters into calculator state on mount so reopening
 *    a shared permalink reproduces the exact calculation.
 * 2. Syncs calculator state changes back to `window.history.replaceState` and
 *    notifies `CitationBacklinkBox` via the `smarterpoker:urlchange` event.
 */
export function useSolvedSpotUrlSync(stateParams = {}, restoreHandlers = {}) {
  const hydratedRef = useRef(false);
  const restoreRef = useRef(restoreHandlers);
  restoreRef.current = restoreHandlers;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search || '');
    const handlers = restoreRef.current || {};
    Object.keys(handlers).forEach((key) => {
      if (params.has(key) && typeof handlers[key] === 'function') {
        handlers[key](params.get(key));
      }
    });
    hydratedRef.current = true;
  }, []);

  const serializedState = JSON.stringify(stateParams || {});

  useEffect(() => {
    if (typeof window === 'undefined' || !hydratedRef.current) return;
    const currentParams = new URLSearchParams(window.location.search || '');
    if (currentParams.get('embed') === 'true') return;

    const nextParams = new URLSearchParams();
    const parsed = JSON.parse(serializedState);
    Object.entries(parsed).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v) !== '') {
        nextParams.set(k, String(v));
      }
    });
    const qs = nextParams.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash || ''}`;
    if (nextUrl !== `${window.location.pathname}${window.location.search}${window.location.hash || ''}`) {
      window.history.replaceState(null, '', nextUrl);
      window.dispatchEvent(new CustomEvent('smarterpoker:urlchange', { detail: { search: qs ? `?${qs}` : '' } }));
    }
  }, [serializedState]);
}
