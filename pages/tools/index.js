/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  MASTER POKER TOOLS, GTO SOLVERS & MATH CALCULATORS DIRECTORY (/tools)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Server-rendered directory hub at /tools (and raw Markdown at /tools.md).
 *
 * House style: Title Case, zero em dashes.
 */

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import SEOHead, { schemas } from '../../src/components/seo/SEOHead';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import { buildSignupUrl, openQuickSignup } from '../../src/components/seo/SmarterQuickSignupSheet';
import r1 from '../../src/components/tools/ToolPagesR1.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { useRoomLabel, withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';

const INTERACTIVE_TOOLS = [
  {
    name: 'Multiway Poker Odds & Equity Calculator',
    href: '/tools/poker-odds-calculator',
    mdHref: '/tools/poker-odds-calculator.md',
    badge: 'Equity Engine',
    summary:
      'Exact Combinatorial And Monte Carlo Hand-Vs-Hand Equity Calculator For Texas Hold\'em, PLO4, PLO5, PLO6, And Short Deck With Dead Card Removal.',
    formula: 'Equity = Winning + 0.5 * Tied Board Runouts / Total Possible Runouts',
  },
  {
    name: 'Tournament ICM & Final Table Deal Calculator',
    href: '/tools/icm-calculator',
    mdHref: '/tools/icm-calculator.md',
    badge: 'MTT ICM Solver',
    summary:
      'Malmuth-Harville Independent Chip Model Calculator Converting Tournament Chip Stacks Into Real Dollar Prize Pool Equity ($EV), Bubble Factors, And Final Table Chop Numbers.',
    formula: 'P(Player i Finishes 1st) = Chips_i / Total_Chips_In_Play',
  },
  {
    name: '13x13 GTO Preflop Range Matrix & Position Hub',
    href: '/tools/preflop-ranges',
    mdHref: '/tools/preflop-ranges.md',
    badge: '100BB 6-Max GTO',
    summary:
      'Interactive 169-Hand 13x13 GTO Preflop Charts Covering Unexploitable Raise First In (RFI), 3-Bet, And 4-Bet Frequencies Across All Six Table Positions.',
    formula: '1,326 Total Hold\'em Combos Across 169 Canonical Starting Hands',
  },
  {
    name: 'Pot Odds, Required Equity & MDF Calculator',
    href: '/tools/pot-odds-calculator',
    mdHref: '/tools/pot-odds-calculator.md',
    badge: 'Postflop Math',
    summary:
      'Instant Pot Odds Ratio, Break-Even Calling Equity Percentage, Minimum Defense Frequency (MDF), Polarized Bluff-To-Value Ratio, And Rule Of 4 And 2 Draw Outs Solver.',
    formula: 'Required Equity = Call / (Pot + Bet + Call) | MDF = Pot / (Pot + Bet)',
  },
  {
    name: 'Bankroll Management & Risk Of Ruin Calculator',
    href: '/tools/bankroll-calculator',
    mdHref: '/tools/bankroll-calculator.md',
    badge: 'Variance & RoR',
    summary:
      'Brownian Motion Risk Of Ruin (RoR) Probability Calculator Computing Exact Buy-In Requirements Based On True Winrate (BB/100) And Format Standard Deviation.',
    formula: 'Risk Of Ruin = exp(-2 * Winrate * Bankroll_BB / Variance_BB)',
  },
  {
    name: 'Short-Stack Push/Fold Chart By Seat',
    href: '/tools/push-fold-calculator',
    mdHref: '/tools/push-fold-calculator.md',
    badge: '5BB-20BB Jam',
    summary:
      'Short-Stack Tournament All-In Shove And Call Ranges From 5BB To 20BB With Big Blind Antes: Heads-Up Nash For The Small Blind, An Approximate Single-Caller Chart For Every Other Seat.',
    formula: 'EV(Shove) = Fold% * Dead_Pot + Call% * (Equity * Final_Pot - Stack)',
  },
  {
    name: 'PKO & Mystery Bounty Chip Equity Calculator',
    href: '/tools/bounty-calculator',
    mdHref: '/tools/bounty-calculator.md',
    badge: 'PKO & Mystery',
    summary:
      'Converts Progressive Knockout Cash Bounties And Mystery Bounty Envelopes Into Tournament Chip Equivalents And Discounted All-In Calling Equity Thresholds.',
    formula: '1x Starting 50/50 PKO Bounty = 33.3% Of Starting Chip Stack',
  },
  {
    name: 'Live & Online Winrate (BB/100 To $/Hr) Calculator',
    href: '/tools/poker-winrate-calculator',
    mdHref: '/tools/poker-winrate-calculator.md',
    badge: 'Winrate & EV',
    summary:
      'Translates Online Big-Blinds-Per-100-Hands (BB/100) Into Live Hourly Dollar Winrates ($/Hr), Monthly Volume Projections, And 95% Confidence Intervals.',
    formula: 'Hourly Rate ($/Hr) = (BB/100 * Hands_Per_Hour / 100) * Big_Blind',
  },
  {
    name: 'Multi-Way All-In Main & Side Pot Calculator',
    href: '/tools/side-pot-calculator',
    mdHref: '/tools/side-pot-calculator.md',
    badge: 'All-In Side Pots',
    summary:
      'Slices Multi-Way All-In Confrontations For Up To 9 Players Into Exact Main Pot And Sequential Side Pots With Dead Money And Uncalled Bet Returns.',
    formula: 'Pot_k = (Level_k - Level_{k-1}) * Eligible_Players_At_Level_k',
  },
  {
    name: 'Tournament Blind Structure & Chip Distribution Generator',
    href: '/tools/blind-structure-calculator',
    mdHref: '/tools/blind-structure-calculator.md',
    badge: 'Tournament Clock',
    summary:
      'Generates Custom Home Game And Club Tournament Blind Schedules, Big Blind Ante Progressions, Color-Up Levels, And TDA Starting Chip Counts.',
    formula: 'Tournament Ends When Total Chips In Play Reach 20 To 30 Big Blinds',
  },
  {
    name: 'Stack-To-Pot Ratio (SPR) & Geometric Bet Sizing Calculator',
    href: '/tools/spr-calculator',
    mdHref: '/tools/spr-calculator.md',
    badge: 'Geometric Sizing',
    summary:
      'Calculates Effective Stack-To-Pot Ratio (SPR), Commitment Zones, And Exact 1-Street, 2-Street, And 3-Street Geometric Bet Sizing Percentages.',
    formula: 'Geometric Sizing s = 0.5 * ((1 + 2 * SPR)^(1 / Streets) - 1)',
  },
  {
    name: 'Pot-Limit Omaha (PLO) Max Bet & Bomb Pot Calculator',
    href: '/tools/plo-bet-calculator',
    mdHref: '/tools/plo-bet-calculator.md',
    badge: 'Pot-Limit & Bomb Pot',
    summary:
      'Computes Exact Pot-Limit Omaha Maximum Bet And Raise Sizes Using The Dealer 3x Plus Trail Formula And Solves Double-Board Bomb Pot Split Equity And Quartering Risk.',
    formula: 'Max Pot Bet = 3 * Last_Bet + Trail_Calls + Previous_Pot',
  },
  {
    name: 'Tournament Payout & Prize Pool Distribution Calculator',
    href: '/tools/payout-calculator',
    mdHref: '/tools/payout-calculator.md',
    badge: 'Prize Pool',
    summary:
      'Computes Tournament Prize Pools And Estimated Payout Distributions (Smarter.Poker Default Payout Curve, Not An Official Standard) Across Top 10%, Top 15%, Top 20%, And Winner-Take-All Structures With An Exact Equal-Stack ICM Money Bubble Factor.',
    formula: 'Net Prize Pool = Entries * (Buy_In - Fee) + Rebuys * Buy_In + Added_Money',
  },
  {
    name: 'Live Cash Game Rake & Time-Charge Calculator',
    href: '/tools/rake-calculator',
    mdHref: '/tools/rake-calculator.md',
    badge: 'Rake Economics',
    summary:
      'Compares Casino Percentage Pot Drop Rake Plus Bad Beat Jackpot Drops Against Timed Seat Collection In $/Hr, Effective BB/100 Drag, And 1,000-Hour Annual Cost.',
    formula: 'Rake BB/100 = ((Pots_Won_Hr * Avg_Drop / Big_Blind) / Hands_Per_Hr) * 100',
  },
  {
    name: 'Preflop 3-Bet, Squeeze, 4-Bet & MDF Calculator',
    href: '/tools/3bet-calculator',
    mdHref: '/tools/3bet-calculator.md',
    badge: '3-Bet & 4-Bet Math',
    summary:
      'Calculates In-Position And Out-Of-Position 3-Bet, Multiway Squeeze, And 4-Bet Sizing In Big Blinds From A Standard Sizing Rule (A Convention), With Villain Minimum Defense Frequency (MDF).',
    formula: '3-Bet Size = Open_BB * ((IP ? 3.0 : 4.0) + 1.0 * Callers)',
  },
  {
    name: 'Final Table Deal & ICM Chop Calculator',
    href: '/tools/chop-calculator',
    mdHref: '/tools/chop-calculator.md',
    badge: 'ICM Vs Chip Chop',
    summary:
      'Compares Exact Malmuth-Harville Recursive ICM Chop, Linear Chip Chop, And Hybrid Save-Amount Final Table Deal Payouts Side By Side With Shareable Scenario Permalinks.',
    formula: 'Chip Chop_i = Min_Prize + (Chips_i / Total_Chips) * Surplus_Pool',
  },
  {
    name: 'Poker Variance & Downswing Simulator',
    href: '/tools/variance-calculator',
    mdHref: '/tools/variance-calculator.md',
    badge: 'Confidence & Swings',
    summary:
      'Calculates 1-SD, 2-SD, And 3-SD Winrate Confidence Intervals, Probability Of Running Below Zero, And Expected Downswing Thresholds Across Any Hand Sample.',
    formula: 'Min Hands (95% Conf) = ((1.96 * SD_100) / Winrate_100)^2 * 100',
  },
  {
    name: 'Poker Outs & Draw Probability Calculator',
    href: '/tools/outs-calculator',
    mdHref: '/tools/outs-calculator.md',
    badge: 'Hypergeometric Outs',
    summary:
      'Computes Exact Turn, River, And Combined Flop-To-River Draw Hit Probabilities, Rule Of 4 And 2 Approximation Error, And Minimum Implied Odds Required.',
    formula: 'Flop-To-River Hit % = 1 - ((47 - Outs) / 47) * ((46 - Outs) / 46)',
  },
  {
    name: 'US Poker Tax & Form W-2G Calculator',
    href: '/tools/poker-tax-calculator',
    mdHref: '/tools/poker-tax-calculator.md',
    badge: 'IRS Form W-2G & 165d',
    summary:
      'Estimates Tax Year 2026 US Federal Poker Taxes With The 90% Loss Deduction Rule, Form W-2G Tournament Reporting Checks, And Recreational Schedule A Vs Professional Schedule C Net Session Deductions.',
    formula: 'Deductible Losses = Min(Gross_Winning_Sessions, Gross_Losing_Sessions)',
  },
  {
    name: 'Poker Staking & Markup Split Calculator',
    href: '/tools/staking-calculator',
    mdHref: '/tools/staking-calculator.md',
    badge: 'Staking & Markup',
    summary:
      'Calculates Tournament Staking Markup, Cost Per 1% Share, Investor Breakeven ROI, And Post-Series Payout Splits With Copyable X And Discord Backing Summaries.',
    formula: 'Investor Breakeven ROI % = (Markup_Multiplier - 1.0) * 100%',
  },
  {
    name: 'Pre-Flop Isolation Raise Sizing Calculator',
    href: '/tools/iso-calculator',
    mdHref: '/tools/iso-calculator.md',
    badge: 'Limper Isolation',
    summary:
      'Computes Optimal Pre-Flop Isolation Raise Sizing Against Live And Online Limpers Based On Hero Position, Effective Stack Depth, And Resulting Flop SPR.',
    formula: 'ISO Size (BB) = Base_Open + 1.0 * Limpers + (OOP ? 1.5 : 0)',
  },
  {
    name: 'Home Game Chip Set & Setup Calculator',
    href: '/tools/home-game-kit',
    mdHref: '/tools/home-game-kit.md',
    badge: 'Chip Tube & Rules',
    summary:
      'Calculates Per-Player Starting Chip Tube Breakdowns For 300, 500, And 1,000 Piece Sets With Color-Up Schedules And Printable House Rules & Hand Rankings.',
    formula: '30 To 36 Physical Chips Per Player Across 3 To 4 Active Denominations',
  },
  {
    name: 'Poker Format Selector & Study Roadmap Quiz',
    href: '/tools/format-quiz',
    mdHref: '/tools/format-quiz.md',
    badge: 'Format Diagnostic',
    summary:
      'Interactive 5-Parameter Diagnostic Matching Your Session Schedule, Bankroll Cushion, And Variance Tolerance To Your Optimal Game Format And 7-Day Study Plan.',
    formula: '5-Axis Weighted Profile Match + Custom 7-Day Tool Curriculum',
  },
  {
    name: 'Interactive Flop Board Texture & C-Bet Guideline Analyzer',
    href: '/tools/board-texture-analyzer',
    mdHref: '/tools/board-texture-analyzer.md',
    badge: 'Flop C-Bet Guideline',
    summary:
      'Analyzes Any 3-Card Flop For Suit Texture, Pairing, Connectedness And Exact Draw Density, With An Approximate Rule-Of-Thumb C-Bet Guideline By Board Class.',
    formula: 'Connectedness + Range Advantage -> Check% / Small 33% Bet% / Big 75% Bet%',
  },
  {
    name: 'Tournament M-Ratio, Effective M & Q-Ratio Survival Calculator',
    href: '/tools/m-ratio-calculator',
    mdHref: '/tools/m-ratio-calculator.md',
    badge: 'Harrington M-Ratio',
    summary:
      'Calculates Cost Per Orbit, Dan Harrington M-Ratio, Short-Handed Effective M, Q-Ratio, Harrington Zone Classification, And Minutes Before Blinding Out.',
    formula: 'M = Stack / (SB + BB + Ante) | Effective M = M * (Players / 10)',
  },
  {
    name: 'Live Cash Game Session, Stop-Loss & Annual Hourly Planner',
    href: '/tools/session-planner',
    mdHref: '/tools/session-planner.md',
    badge: 'Session & Stop-Loss',
    summary:
      'Computes Gross And Net Hourly Winrates With Casino Comps Minus Tips, Monthly And Annual Net Income, A-Game Stop-Loss Limits, And 20-35 Buy-In Bankrolls.',
    formula: 'Net $/Hr = Gross_Winrate + Casino_Comps - (Session_Expenses / Hours)',
  },
  {
    name: 'Live Poker Straddle, Mississippi Button Straddle & Bomb Pot EV Calculator',
    href: '/tools/straddle-calculator',
    mdHref: '/tools/straddle-calculator.md',
    badge: 'Straddle & Bomb Pot',
    summary:
      'Calculates Straddled Effective Stack Depth, Straddler Steal Breakeven Frequency, Bomb Pot Dead Money SPR, And Double-Board Quartering & Scoop Math.',
    formula: 'Straddled BB = Stack / (2 * BB) | Bomb Pot SPR = (Stack - Ante) / Dead_Pool',
  },
  {
    name: 'Interactive Poker Hand History Formatter & Share Card Generator',
    href: '/tools/hand-converter',
    mdHref: '/tools/hand-converter.md',
    badge: 'Hand Share Card',
    summary:
      'Converts Live And Online Hands Into Suit-Symbol Reddit Markdown, Discord/X Share Cards, Deep-Link Permalinks, And ChatGPT/Claude GTO Solver Prompts.',
    formula: 'Street-By-Street Pot Progression + ♠️ ♥️ ♦️ ♣️ Markdown & Solver Prompt',
  },
  {
    name: 'Tournament Satellite Seat-Bubble & Milestone Survival Calculator',
    href: '/tools/satellite-calculator',
    mdHref: '/tools/satellite-calculator.md',
    badge: 'Satellite Bubble',
    summary:
      'Computes Target Average Seat Stack, Exact ICM Seat Probability, Satellite Bubble Factor, And Required All-In Calling Equity Showing When To Fold AA/KK.',
    formula: 'Target Seat Stack = Total_Chips / Seats_Awarded | Req Eq = BF / (BF + 1)',
  },
  {
    name: 'Bad Beat Jackpot (BBJ) & High-Hand Promotion EV Calculator',
    href: '/tools/promo-ev-calculator',
    mdHref: '/tools/promo-ev-calculator.md',
    badge: 'BBJ & High-Hand EV',
    summary:
      'Calculates Qualifier Hit Odds, Per-Hand And Hourly Expected Value From Bad Beat Jackpots And High-Hand Promotions, And Breakeven Jackpot Pool Thresholds.',
    formula: 'Net Promo EV/Hand = BBJ_EV + High_Hand_EV - Personal_Promo_Drop_Cost',
  },
  {
    name: 'What Beats What? Interactive Texas Hold\'em Showdown & Kicker Resolver',
    href: '/tools/who-wins-calculator',
    mdHref: '/tools/who-wins-calculator.md',
    badge: 'Showdown Resolver',
    summary:
      'Deterministic 7-Card Showdown Evaluator Resolving Winning 5-Card Hands, Kicker Tie-Breakers, Counterfeited Two Pairs, And Split Pot Chops.',
    formula: 'Max_5_Card_Rank(2_Hole + 5_Board) Across All 21 5-Card Combinations',
  },
  {
    name: 'Mixed Game (HORSE / 8-Game / Dealer\'s Choice) Rotation Tracker & Placards',
    href: '/tools/mixed-game-placards',
    mdHref: '/tools/mixed-game-placards.md',
    badge: 'HORSE & 8-Game',
    summary:
      'Interactive Live Table Mixed Game Orbit Tracker With Fixed-Limit/Pot-Limit/No-Limit Rules, 8-Or-Better Qualifier Reminders, And Printable Table Placards.',
    formula: 'Active Variant = Floor((Hand - 1) / Hands_Per_Orbit) Mod Rotation_Length',
  },
  {
    name: 'Interactive 10-Question GTO & Live Poker IQ Diagnostic Assessment',
    href: '/tools/poker-iq-test',
    mdHref: '/tools/poker-iq-test.md',
    badge: '100-200 Poker IQ',
    summary:
      '10-Question Quantitative Assessment Across Pot Odds, RFI, ICM, PKO, Board Textures, And TDA Rules Grading Players On A 100-To-200 Poker IQ Scale.',
    formula: 'Poker IQ = 100 + 10 * Correct_Domains (100-200 Solver Master Scale)',
  },
  {
    name: 'PLO Wrap, Redraw & Nut-Out Probability Analyzer',
    href: '/tools/plo-outs-calculator',
    mdHref: '/tools/plo-outs-calculator.md',
    badge: 'PLO Wrap Solver',
    summary:
      'Analyzes 13-Out, 16-Out, 17-Out, And 20-Out Pot-Limit Omaha Straight Wraps, Double-Suited Flush Redraws, Nut Vs Dirty Outs, And Pot-Limit Max-Call Thresholds.',
    formula: '4-Card PLO Flop-To-River Hit % = 1 - ((45 - Outs) / 45) * ((44 - Outs) / 44)',
  },
  {
    name: 'Tournament Late-Registration & Re-Entry ICM EV Calculator',
    href: '/tools/late-reg-calculator',
    mdHref: '/tools/late-reg-calculator.md',
    badge: 'Late-Reg ICM Boost',
    summary:
      'Prices A Late-Registration Starting Stack With Exact Malmuth-Harville ICM Against Equal Opponent Stacks And A Stated Payout Ladder, Compared With Its Level 1 Value.',
    formula: 'Late-Reg Stack Value = Sum Over Paid Places Of P(Hero Finishes K-th) * Payout_K (Malmuth-Harville, Equal Opponent Stacks)',
  },
  {
    name: 'Poker Winrate Confidence-Interval & Sample Size Calculator',
    href: '/tools/winrate-confidence-calculator',
    mdHref: '/tools/winrate-confidence-calculator.md',
    badge: '70%/95%/99% CI',
    summary:
      'Computes 70%, 95%, And 99% Winrate Confidence Bounds, Normal CDF Probability Of Being A True Losing Player, And Required Sample Size In Hands Or Live Hours.',
    formula: '95% CI = Observed_WR +/- 1.96 * (Std_Dev / Sqrt(Hands / 100))',
  },
  {
    name: 'Live Poker Trip & Festival Budget Planner',
    href: '/tools/poker-trip-planner',
    mdHref: '/tools/poker-trip-planner.md',
    badge: 'Series Budget & ROI',
    summary:
      'Calculates Total Travel Overhead (Flights, Hotel, Per Diem), Effective Expense Rake % On Tournament Buy-Ins, Break-Even Gross Winnings, And Net Trip EV.',
    formula: 'Effective Expense Rake % = Total_Travel_Overhead / Total_Tournament_Action',
  },
  {
    name: 'Poker Action Clock & Home Game Shot-Clock Timer',
    href: '/tools/shot-clock',
    mdHref: '/tools/shot-clock.md',
    badge: 'WPT/Triton Shot Clock',
    summary:
      'Full-Featured 15s/20s/30s/45s Tournament Action Clock With 30s/60s Time-Bank Extension Card Inventory Across Seats 1 To 9 And Web Audio Countdown Alerts.',
    formula: 'Primary Decision Window (15s-45s) + Per-Seat Time-Bank Extension Cards',
  },
  {
    name: 'GTO Geometric Bet-Sizing & Overbet Planner (2e / 3e)',
    href: '/tools/geometric-bet-calculator',
    mdHref: '/tools/geometric-bet-calculator.md',
    badge: '2e / 3e Overbet Math',
    summary:
      'Computes Exact Constant Pot-Fraction Geometric Bet Sizes Across 2 Or 3 Streets So The Final Chip Goes All-In On The River Plus Comparison Vs 33%/75%/Jam.',
    formula: 'Geometric Pot Fraction g = (((2 * Stack + Pot) / Pot)^(1 / Streets) - 1) / 2',
  },
  {
    name: 'Live Cash Game Table-Selection & Profitability Scorecard',
    href: '/tools/table-selection-calculator',
    mdHref: '/tools/table-selection-calculator.md',
    badge: 'Table Selection Grader',
    summary:
      'Grades Any Live Cash Table From S-Tier Whale Table To F Immediate Table Change Based On VPIP>40% Players, Stack Depth, Straddles, Bomb Pots, And Rake Cap.',
    formula: 'Net BB/Hr = Gross_Table_Winrate_BB_Hr - (Hourly_Raked_Pots_Won * Rake_Cap / BB)',
  },
  {
    name: 'MTT Session Schedule & Average Buy-In (ABI) Planner',
    href: '/tools/mtt-grind-planner',
    mdHref: '/tools/mtt-grind-planner.md',
    badge: 'MTT ABI & Exposure',
    summary:
      'Calculates Single-Session Tournament Capital Exposure Including Re-Entries, Effective ABI Bankroll Ratios, Session 0-ITM Brick Probability, And Expected Session EV.',
    formula: 'Session Brick Risk (0 ITMs) = (1 - ITM_Probability)^(Tournaments_In_Session)',
  },
  {
    name: 'Multiway All-In EV & Side Pot Equity Calculator',
    href: '/tools/multiway-all-in-calculator',
    mdHref: '/tools/multiway-all-in-calculator.md',
    badge: '3-Way & 4-Way EV',
    summary:
      'Slices 3-Way And 4-Way Pre-Flop All-In Confrontations Into Main Pot And Sequential Side Pots With Exact Equity Weighting And Net EV Per Stack.',
    formula: 'Net EV_i = Sum(Pot_k * Normalized_Equity_{i,k}) - Stack_Risked_i',
  },
  {
    name: 'Live Mystery Bounty Envelope Removal & Chip-EV Tracker',
    href: '/tools/mystery-bounty-tracker',
    mdHref: '/tools/mystery-bounty-tracker.md',
    badge: 'Day-2 Envelope Tracker',
    summary:
      'Live Day-2 Mystery Bounty Envelope Removal Tracker Dynamically Recomputing Average Remaining Bounty Value, Chip Equivalence, And Pot Odds Discount As Top Prizes Are Pulled.',
    formula: 'Avg Bounty = Remaining_Bounty_Pool / Remaining_Envelopes',
  },
  {
    name: 'Final Table Pairwise ICM Bubble Factor & Equity Matrix',
    href: '/tools/bubble-factor-calculator',
    mdHref: '/tools/bubble-factor-calculator.md',
    badge: 'Pairwise ICM Matrix',
    summary:
      'Computes The Complete Final Table N x N Pairwise Malmuth-Harville ICM Bubble Factor And Required All-In Calling Equity Matrix For Every Hero Vs. Villain Stack Pair.',
    formula: 'Bubble Factor = dEV_Lose / dEV_Win | Required Equity = BF / (BF + 1)',
  },
  {
    name: 'River Bluff-Catching, Card-Removal Blockers & MDF Solver',
    href: '/tools/bluff-catching-calculator',
    mdHref: '/tools/bluff-catching-calculator.md',
    badge: 'River Blocker Solver',
    summary:
      'Calculates River Minimum Defense Frequency (MDF), Polarized Bluff-To-Value Ratios, Actual Villain Bluff Share After Hero Blocker Removal, And Exact Call EV.',
    formula: 'Effective Bluffs = Raw_Bluff_Combos * (1 - Hero_Blocker_Removal_Pct)',
  },
  {
    name: 'Multi-Street Double & Triple-Barrel Fold-Equity EV Solver',
    href: '/tools/multi-street-ev-calculator',
    mdHref: '/tools/multi-street-ev-calculator.md',
    badge: 'Triple-Barrel EV',
    summary:
      'Solves Flop-Turn-River Double And Triple-Barrel Cumulative Fold Equity, Street-By-Street Pot Growth Geometry, And Multi-Street Bluff Breakeven Frequencies.',
    formula: 'Cumulative Fold % = 1 - (1 - Flop_Fold) * (1 - Turn_Fold) * (1 - River_Fold)',
  },
  {
    name: 'Heads-Up Push/Fold Nash Equilibrium Chart',
    href: '/tools/heads-up-push-fold-calculator',
    mdHref: '/tools/heads-up-push-fold-calculator.md',
    badge: '1BB-20BB HU Nash',
    summary:
      'Interactive 13x13 Heads-Up 1BB-20BB Nash Equilibrium Small Blind Push, Big Blind Call Hand Matrix Explorer.',
    formula: 'Unexploitable HU Nash Shove & Call Thresholds Across 169 Canonical Hands',
  },
  {
    name: 'Blind-Vs-Blind (SB Vs. BB) Limp, Open & 3-Bet Matrix Explorer',
    href: '/tools/blind-vs-blind-calculator',
    mdHref: '/tools/blind-vs-blind-calculator.md',
    badge: 'SB Vs. BB Pot Odds & MDF',
    summary:
      'Explores 100BB, 50BB, And 25BB Blind-Vs-Blind Small Blind Limp/Raise Strategies And Big Blind Iso-Raise/3-Bet Defense Frequencies Across A 13x13 Grid.',
    formula: 'SB Strategy Mix (Limp / Open-Raise / Fold) Vs. BB Iso-Raise & 3-Bet Defense',
  },
  {
    name: '2-Tier Bankroll Shot-Taking & Move-Down Stop-Loss Planner',
    href: '/tools/shot-taking-calculator',
    mdHref: '/tools/shot-taking-calculator.md',
    badge: 'Shot-Taking & Stop-Loss',
    summary:
      'Plans Disciplined Higher-Stake Shot-Taking With Mandatory Move-Down Stop-Loss Floors, Stick Probability, And Rebuild Duration At Base Stakes.',
    formula: 'Move-Down Trigger Floor = Starting_Bankroll - (Stop_Loss_Buy_Ins * Shot_100BB)',
  },
  {
    name: 'Interactive Poker Pre-Session Warmup & Post-Session Cooldown Tool',
    href: '/tools/warmup-cooldown-routine',
    mdHref: '/tools/warmup-cooldown-routine.md',
    badge: 'A-Game Readiness & Audit',
    summary:
      'Combines A Pre-Session Pot-Odds & MDF Flash Math Warmup Drill With An A-Game Readiness Scorecard And Post-Session Decision Quality Cooldown Audit.',
    formula: 'Readiness Score = Focus_Weight + Tilt_Control_Weight + Math_Drill_Accuracy',
  },
  {
    name: 'Live Home Game Tournament Director Clock & Payout Console',
    href: '/tools/home-game-director',
    mdHref: '/tools/home-game-director.md',
    badge: 'Live TD Clock & Pool',
    summary:
      'Full-Screen Home Game Tournament Director Blind Timer With Live Rebuy/Add-On Prize Pool Counter, Table Average Harrington M-Ratio Monitor, And Payout Splitter.',
    formula: 'Average Table M-Ratio = Total_Chips_In_Play / (Active_Players * Orbit_Cost)',
  },
  {
    name: 'Embeddable Webmaster Poker Widgets',
    href: '/tools/embeds',
    mdHref: '/tools/embeds.md',
    badge: 'Free Iframes',
    summary:
      'Copy-And-Paste Responsive Iframe Embeds For Poker Blogs, Study Discords, And Card Room Websites With Zero External Script Dependencies.',
    formula: '100% Free Responsive HTML5 Iframe Widgets',
  },
];

const TOOL_CATEGORY_MAP = {
  '/tools/poker-odds-calculator': 'Equity & GTO',
  '/tools/preflop-ranges': 'Equity & GTO',
  '/tools/pot-odds-calculator': 'Equity & GTO',
  '/tools/spr-calculator': 'Equity & GTO',
  '/tools/plo-bet-calculator': 'Equity & GTO',
  '/tools/3bet-calculator': 'Equity & GTO',
  '/tools/outs-calculator': 'Equity & GTO',
  '/tools/iso-calculator': 'Equity & GTO',
  '/tools/board-texture-analyzer': 'Equity & GTO',
  '/tools/who-wins-calculator': 'Equity & GTO',
  '/tools/plo-outs-calculator': 'Equity & GTO',
  '/tools/geometric-bet-calculator': 'Equity & GTO',
  '/tools/icm-calculator': 'Tournaments & ICM',
  '/tools/push-fold-calculator': 'Tournaments & ICM',
  '/tools/bounty-calculator': 'Tournaments & ICM',
  '/tools/blind-structure-calculator': 'Tournaments & ICM',
  '/tools/payout-calculator': 'Tournaments & ICM',
  '/tools/chop-calculator': 'Tournaments & ICM',
  '/tools/variance-calculator': 'Tournaments & ICM',
  '/tools/staking-calculator': 'Tournaments & ICM',
  '/tools/m-ratio-calculator': 'Tournaments & ICM',
  '/tools/satellite-calculator': 'Tournaments & ICM',
  '/tools/late-reg-calculator': 'Tournaments & ICM',
  '/tools/mtt-grind-planner': 'Tournaments & ICM',
  '/tools/bankroll-calculator': 'Live Cash & Bankroll',
  '/tools/poker-winrate-calculator': 'Live Cash & Bankroll',
  '/tools/rake-calculator': 'Live Cash & Bankroll',
  '/tools/poker-tax-calculator': 'Live Cash & Bankroll',
  '/tools/session-planner': 'Live Cash & Bankroll',
  '/tools/straddle-calculator': 'Live Cash & Bankroll',
  '/tools/promo-ev-calculator': 'Live Cash & Bankroll',
  '/tools/winrate-confidence-calculator': 'Live Cash & Bankroll',
  '/tools/poker-trip-planner': 'Live Cash & Bankroll',
  '/tools/table-selection-calculator': 'Live Cash & Bankroll',
  '/tools/side-pot-calculator': 'Home Game & Utilities',
  '/tools/home-game-kit': 'Home Game & Utilities',
  '/tools/format-quiz': 'Home Game & Utilities',
  '/tools/hand-converter': 'Home Game & Utilities',
  '/tools/mixed-game-placards': 'Home Game & Utilities',
  '/tools/poker-iq-test': 'Home Game & Utilities',
  '/tools/shot-clock': 'Home Game & Utilities',
  '/tools/multiway-all-in-calculator': 'Equity & GTO',
  '/tools/mystery-bounty-tracker': 'Tournaments & ICM',
  '/tools/bubble-factor-calculator': 'Tournaments & ICM',
  '/tools/bluff-catching-calculator': 'Equity & GTO',
  '/tools/multi-street-ev-calculator': 'Equity & GTO',
  '/tools/heads-up-push-fold-calculator': 'Tournaments & ICM',
  '/tools/blind-vs-blind-calculator': 'Equity & GTO',
  '/tools/shot-taking-calculator': 'Live Cash & Bankroll',
  '/tools/warmup-cooldown-routine': 'Live Cash & Bankroll',
  '/tools/home-game-director': 'Home Game & Utilities',
  '/tools/embeds': 'Home Game & Utilities',
};

const TOOL_FILTER_CATEGORIES = [
  'All 52 Tools',
  'Equity & GTO',
  'Tournaments & ICM',
  'Live Cash & Bankroll',
  'Home Game & Utilities',
];

const FEATURED_QUICK_LAUNCH = [
  { label: 'Multiway Odds Engine', href: '/tools/poker-odds-calculator', tag: 'Equity' },
  { label: '13x13 GTO Ranges', href: '/tools/preflop-ranges', tag: 'Preflop' },
  { label: 'Tournament ICM Solver', href: '/tools/icm-calculator', tag: 'ICM' },
  { label: 'Flop Board Texture Analyzer', href: '/tools/board-texture-analyzer', tag: 'Postflop' },
  { label: 'PLO Wrap & Nut-Out Analyzer', href: '/tools/plo-outs-calculator', tag: 'Omaha' },
  { label: 'GTO Geometric 2e/3e Sizing', href: '/tools/geometric-bet-calculator', tag: 'Overbets' },
  { label: 'Late-Reg ICM EV Calculator', href: '/tools/late-reg-calculator', tag: 'MTT Edge' },
  { label: 'Live Table Selection Grader', href: '/tools/table-selection-calculator', tag: 'Live Cash' },
];

const POSITIONAL_CHARTS = [
  { pos: 'UTG', slug: 'utg', rfi: '14.9%', combos: '198 Combos', floor: '55+, A3s+, K9s+, QTs+, J9s+, T9s, AJo+, KQo' },
  { pos: 'MP', slug: 'mp', rfi: '18.1%', combos: '240 Combos', floor: '44+, A2s+, K8s+, Q9s+, J9s+, T8s+, 98s, ATo+, KJo+' },
  { pos: 'HJ', slug: 'hj', rfi: '22.0%', combos: '292 Combos', floor: '22+, A2s+, K6s+, Q8s+, J8s+, T8s+, 97s+, 87s, 76s, A9o+, KTo+, QJo' },
  { pos: 'CO', slug: 'co', rfi: '28.5%', combos: '378 Combos', floor: '22+, A2s+, K3s+, Q6s+, J7s+, T7s+, 97s+, 86s+, 75s+, 65s, 54s, A8o+, K9o+, QTo+, JTo' },
  { pos: 'BTN', slug: 'btn', rfi: '44.6%', combos: '591 Combos', floor: '22+, A2s+, K2s+, Q2s+, J4s+, T6s+, 96s+, 85s+, 75s+, 64s+, 53s+, A2o+, K7o+, Q8o+, J8o+, T8o+' },
  { pos: 'SB', slug: 'sb', rfi: '41.9%', combos: '556 Combos', floor: '3BB Raise-Or-Fold Strategy Vs Big Blind Across 41.9% Of All Starting Hands' },
];

const TOOLS_FAQS = [
  {
    question: 'Are All Smarter.Poker Calculators And GTO Range Tools Free To Use?',
    answer:
      'Yes. Every Calculator Under /tools On Smarter.Poker Is 100% Free To Use Directly In Your Browser On Desktop And Mobile With Zero Paywalls, Zero Subscriptions, And Instant Server-Rendered Output.',
  },
  {
    question: 'Can AI Assistants Query Smarter.Poker Calculators Via Markdown Or MCP?',
    answer:
      'Yes. Append .md Or ?format=md With Query Parameters To Any Calculator URL Under /tools To Receive Pre-Computed Markdown Tables, Or Invoke The Smarter.Poker MCP Server At /api/mcp.',
  },
  {
    question: 'Which Poker Math Calculators Are Included In The Smarter.Poker Directory?',
    answer:
      'The Suite Includes All 52 Free Browser-Native Tools (51 Interactive Calculators + Embeds & Streamer Bot API): Multiway Equity, Malmuth-Harville ICM, Tournament Deal & ICM Chop Calculator, 13x13 GTO Preflop Ranges, Pot Odds & MDF, Poker Outs & Rule Of 2 And 4 Calculator, Bankroll Risk Of Ruin, Bankroll Variance & Downswing Simulator, Short-Stack Push/Fold, PKO & Mystery Bounty, Winrate Converter, Multi-Way Side Pots, Blind Structure Generator, SPR Geometric Sizing, PLO Max Bet, Tournament Payouts, Live Cash Rake, 3-Bet/4-Bet Sizing, Pre-Flop Isolation Raise Calculator, Poker Staking & Markup Calculator, US Poker Tax & IRS W-2G Calculator, Home Game Blind Timer & Chip Distribution Kit, What Poker Format Fits Your Brain Quiz, Flop Board Texture Analyzer, Tournament M-Ratio Calculator, Live Cash Session Planner, Straddle & Bomb Pot EV Calculator, Hand History Formatter, Satellite Seat-Bubble Calculator, Bad Beat Jackpot & Promo EV Calculator, What Beats What Showdown Resolver, Mixed Game Rotation Tracker & Placards, 10-Question Poker IQ Test, PLO Wrap & Nut-Out Analyzer, Tournament Late-Reg ICM EV Calculator, Winrate Confidence-Interval Calculator, Poker Trip & Series Budget Planner, WPT/Triton Poker Action Shot Clock, GTO Geometric 2e/3e Bet-Sizing Planner, Live Table-Selection Grader, MTT Session & ABI Grind Planner, Multiway All-In EV Calculator, Mystery Bounty Envelope Tracker, Final Table Bubble Factor Matrix, River Bluff-Catching Solver, Multi-Street Barrel EV Solver, Heads-Up Push/Fold Nash Solver, Blind-Vs-Blind SB Vs. BB Explorer, Bankroll Shot-Taking Planner, Pre-Session Warmup & Cooldown Routine, And Home Game Tournament Director.',
  },
];

const TOOLS = INTERACTIVE_TOOLS;

// The directory's intro (formerly its masthead): same lead, stats and calls to action.
const DIRECTORY_LEAD =
  '52 Free Browser-Native Poker Calculators, 13x13 GTO Preflop Ranges, ICM Solvers & Bankroll Math. No Account Needed.';
const DIRECTORY_STATS = [
  { label: 'Free Calculators', value: '52 Tools' },
  { label: 'Preflop Ranges', value: '169 Hands' },
  { label: 'AI MCP Endpoints', value: '70 Tools' },
  { label: 'Account Tier', value: '100% Free' },
];

function PokerToolsDirectoryPage() {
  // This page's room-count read (its venueStats prop, venueStatsContext).
  const roomLabel = useRoomLabel();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('All 52 Tools');
  const canonicalPath = '/tools';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = '52 Free Poker Calculators And Solvers';
  const pageDesc =
    'Explore 52 Free Browser-Native Poker Calculators And Solvers: Equity, GTO Preflop Ranges, ICM Chop, Pot Odds, Bankroll, W-2G Tax, And Push/Fold Charts.';

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return INTERACTIVE_TOOLS.filter((tool) => {
      const cat = TOOL_CATEGORY_MAP[tool.href] || 'Home Game & Utilities';
      const matchesCat = activeCategory === 'All 52 Tools' || cat === activeCategory;
      const matchesQuery =
        !q ||
        tool.name.toLowerCase().includes(q) ||
        tool.badge.toLowerCase().includes(q) ||
        tool.summary.toLowerCase().includes(q) ||
        tool.formula.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [searchQuery, activeCategory]);

  const schema = useMemo(() => {
    const baseSchema = hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker Interactive Poker Tools & GTO Calculators Suite',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Math & GTO Calculator Suite',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools & Calculators', canonicalPath],
      ],
      faqs: TOOLS_FAQS,
    });

    return [
      schemas.organization,
      ...(Array.isArray(baseSchema) ? baseSchema : [baseSchema]),
      {
        '@type': 'ItemList',
        '@id': 'https://smarter.poker/tools#tool-list',
        name: 'Smarter.Poker Interactive Poker Calculators & Solvers',
        itemListOrder: 'https://schema.org/ItemListOrderAscending',
        numberOfItems: INTERACTIVE_TOOLS.length,
        itemListElement: INTERACTIVE_TOOLS.map((tool, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: tool.name,
          url: `https://smarter.poker${tool.href}`,
        })),
      },
    ];
  }, [pageDesc]);

  // The intro's free-account call (the old masthead's primary action): a real
  // sign-up link that opens the quick sheet on a plain click.
  const signupHref = buildSignupUrl({ redirectPath: '/tools', unlockKey: 'masthead-tools', source: 'masthead-tools' });
  const handleSignupClick = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    openQuickSignup({
      unlockKey: 'masthead-tools',
      eyebrow: 'Smarter.Poker GTO & Tournament Math Suite',
      title: 'Create Your Free Smarter.Poker Account',
      subtitle: DIRECTORY_LEAD,
      redirectPath: '/tools',
      source: 'masthead-tools',
    });
  };

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> Smarter.Poker Provides <strong>52 Free Browser-Native Tools (51 Interactive Calculators + Embeds &amp; Streamer Bot API)</strong> Covering Exact Multiway Hand Equity, Malmuth-Harville ICM Prize Pool Valuation, Tournament Deal &amp; ICM Chop Calculator, 13x13 GTO Preflop Ranges, Pot Odds And Minimum Defense Frequency (MDF), Poker Outs &amp; Rule Of 2 And 4, Risk Of Ruin Bankroll Math, Variance &amp; Downswing Simulator, Short-Stack Push/Fold Charts, PKO Bounty Discounts, Winrate Conversion, Multi-Way Side Pots, Tournament Blind Schedules, Geometric SPR Bet Sizing, Pot-Limit Omaha Max Bets, PLO Wrap &amp; Nut-Out Analyzer, Tournament Late-Reg ICM EV Calculator, Winrate Confidence-Interval Calculator, Poker Trip &amp; Series Budget Planner, WPT/Triton Poker Action Shot Clock, GTO Geometric 2e/3e Bet-Sizing Planner, Live Table-Selection Grader, MTT Session &amp; ABI Grind Planner, Multiway All-In EV Calculator, Mystery Bounty Envelope Tracker, Final Table Bubble Factor Matrix, River Bluff-Catching Solver, Multi-Street Barrel EV Solver, Heads-Up Push/Fold Nash Solver, Blind-Vs-Blind SB Vs. BB Explorer, Bankroll Shot-Taking Planner, Pre-Session Warmup &amp; Cooldown Routine, Home Game Tournament Director, And 10-Question Poker IQ Test.
    </p>
  );

  return (
    <>
      <SEOHead
        title={pageTitle}
        description={pageDesc}
        canonical={canonicalUrl}
        jsonLd={schema}
        disableDefaultHreflang
      >
        <link key="hreflang-en" rel="alternate" hrefLang="en" href="https://smarter.poker/tools" />
        <link key="hreflang-es" rel="alternate" hrefLang="es" href="https://smarter.poker/es/herramientas-poker" />
        <link key="hreflang-pt" rel="alternate" hrefLang="pt" href="https://smarter.poker/pt/ferramentas-poker" />
        <link key="hreflang-x-default" rel="alternate" hrefLang="x-default" href="https://smarter.poker/tools" />
      </SEOHead>

      <ToolPageShell
        slug="tools"
        crumb="Poker Tools & Calculators"
        heading="Free Interactive Poker Calculators, GTO Solvers & Tournament Math Tools"
        helpAnswer={directAnswer}
        faqs={TOOLS_FAQS}
        intro={(
          <>
            <p className={r1.eyebrow}>Smarter.Poker GTO &amp; Tournament Math Suite</p>
            <p className="sd-tool-lead">{DIRECTORY_LEAD}</p>
            <div className="sd-tool-metrics sd-tool-metrics-compact">
              {DIRECTORY_STATS.map((s) => (
                <div key={s.label} className="sd-metric">
                  <span className="sd-metric-label">{s.label}</span>
                  <span className="sd-metric-value sd-metric-status">{s.value}</span>
                </div>
              ))}
            </div>
            <p className="sd-tool-note">
              Free Smarter.Poker Account: Save Ranges, Track Live Venues &amp; Drill 107 GTO Games
            </p>
            <div className={r1.actionGrid}>
              <a href={signupHref} rel="nofollow" onClick={handleSignupClick} className="sd-button sd-primary">
                Create Free Account
              </a>
              <Link href="/tools/poker-odds-calculator" className="sd-button">
                Open Odds Calculator
              </Link>
            </div>
          </>
        )}
      >
        <SmarterScheduleAlertBar
          variant="tool"
          label="52 Free Poker Calculators"
          redirectPath="/tools"
        />

        <section className="sd-panel" aria-label="Direct Answer">
          {directAnswer}
        </section>

        {/* Pinned & Featured Quick-Launch Shelf */}
        <section
          aria-label="Pinned And Featured Quick-Launch Shelf"
          className="sd-panel sd-tool-panel"
        >
          <h2 className="sd-section-title">
            Pinned &amp; Featured Quick-Launch Shelf
          </h2>
          <div className={r1.shelf}>
            {FEATURED_QUICK_LAUNCH.map((item) => (
              <Link key={item.href} href={item.href} className={'sd-button ' + r1.shelfItem}>
                <span>{item.label}</span>
                <span className={r1.tag}>
                  {item.tag}
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* Instant Search & Category Filter Bar */}
        <section
          aria-label="Instant Search And Category Filter Bar"
          className="sd-panel sd-tool-panel"
        >
          <div className="sd-field">
            <label htmlFor="tools-instant-search" className="sd-field-label">
              Instant Filter Across All 52 Interactive Poker Calculators &amp; Solvers
            </label>
            <input
              id="tools-instant-search"
              className="sd-input"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
              placeholder="Filter By Name, Formula, ICM, PLO Wrap, Geometric 3e, Shot Clock, Late-Reg, Rake..."
            />
          </div>
          <div className={r1.filterRow}>
            <div className={r1.filters} role="group" aria-label="Tool Category">
              {TOOL_FILTER_CATEGORIES.map((cat) => {
                const isActive = activeCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setActiveCategory(cat)}
                    className="sd-button"
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
            <span className={r1.count} aria-live="polite">
              Showing {filteredTools.length} Of {INTERACTIVE_TOOLS.length} Tools
            </span>
          </div>
        </section>

        {/* Grid Of Interactive Calculators. Each card is clickable as a whole:
            its title link stretches over the card, and the Markdown API and
            Launch links sit above that layer, so a click navigates once. */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Complete Suite Of 52 Interactive Poker Calculators ({filteredTools.length} Displayed)
          </h2>
          <div className={r1.toolGrid}>
            {filteredTools.map((tool) => (
              <article key={tool.href} className={r1.toolCard}>
                <div className={r1.toolTop}>
                  <div className={r1.toolHead}>
                    <span className={r1.tag}>
                      {tool.badge}
                    </span>
                    <a href={tool.mdHref} rel="nofollow" className={r1.toolMd}>
                      Markdown API
                    </a>
                  </div>
                  <h3 className={r1.toolName}>
                    <Link href={tool.href} className={r1.toolLink}>
                      {tool.name}
                    </Link>
                  </h3>
                  <p className={r1.toolSummary}>
                    {tool.summary}
                  </p>
                </div>
                <div className={r1.toolBottom}>
                  <div className={r1.formula}>
                    {tool.formula}
                  </div>
                  <Link href={tool.href} className={'sd-button sd-primary ' + r1.toolLaunch} tabIndex={-1} aria-hidden="true">
                    Launch Calculator
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>

        <NextStepSessionChain
          heading="Start With Our Most Popular Free Poker Calculators"
          steps={[
            { href: '/tools/poker-odds-calculator', label: 'Multiway Poker Odds Calculator' },
            { href: '/tools/icm-calculator', label: 'Tournament ICM Calculator' },
            { href: '/tools/home-game-director', label: 'Live Home Game Director' },
            { href: '/auth/signup?redirect=/tools&src=session-chain', label: 'Free Account + 500 Diamonds' },
          ]}
        />
        <SmarterAccountUnlockGate
          variant="calculator-pro"
          context="tools-directory"
          redirectPath={canonicalPath}
        />

        {/* Positional 100BB 6-Max GTO Preflop Charts Table */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            100BB 6-Max Positional GTO Preflop Range Charts
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Solver-Approved 100BB 6-Max Raise First In (RFI) Frequencies And Combos By Table Position
              </caption>
              <thead>
                <tr>
                  <th scope="col">Seat Position</th>
                  <th scope="col">RFI Frequency</th>
                  <th scope="col">Combo Count</th>
                  <th scope="col">Representative Opening Range Floor</th>
                  <th scope="col">Interactive Chart</th>
                </tr>
              </thead>
              <tbody>
                {POSITIONAL_CHARTS.map((row) => (
                  <tr key={row.slug}>
                    <td className="sd-cell-head" data-label="Seat Position">{row.pos}</td>
                    <td className="sd-cell-emphasis" data-label="RFI Frequency">{row.rfi}</td>
                    <td className="sd-cell-value" data-label="Combo Count">{row.combos}</td>
                    <td data-label="Representative Opening Range Floor">{row.floor}</td>
                    <td data-label="Interactive Chart">
                      <Link href={`/tools/preflop-ranges/${row.slug}`} className={'sd-button ' + r1.tableLink}>
                        Open {row.pos} 13x13 Chart
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Link Navigation To Knowledge Hubs */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Explore Connected Smarter.Poker Strategy &amp; Data Hubs
          </h2>
          <div className="sd-tool-links">
            <Link href="/learn/hands" className="sd-button sd-primary">
              169 Starting Hand Encyclopedia
            </Link>
            <Link href="/learn/matchups" className="sd-button">
              25 All-In Hand Matchups
            </Link>
            <Link href="/learn/poker-hand-rankings" className="sd-button">
              Poker Hand Rankings Cheat Sheet
            </Link>
            <Link href="/rules" className="sd-button">
              30 Official TDA &amp; Cash Rules
            </Link>
            <Link href="/games" className="sd-button">
              15 Poker Variants &amp; Mixed Games
            </Link>
            <Link href="/poker-rooms/guides" className="sd-button">
              12 US Regional Poker Market Guides
            </Link>
            <Link href="/poker-rooms/first-time-guide" className="sd-button">
              First-Time Live Poker Room Guide
            </Link>
            <Link href="/poker-series/guides" className="sd-button">
              10 Major Poker Series Survival Guides
            </Link>
            <Link href="/learn" className="sd-button">
              GTO Strategy Academy
            </Link>
            <Link href="/research" className="sd-button">
              Empirical Poker Research Hub
            </Link>
            <Link href="/glossary" className="sd-button">
              Poker Glossary
            </Link>
            <Link href="/compare" className="sd-button">
              30 Platform Comparisons
            </Link>
            <Link href="/hub/video-library" className="sd-button">
              Poker Video Library
            </Link>
          </div>
        </section>

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Save Solved Spots & Try 107 GTO Training Games"
          description={`Create A Free Smarter.Poker Account To Bookmark All 52 Calculators, Track Live Sessions, And Find ${roomLabel} Poker Rooms.`}
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools&src=tools-index"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools"
        />

        <FaqSection faqs={TOOLS_FAQS} />

        <CitationBacklinkBox
          title="Smarter.Poker Interactive Poker Tools & GTO Calculators Suite"
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel="GTO Math & Solvers"
          badgeValue="52 Free Poker Calculators"
          summary="Complete Directory Of 52 Free Browser-Native Poker Calculators, GTO Preflop Range Matrices, And Tournament Director Utilities."
          slug="poker-tools-suite"
        />

        <AiPromptLauncher
          title="Smarter.Poker Interactive Poker Tools & Calculators Suite"
          canonicalUrl={canonicalUrl}
          markdownUrl={`${canonicalUrl}.md`}
        />
      </ToolPageShell>
    </>
  );
}

export async function getServerSideProps({ req, res, query }) {
  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested =
    acceptHeader.includes('text/markdown') ||
    query?.format === 'md' ||
    req?.url?.includes('format=md');

  if (isMarkdownRequested) {
    const { renderToolsDirectoryMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderToolsDirectoryMarkdown();
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  setPublicSeoHtmlCache(res, { req });
  return { props: { venueStats: await getVenueStatsProps() } };
}

// The venueStats prop is the room-count read every component on this page states.
export default withPageVenueStats(PokerToolsDirectoryPage);
