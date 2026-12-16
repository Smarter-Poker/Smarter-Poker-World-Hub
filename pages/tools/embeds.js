import React, { useState } from 'react';
import Link from 'next/link';
import Head from 'next/head';
import { useRouter } from 'next/router';
import SEOHead, { schemas } from '../../src/components/seo/SEOHead';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { DEAD_TOOL_REPLACEMENTS } from '../../src/lib/seo/backlinkCatalog.mjs';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import SmarterScheduleEmbedBox from '../../src/components/seo/SmarterScheduleEmbedBox';
import { Code, Copy, Check, ExternalLink, ShieldCheck, Zap } from 'lucide-react';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { useRoomLabel, useWithVenueStats, withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';
import { currentRoomLabel } from '../../src/lib/venueClaims.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { trackSeoFunnelEvent } from '../../src/lib/seo/seoFunnelTelemetry';

const WIDGETS = [
  {
    id: 'odds-calculator',
    title: 'Multiway Poker Odds Calculator',
    description: 'Real-time Texas Hold\'em equity calculator supporting 2 to 10 players, exact card pickers, dead cards, and instant simulation.',
    embedUrl: 'https://smarter.poker/tools/poker-odds-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/poker-odds-calculator',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Free Poker Odds Calculator',
  },
  {
    id: 'icm-calculator',
    title: 'Tournament ICM Calculator',
    description: 'Malmuth-Harville mathematical model converting tournament chip stacks to real dollar equity values for final table and bubble decisions.',
    embedUrl: 'https://smarter.poker/tools/icm-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/icm-calculator',
    height: 720,
    width: '100%',
    creditAnchor: 'Smarter.Poker Tournament ICM Calculator',
  },
  {
    id: 'preflop-ranges',
    title: 'GTO Preflop Range Matrix Hub',
    description: 'Interactive 13x13 preflop starting hand chart covering all 169 combinations and 1,326 combos across 6-max positions.',
    embedUrl: 'https://smarter.poker/tools/preflop-ranges?embed=true',
    landerUrl: 'https://smarter.poker/tools/preflop-ranges',
    height: 820,
    width: '100%',
    creditAnchor: 'Smarter.Poker GTO Preflop Ranges',
  },
  {
    id: 'pot-odds-calculator',
    title: 'Pot Odds, Implied Odds & MDF Calculator',
    description: 'Instant pot odds, break-even equity percentage, minimum defense frequency (MDF), and outs-to-equity calculator for cash games and tournaments.',
    embedUrl: 'https://smarter.poker/tools/pot-odds-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/pot-odds-calculator',
    height: 740,
    width: '100%',
    creditAnchor: 'Smarter.Poker Pot Odds & MDF Calculator',
  },
  {
    id: 'push-fold-calculator',
    title: 'Short-Stack Push/Fold Nash Equilibrium Chart',
    description: 'Interactive 3BB to 20BB short-stack tournament push/fold Nash equilibrium solver chart across every table position with ante adjustments.',
    embedUrl: 'https://smarter.poker/tools/push-fold-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/push-fold-calculator',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Push/Fold Nash Chart',
  },
  {
    id: 'bankroll-calculator',
    title: 'Poker Bankroll & Risk Of Ruin Calculator',
    description: 'Variance simulator and Risk of Ruin (RoR) calculator computing required buy-ins from BB/100 winrate and standard deviation.',
    embedUrl: 'https://smarter.poker/tools/bankroll-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/bankroll-calculator',
    height: 720,
    width: '100%',
    creditAnchor: 'Smarter.Poker Bankroll & Risk Of Ruin Calculator',
  },
  {
    id: 'bounty-calculator',
    title: 'PKO & Mystery Bounty Chip Equity Calculator',
    description: 'Progressive Knockout (PKO) and Mystery Bounty chip conversion and calling-equity adjustment calculator using bounty power factors.',
    embedUrl: 'https://smarter.poker/tools/bounty-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/bounty-calculator',
    height: 740,
    width: '100%',
    creditAnchor: 'Smarter.Poker PKO & Mystery Bounty Calculator',
  },
  {
    id: 'poker-winrate-calculator',
    title: 'Poker Winrate (BB/100 To $/Hr) & Volume Calculator',
    description: 'Converts online BB/100 and live hourly winrates into projected monthly and annual earnings with confidence intervals.',
    embedUrl: 'https://smarter.poker/tools/poker-winrate-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/poker-winrate-calculator',
    height: 720,
    width: '100%',
    creditAnchor: 'Smarter.Poker Winrate & Hourly Earnings Calculator',
  },
  {
    id: 'side-pot-calculator',
    title: 'Multi-Way All-In Main & Side Pot Calculator',
    description: 'Slices multi-way all-in confrontations for up to 9 players into exact main pot and sequential side pots with dead money and uncalled bet returns.',
    embedUrl: 'https://smarter.poker/tools/side-pot-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/side-pot-calculator',
    height: 760,
    width: '100%',
    creditAnchor: 'Smarter.Poker Multi-Way Side Pot Calculator',
  },
  {
    id: 'blind-structure-calculator',
    title: 'Tournament Blind Structure & Chip Distribution Generator',
    description: 'Generates TDA-compliant home game and club tournament blind schedules, big blind ante progressions, color-up levels, and starting chip counts.',
    embedUrl: 'https://smarter.poker/tools/blind-structure-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/blind-structure-calculator',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Tournament Blind Structure Generator',
  },
  {
    id: 'spr-calculator',
    title: 'Stack-To-Pot Ratio (SPR) & Geometric Bet Sizing Calculator',
    description: 'Calculates effective Stack-To-Pot Ratio (SPR), commitment zones, and exact 1-street, 2-street, and 3-street geometric bet sizing percentages.',
    embedUrl: 'https://smarter.poker/tools/spr-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/spr-calculator',
    height: 740,
    width: '100%',
    creditAnchor: 'Smarter.Poker SPR & Geometric Sizing Calculator',
  },
  {
    id: 'plo-bet-calculator',
    title: 'Pot-Limit Omaha (PLO) Max Bet & Bomb Pot Calculator',
    description: 'Calculates exact Pot-Limit Omaha maximum bet and raise sizes using the 3x plus trail formula and solves double-board bomb pot split equity.',
    embedUrl: 'https://smarter.poker/tools/plo-bet-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/plo-bet-calculator',
    height: 760,
    width: '100%',
    creditAnchor: 'Smarter.Poker PLO Max Bet & Bomb Pot Calculator',
  },
  {
    id: 'payout-calculator',
    title: 'Tournament Payout & Prize Pool Distribution Calculator',
    description: 'Generates TDA-compliant tournament prize pool payouts across Top 10%, Top 15%, Top 20%, and Winner-Take-All structures with ICM bubble factors.',
    embedUrl: 'https://smarter.poker/tools/payout-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/payout-calculator',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Tournament Payout Calculator',
  },
  {
    id: 'rake-calculator',
    title: 'Live Cash Game Rake & Time-Charge Calculator',
    description: 'Compares casino percentage pot drop rake plus jackpot drops against timed seat collection in $/Hr, BB/100 drag, and 1,000-hour annual cost.',
    embedUrl: 'https://smarter.poker/tools/rake-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/rake-calculator',
    height: 760,
    width: '100%',
    creditAnchor: 'Smarter.Poker Live Cash Rake Calculator',
  },
  {
    id: '3bet-calculator',
    title: 'GTO Preflop 3-Bet, Squeeze, 4-Bet & MDF Calculator',
    description: 'Calculates solver-approved In-Position and Out-Of-Position 3-bet, multiway squeeze, and 4-bet sizing in big blinds with villain MDF.',
    embedUrl: 'https://smarter.poker/tools/3bet-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/3bet-calculator',
    height: 740,
    width: '100%',
    creditAnchor: 'Smarter.Poker GTO 3-Bet & 4-Bet Calculator',
  },
  {
    id: 'chop-calculator',
    title: 'Final Table Deal & ICM Chop Calculator',
    description: 'Compares exact Malmuth-Harville ICM chop, linear chip chop, and hybrid save-amount final table deal payouts side by side.',
    embedUrl: 'https://smarter.poker/tools/chop-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/chop-calculator',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Final Table ICM Chop Calculator',
  },
  {
    id: 'variance-calculator',
    title: 'Poker Variance & Downswing Simulator',
    description: 'Calculates 1-SD, 2-SD, and 3-SD winrate confidence intervals, probability of loss, and expected downswing thresholds across any hand sample.',
    embedUrl: 'https://smarter.poker/tools/variance-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/variance-calculator',
    height: 760,
    width: '100%',
    creditAnchor: 'Smarter.Poker Variance & Downswing Simulator',
  },
  {
    id: 'outs-calculator',
    title: 'Poker Outs & Draw Probability Calculator',
    description: 'Computes exact hypergeometric turn, river, and combined flop-to-river draw equity, Rule of 4 and 2 error, and minimum implied odds.',
    embedUrl: 'https://smarter.poker/tools/outs-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/outs-calculator',
    height: 740,
    width: '100%',
    creditAnchor: 'Smarter.Poker Outs & Draw Probability Calculator',
  },
  {
    id: 'poker-tax-calculator',
    title: 'US Poker Tax & Form W-2G Calculator',
    description: 'Estimates US federal poker taxes, IRS Form W-2G $5,000 net tournament triggers, and Schedule A vs Schedule C session deductions.',
    embedUrl: 'https://smarter.poker/tools/poker-tax-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/poker-tax-calculator',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker US Poker Tax & Form W-2G Calculator',
  },
  {
    id: 'staking-calculator',
    title: 'Poker Staking & Markup Split Calculator',
    description: 'Calculates tournament staking markup, investor share cost, package EV breakeven ROI, and post-series payout splits.',
    embedUrl: 'https://smarter.poker/tools/staking-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/staking-calculator',
    height: 760,
    width: '100%',
    creditAnchor: 'Smarter.Poker Staking & Markup Calculator',
  },
  {
    id: 'iso-calculator',
    title: 'Pre-Flop Isolation Raise Sizing Calculator',
    description: 'Calculates optimal pre-flop isolation raise sizing against live and online limpers based on position, stack depth, and resulting flop SPR.',
    embedUrl: 'https://smarter.poker/tools/iso-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/iso-calculator',
    height: 740,
    width: '100%',
    creditAnchor: 'Smarter.Poker Pre-Flop Isolation Raise Calculator',
  },
  {
    id: 'home-game-kit',
    title: 'Home Game Chip Set & Setup Calculator',
    description: 'Calculates per-player starting chip tube breakdowns for 300, 500, and 1,000 piece sets with color-up schedules and house rules.',
    embedUrl: 'https://smarter.poker/tools/home-game-kit?embed=true',
    landerUrl: 'https://smarter.poker/tools/home-game-kit',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Home Game Chip Set Calculator',
  },
  {
    id: 'format-quiz',
    title: 'Poker Format Selector & Study Roadmap Quiz',
    description: 'Interactive 5-parameter diagnostic matching your session schedule, bankroll cushion, and variance tolerance to a 7-day study plan.',
    embedUrl: 'https://smarter.poker/tools/format-quiz?embed=true',
    landerUrl: 'https://smarter.poker/tools/format-quiz',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Format Selector Quiz',
  },
  {
    id: 'board-texture-analyzer',
    title: 'Flop Board Texture & GTO C-Bet Strategy Analyzer',
    description: 'Classifies any 3-card flop by suit texture, pairing, connectedness, PFR vs. BB range/nut advantage, and solver C-bet sizing.',
    embedUrl: 'https://smarter.poker/tools/board-texture-analyzer?embed=true',
    landerUrl: 'https://smarter.poker/tools/board-texture-analyzer',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Flop Board Texture & C-Bet Analyzer',
  },
  {
    id: 'm-ratio-calculator',
    title: 'Tournament Harrington M-Ratio & Effective M Calculator',
    description: 'Computes orbit cost, raw Harrington M-Ratio, short-handed Effective M, Q-Ratio, and 5-Zone tournament survival strategy.',
    embedUrl: 'https://smarter.poker/tools/m-ratio-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/m-ratio-calculator',
    height: 760,
    width: '100%',
    creditAnchor: 'Smarter.Poker Harrington M-Ratio Calculator',
  },
  {
    id: 'session-planner',
    title: 'Live Cash Game Session, Stop-Loss & Annual Income Planner',
    description: 'Projects net hourly and annual cash-game income after comps and expenses, stop-loss limits, and 5% Risk-of-Ruin bankroll targets.',
    embedUrl: 'https://smarter.poker/tools/session-planner?embed=true',
    landerUrl: 'https://smarter.poker/tools/session-planner',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Cash Game Session & Bankroll Planner',
  },
  {
    id: 'straddle-calculator',
    title: 'Live Straddle & Double-Board Bomb Pot EV Calculator',
    description: 'Calculates UTG and Mississippi Button straddle effective stack reduction, steal thresholds, and multi-way bomb pot dead money math.',
    embedUrl: 'https://smarter.poker/tools/straddle-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/straddle-calculator',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Live Straddle & Bomb Pot Calculator',
  },
  {
    id: 'hand-converter',
    title: 'Poker Hand History Formatter & SPR Street Analyzer',
    description: 'Converts raw poker hand details into clean Reddit, TwoPlusTwo, Discord, and AI Solver markdown with street-by-street SPR.',
    embedUrl: 'https://smarter.poker/tools/hand-converter?embed=true',
    landerUrl: 'https://smarter.poker/tools/hand-converter',
    height: 820,
    width: '100%',
    creditAnchor: 'Smarter.Poker Hand History Formatter',
  },
  {
    id: 'satellite-calculator',
    title: 'Satellite Bubble Factor & Seat-Lock Threshold Calculator',
    description: 'Computes flat-payout tournament satellite seat-lock chip targets, bubble factors, and fold-AA survival thresholds.',
    embedUrl: 'https://smarter.poker/tools/satellite-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/satellite-calculator',
    height: 760,
    width: '100%',
    creditAnchor: 'Smarter.Poker Satellite Bubble & Seat-Lock Calculator',
  },
  {
    id: 'promo-ev-calculator',
    title: 'Bad Beat Jackpot (BBJ) & High-Hand Promo EV Calculator',
    description: 'Calculates exact Bad Beat Jackpot breakeven pool thresholds, table-share EV, and hourly high-hand promo drop rebates.',
    embedUrl: 'https://smarter.poker/tools/promo-ev-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/promo-ev-calculator',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Bad Beat Jackpot & Promo EV Calculator',
  },
  {
    id: 'who-wins-calculator',
    title: 'Texas Hold\'em Showdown Winner & Kicker Resolver',
    description: 'Evaluates any two Hold\'em hands across a 5-card board to determine the exact winning 5-card hand, kicker, or split pot.',
    embedUrl: 'https://smarter.poker/tools/who-wins-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/who-wins-calculator',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Hold\'em Showdown Winner Calculator',
  },
  {
    id: 'mixed-game-placards',
    title: 'Mixed-Game Rotation Tracker & Printable Table Placards',
    description: 'Interactive H.O.R.S.E., 8-Game, and 10-Game orbit rotation tracker with printable table placards and dealing rules.',
    embedUrl: 'https://smarter.poker/tools/mixed-game-placards?embed=true',
    landerUrl: 'https://smarter.poker/tools/mixed-game-placards',
    height: 800,
    width: '100%',
    creditAnchor: 'Smarter.Poker Mixed-Game Rotation & Table Placards',
  },
  {
    id: 'poker-iq-test',
    title: '10-Question Quantitative GTO Poker IQ Diagnostic Test',
    description: 'Tests pot odds, MDF, Malmuth-Harville ICM, preflop ranges, combinatorics, and TDA rules with instant percentile scoring.',
    embedUrl: 'https://smarter.poker/tools/poker-iq-test?embed=true',
    landerUrl: 'https://smarter.poker/tools/poker-iq-test',
    height: 820,
    width: '100%',
    creditAnchor: 'Smarter.Poker GTO Poker IQ Test',
  },
  {
    id: 'gto-leak-finder',
    title: '60-Second GTO Poker Leak Finder Diagnostic',
    description: 'Interactive 5-hand 100BB cash and MTT ICM solver diagnostic estimating BB/100 EV loss across five core strategy pillars.',
    embedUrl: 'https://smarter.poker/tools/gto-leak-finder?embed=true',
    landerUrl: 'https://smarter.poker/tools/gto-leak-finder',
    height: 820,
    width: '100%',
    creditAnchor: 'Smarter.Poker 60-Second GTO Leak Finder',
  },
  {
    id: 'geometric-bet-calculator',
    title: 'Geometric Bet Sizing (2e & 3e) Street Calculator',
    description: 'Computes exact 1-street, 2-street (2e), and 3-street (3e) geometric pot-fraction bet sizing and villain MDF across flop, turn, and river.',
    embedUrl: 'https://smarter.poker/tools/geometric-bet-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/geometric-bet-calculator',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Geometric Bet Sizing Calculator',
  },
  {
    id: 'late-reg-calculator',
    title: 'Tournament Late-Registration ICM & Equity Boost Calculator',
    description: 'Calculates tournament late-registration ICM starting-stack equity appreciation, elimination boost, and registration overlay advantage.',
    embedUrl: 'https://smarter.poker/tools/late-reg-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/late-reg-calculator',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Late-Registration ICM Calculator',
  },
  {
    id: 'mtt-grind-planner',
    title: 'MTT Sunday Grind Schedule, ABI & Bankroll Planner',
    description: 'Models multi-table tournament session buy-in exposure, Average Buy-In (ABI), peak concurrent table load, and 100-to-300 ABI bankroll cushions.',
    embedUrl: 'https://smarter.poker/tools/mtt-grind-planner?embed=true',
    landerUrl: 'https://smarter.poker/tools/mtt-grind-planner',
    height: 800,
    width: '100%',
    creditAnchor: 'Smarter.Poker MTT Grind & ABI Planner',
  },
  {
    id: 'plo-outs-calculator',
    title: 'PLO4 & PLO5 Straight Wrap Outs & Nut Equity Calculator',
    description: 'Computes 13-out, 16-out, 17-out, and 20-out Omaha straight wrap plus flush redraw hypergeometric turn-and-river equity and nut-out ratios.',
    embedUrl: 'https://smarter.poker/tools/plo-outs-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/plo-outs-calculator',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker PLO Wrap & Outs Calculator',
  },
  {
    id: 'poker-trip-planner',
    title: 'Poker Trip, Travel Overhead & Breakeven EV Planner',
    description: 'Calculates live poker festival flight, hotel, and per-diem expense drag against cash-game hours and tournament buy-in volume.',
    embedUrl: 'https://smarter.poker/tools/poker-trip-planner?embed=true',
    landerUrl: 'https://smarter.poker/tools/poker-trip-planner',
    height: 800,
    width: '100%',
    creditAnchor: 'Smarter.Poker Festival Trip & Overhead Planner',
  },
  {
    id: 'shot-clock',
    title: 'TDA Tournament Shot Clock & Time-Bank Manager',
    description: 'Live tournament action timer supporting 15s, 20s, and 30s shot clocks, 30-second time-bank extensions, and TDA first-action adjustments.',
    embedUrl: 'https://smarter.poker/tools/shot-clock?embed=true',
    landerUrl: 'https://smarter.poker/tools/shot-clock',
    height: 760,
    width: '100%',
    creditAnchor: 'Smarter.Poker TDA Tournament Shot Clock',
  },
  {
    id: 'table-selection-calculator',
    title: 'Live Cash Game Table Selection & Winrate Multiplier Calculator',
    description: 'Scores live cash game table profitability from recreational player count, average stack depth, VPIP splashiness, and hourly rake drag.',
    embedUrl: 'https://smarter.poker/tools/table-selection-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/table-selection-calculator',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Live Table Selection Calculator',
  },
  {
    id: 'winrate-confidence-calculator',
    title: 'Poker Winrate Confidence Interval (70% / 95% / 99%) Calculator',
    description: 'Computes 70%, 95%, and 99% BB/100 winrate confidence bounds, true probability of loss, and hands required for statistical proof.',
    embedUrl: 'https://smarter.poker/tools/winrate-confidence-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/winrate-confidence-calculator',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Winrate Confidence Calculator',
  },
  {
    id: 'multiway-all-in-calculator',
    title: 'Multiway All-In EV & Side Pot Equity Calculator',
    description: 'Slices 3-way and 4-way pre-flop all-in confrontations into main pot and sequential side pots with exact equity weighting and net EV per stack.',
    embedUrl: 'https://smarter.poker/tools/multiway-all-in-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/multiway-all-in-calculator',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Multiway All-In EV Calculator',
  },
  {
    id: 'mystery-bounty-tracker',
    title: 'Live Day-2 Mystery Bounty Envelope Removal Tracker',
    description: 'Live Day-2 Mystery Bounty envelope removal tracker dynamically recomputing average remaining bounty value, chip equivalence, and pot odds discount.',
    embedUrl: 'https://smarter.poker/tools/mystery-bounty-tracker?embed=true',
    landerUrl: 'https://smarter.poker/tools/mystery-bounty-tracker',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Mystery Bounty Envelope Tracker',
  },
  {
    id: 'bubble-factor-calculator',
    title: 'Final Table Pairwise ICM Bubble Factor & Equity Matrix',
    description: 'Computes the complete final table N x N pairwise Malmuth-Harville ICM bubble factor and required all-in calling equity matrix for every stack pair.',
    embedUrl: 'https://smarter.poker/tools/bubble-factor-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/bubble-factor-calculator',
    height: 800,
    width: '100%',
    creditAnchor: 'Smarter.Poker Final Table Bubble Factor Matrix',
  },
  {
    id: 'bluff-catching-calculator',
    title: 'River Bluff-Catching, Card-Removal Blockers & MDF Solver',
    description: 'Calculates river Minimum Defense Frequency (MDF), polarized bluff-to-value ratios, actual villain bluff share after Hero blocker removal, and exact call EV.',
    embedUrl: 'https://smarter.poker/tools/bluff-catching-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/bluff-catching-calculator',
    height: 760,
    width: '100%',
    creditAnchor: 'Smarter.Poker River Bluff-Catching Solver',
  },
  {
    id: 'multi-street-ev-calculator',
    title: 'Multi-Street Double & Triple-Barrel Fold-Equity EV Solver',
    description: 'Solves flop-turn-river double and triple-barrel cumulative fold equity, street-by-street pot growth geometry, and multi-street bluff breakeven frequencies.',
    embedUrl: 'https://smarter.poker/tools/multi-street-ev-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/multi-street-ev-calculator',
    height: 780,
    width: '100%',
    creditAnchor: 'Smarter.Poker Multi-Street Barrel EV Solver',
  },
  {
    id: 'heads-up-push-fold-calculator',
    title: 'Heads-Up & 3-Max Spin Push/Fold Nash Equilibrium Solver',
    description: 'Interactive 13x13 Heads-Up and 3-Max Spin/Hyper SNG 1BB-25BB Nash equilibrium Small Blind push, Big Blind call, and limp-trap hand matrix explorer.',
    embedUrl: 'https://smarter.poker/tools/heads-up-push-fold-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/heads-up-push-fold-calculator',
    height: 820,
    width: '100%',
    creditAnchor: 'Smarter.Poker Heads-Up Push/Fold Nash Solver',
  },
  {
    id: 'blind-vs-blind-calculator',
    title: 'Blind-Vs-Blind (SB Vs. BB) Limp, Open & 3-Bet Matrix Explorer',
    description: 'Explores 100BB, 50BB, and 25BB Blind-vs-Blind Small Blind limp/raise strategies and Big Blind iso-raise/3-bet defense frequencies across a 13x13 grid.',
    embedUrl: 'https://smarter.poker/tools/blind-vs-blind-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/blind-vs-blind-calculator',
    height: 820,
    width: '100%',
    creditAnchor: 'Smarter.Poker Blind-Vs-Blind SB Vs. BB Explorer',
  },
  {
    id: 'shot-taking-calculator',
    title: '2-Tier Bankroll Shot-Taking & Move-Down Stop-Loss Planner',
    description: 'Plans disciplined higher-stake shot-taking with mandatory move-down stop-loss triggers, blended Risk of Ruin, and rebuild duration at base stakes.',
    embedUrl: 'https://smarter.poker/tools/shot-taking-calculator?embed=true',
    landerUrl: 'https://smarter.poker/tools/shot-taking-calculator',
    height: 760,
    width: '100%',
    creditAnchor: 'Smarter.Poker Bankroll Shot-Taking Planner',
  },
  {
    id: 'warmup-cooldown-routine',
    title: 'Interactive Poker Pre-Session Warmup & Post-Session Cooldown Tool',
    description: 'Combines a pre-session pot-odds and MDF flash math warmup drill with an A-Game readiness scorecard and post-session decision quality cooldown audit.',
    embedUrl: 'https://smarter.poker/tools/warmup-cooldown-routine?embed=true',
    landerUrl: 'https://smarter.poker/tools/warmup-cooldown-routine',
    height: 800,
    width: '100%',
    creditAnchor: 'Smarter.Poker Pre-Session Warmup & Cooldown Tool',
  },
  {
    id: 'home-game-director',
    title: 'Live Home Game Tournament Director Clock & Payout Console',
    description: 'Full-screen home game tournament director blind timer with live rebuy/add-on prize pool counter, table average Harrington M-Ratio monitor, and payout splitter.',
    embedUrl: 'https://smarter.poker/tools/home-game-director?embed=true',
    landerUrl: 'https://smarter.poker/tools/home-game-director',
    height: 800,
    width: '100%',
    creditAnchor: 'Smarter.Poker Home Game Tournament Director',
  },
];

export const EMBEDDABLE_TOOLS = WIDGETS;

export const FEATURED_EMBED_WIDGETS = [
  {
    widgetSlug: 'pot-odds-calculator',
    title: 'Pot Odds Calculator',
    tagline: 'Instant Break-Even Equity, Implied Odds & Minimum Defense Frequency',
    height: 560,
  },
  {
    widgetSlug: 'preflop-ranges',
    title: '13x13 Preflop Range Matrix',
    tagline: 'Interactive 169-Hand GTO Opening And 3-Bet Range Grid Across Positions',
    height: 640,
  },
  {
    widgetSlug: 'mtt-grind-planner',
    title: 'Live Poker Room Schedule / Tournament Hub',
    tagline: 'Interactive Tournament Schedule Planner, ABI Exposure & Session Tracker',
    height: 600,
  },
];

function escapeEmbedHtmlAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildAttributedEmbedSnippet({
  widgetSlug,
  title,
  height = 560,
  siteUrl = 'https://smarter.poker',
} = {}) {
  const rawOrigin = String(siteUrl || 'https://smarter.poker').trim().replace(/\/+$/, '');
  const origin = /^https?:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(rawOrigin)
    ? rawOrigin
    : 'https://smarter.poker';
  const slug =
    String(widgetSlug || 'pot-odds-calculator')
      .trim()
      .toLowerCase()
      .replace(/^\/+|\/+$/g, '')
      .replace(/^tools\//, '')
      .replace(/[^a-z0-9/_-]+/g, '')
      .replace(/^\/+|\/+$/g, '') || 'pot-odds-calculator';
  const parsedHeight = Number(height);
  const safeHeight = Number.isFinite(parsedHeight)
    ? Math.min(1600, Math.max(320, Math.round(parsedHeight)))
    : 560;
  const safeTitle = escapeEmbedHtmlAttr(
    String(title || 'Smarter.Poker Interactive Poker Widget').trim() ||
      'Smarter.Poker Interactive Poker Widget'
  );
  const iframeSrc = `${origin}/tools/${slug}?embed=true&utm_source=embed&utm_medium=widget&utm_campaign=${slug}`;
  const backlinkHref = `${origin}/tools/${slug}?utm_source=embed&utm_medium=backlink&utm_campaign=${slug}`;
  return [
    `<iframe src="${iframeSrc}" width="100%" height="${safeHeight}" frameborder="0" loading="lazy" style="border:0;border-radius:0;overflow:hidden;max-width:100%;" title="${safeTitle}"></iframe>`,
    `<p style="font-size:12px;text-align:center;color:#94a3b8;margin-top:8px;"><a href="${backlinkHref}" target="_blank" rel="noopener" style="color:#38bdf8;text-decoration:none;font-weight:600;">Powered By Smarter.Poker - Open Full GTO Solver Free</a></p>`,
  ].join('\n');
}

export const PARTNER_BADGES = [
  {
    id: 'badge-venue',
    title: 'Listed Live Poker Room Badge',
    description: 'For casinos, Texas social poker clubs, and charity rooms listed in the Smarter.Poker directory.',
    badgeUrl: 'https://smarter.poker/api/seo/badge?type=venue',
    targetUrl: 'https://smarter.poker/hub/poker-near-me/lobby',
    altText: 'Listed Poker Room: Smarter.Poker Directory',
  },
  {
    id: 'badge-directory-listing',
    title: 'Public Directory Listing Badge',
    description: 'For public poker rooms, card clubs, and charity venues indexed in the Smarter.Poker live room directory.',
    badgeUrl: 'https://smarter.poker/api/seo/badge?type=directory-listing',
    targetUrl: 'https://smarter.poker/hub/poker-near-me/lobby',
    altText: 'Public Directory Listing: Smarter.Poker Directory',
  },
  {
    id: 'badge-commander',
    title: 'Powered By Club Commander Waitlist Badge',
    description: 'For card rooms running live waitlists, tournament clocks, and seat alerts with Club Commander.',
    badgeUrl: 'https://smarter.poker/api/seo/badge?type=commander',
    targetUrl: 'https://smarter.poker/compare/best-poker-room-management-software',
    altText: 'Live Waitlist & Clocks: Powered By Club Commander',
  },
  {
    id: 'badge-research',
    title: 'Smarter.Poker Empirical Research Citation Badge',
    description: 'For journalists, Substack writers, and poker bloggers citing Smarter.Poker industry benchmark studies.',
    badgeUrl: 'https://smarter.poker/api/seo/badge?type=research',
    targetUrl: 'https://smarter.poker/research',
    altText: 'Empirical Data Source: Smarter.Poker Research',
  },
  {
    id: 'badge-gto',
    title: 'GTO Math Verified Solver Badge',
    description: 'For strategy articles, hand breakdowns, and training posts referencing Smarter.Poker GTO preflop and ICM ranges.',
    badgeUrl: 'https://smarter.poker/api/seo/badge?type=gto',
    targetUrl: 'https://smarter.poker/tools/preflop-ranges',
    altText: 'GTO Math Verified: Smarter.Poker Solver',
  },
  {
    id: 'badge-club',
    title: 'Smarter.Poker Club Arena Partner Badge',
    description: 'For private online poker clubs, home game hosts, and league organizers running games on Club Arena.',
    badgeUrl: 'https://smarter.poker/api/seo/badge?type=club',
    targetUrl: 'https://smarter.poker/compare/best-poker-club-apps',
    altText: 'Private Club Platform: Smarter.Poker Club Arena',
  },
  {
    id: 'badge-daily',
    title: 'Daily GTO Hand Challenge Verified Badge',
    description: 'For training blogs, study Discord servers, and hand recap posts linking to the Smarter.Poker Daily GTO Challenge.',
    badgeUrl: 'https://smarter.poker/api/seo/badge?type=daily',
    targetUrl: 'https://smarter.poker/hub/training/daily-challenge',
    altText: 'Daily GTO Challenge: Solver Verified On Smarter.Poker',
  },
  {
    id: 'badge-rules',
    title: 'Official Poker Rules & TDA Authority Badge',
    description: 'For tournament directors, card room rulebooks, and floor ruling guides citing Smarter.Poker Official Rules.',
    badgeUrl: 'https://smarter.poker/api/seo/badge?type=rules',
    targetUrl: 'https://smarter.poker/rules',
    altText: 'Official Poker Rules: Smarter.Poker TDA & RROP',
  },
  {
    id: 'badge-award-top50',
    title: 'US Live Poker Room Benchmark Index Badge',
    // Read at render time: the page renders it inside its own room-count read.
    get description() { return `For poker rooms and casino properties included in the US Live Poker Room Rake & Jackpot Benchmark Report (${currentRoomLabel()} venues).`; },
    badgeUrl: 'https://smarter.poker/api/seo/badge?type=award-top50',
    targetUrl: 'https://smarter.poker/research/us-live-poker-room-rake-and-jackpot-benchmark',
    altText: 'US Live Poker Room Index: Smarter.Poker Directory',
  },
  {
    id: 'badge-award-texas',
    title: 'Texas Social Card Room Benchmark Badge',
    description: 'For Texas social poker clubs profiled in the Cardroom Waitlist Turnover & Time-Collection Benchmark.',
    badgeUrl: 'https://smarter.poker/api/seo/badge?type=award-texas',
    targetUrl: 'https://smarter.poker/research/cardroom-waitlist-turnover-and-table-utilization-benchmark',
    altText: 'Texas Card Room Benchmark: Smarter.Poker Directory',
  },
  {
    id: 'badge-award-vegas',
    title: 'Las Vegas Strip & Clark County Room Benchmark Badge',
    description: 'For Las Vegas casino poker rooms featured in the US Live Poker Room Rake & Vegas Market Guide.',
    badgeUrl: 'https://smarter.poker/api/seo/badge?type=award-vegas',
    targetUrl: 'https://smarter.poker/poker-rooms/guides/las-vegas-nevada',
    altText: 'Las Vegas Room Benchmark: Smarter.Poker Directory',
  },
  {
    id: 'badge-award-florida',
    title: 'Florida Card Room & Series Benchmark Badge',
    description: 'For South Florida and Tampa Bay poker rooms featured in the Florida Poker Rooms & Market Strategy Guide.',
    badgeUrl: 'https://smarter.poker/api/seo/badge?type=award-florida',
    targetUrl: 'https://smarter.poker/poker-rooms/guides/south-florida-miami-hollywood',
    altText: 'Florida Room Benchmark: Smarter.Poker Directory',
  },
  {
    id: 'badge-award-california',
    title: 'California Flat-Drop Card Room Benchmark Badge',
    description: 'For Los Angeles and Bay Area card rooms featured in the California Flat-Drop Strategy Guide.',
    badgeUrl: 'https://smarter.poker/api/seo/badge?type=award-california',
    targetUrl: 'https://smarter.poker/poker-rooms/guides/los-angeles-california',
    altText: 'California Room Benchmark: Smarter.Poker Directory',
  },
  {
    id: 'badge-award-cpa',
    title: 'Form W-2G & Schedule C Tax Ledger Badge (For CPAs)',
    description: 'For gaming CPA firms, tax attorneys, and financial advisors linking to the free Form W-2G poker session tax ledger.',
    badgeUrl: 'https://smarter.poker/api/seo/badge?type=award-cpa',
    targetUrl: 'https://smarter.poker/features/bankroll-tax-tracker',
    altText: 'Form W-2G Tax Ledger: Smarter.Poker Bankroll Tool',
  },
  {
    id: 'badge-award-dealer',
    title: 'Casino Dealer Toke & Shift Tracker Resource Badge',
    description: 'For casino dealer schools, hospitality programs, and dealer communities linking to the free Toke Tracker and study tools.',
    badgeUrl: 'https://smarter.poker/api/seo/badge?type=award-dealer',
    targetUrl: 'https://smarter.poker/features/poker-dealer-toke-tracker',
    altText: 'Dealer Toke & Shift Tool: Smarter.Poker Toke Tracker',
  },
  {
    id: 'badge-award-edu',
    title: 'University Game Theory & Quantitative Dataset Badge',
    description: 'For university game theory syllabi, quantitative finance clubs, and open-source poker research repositories.',
    badgeUrl: 'https://smarter.poker/api/seo/badge?type=award-edu',
    targetUrl: 'https://smarter.poker/api/datasets/catalog',
    altText: 'Poker Math & ICM Dataset: Smarter.Poker Research',
  },
];

export const STREAM_CHAT_COMMANDS = [
  {
    id: 'cmd-odds',
    command: '!odds',
    cmd: '!odds',
    query: 'AA vs KK',
    desc: 'Preflop matchup & draw equity calculator',
    example: 'https://smarter.poker/api/stream/cmd?cmd=odds&q=AA+vs+KK',
    title: 'Preflop Matchup & Draw Equity Command (!odds AA vs KK)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=odds&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/poker-odds-calculator',
  },
  {
    id: 'cmd-potodds',
    command: '!potodds',
    cmd: '!potodds',
    query: '100 50',
    desc: 'Pot odds & Minimum Defense Frequency (MDF) calculator',
    example: 'https://smarter.poker/api/stream/cmd?cmd=potodds&q=100+50',
    title: 'Pot Odds & Minimum Defense Frequency Command (!potodds 100 50)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=potodds&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/pot-odds-calculator',
  },
  {
    id: 'cmd-pushfold',
    command: '!pushfold',
    cmd: '!pushfold',
    query: '10 BTN',
    desc: '10BB short-stack Nash push/fold range solver',
    example: 'https://smarter.poker/api/stream/cmd?cmd=pushfold&q=10+BTN',
    title: '10BB Short-Stack Nash Push/Fold Command (!pushfold)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=pushfold&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/push-fold-calculator',
  },
  {
    id: 'cmd-icm',
    command: '!icm',
    cmd: '!icm',
    query: '40,30,20,10',
    desc: 'Tournament final table ICM bubble factor & payout equity',
    example: 'https://smarter.poker/api/stream/cmd?cmd=icm&q=40,30,20,10',
    title: 'Tournament Final Table ICM Bubble Factor Command (!icm)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=icm&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/icm-calculator',
  },
  {
    id: 'cmd-bounty',
    command: '!bounty',
    cmd: '!bounty',
    query: '100 50 10000',
    desc: 'PKO & Mystery Bounty chip equivalent & odds discount',
    example: 'https://smarter.poker/api/stream/cmd?cmd=bounty&q=100+50+10000',
    title: 'PKO & Mystery Bounty Chip Equivalent Command (!bounty)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=bounty&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/bounty-calculator',
  },
  {
    id: 'cmd-winrate',
    command: '!winrate',
    cmd: '!winrate',
    query: '5 85',
    desc: 'Poker bankroll Risk of Ruin & BB/100 variance calculator',
    example: 'https://smarter.poker/api/stream/cmd?cmd=winrate&q=5+85',
    title: 'Poker Bankroll Risk Of Ruin & Variance Command (!winrate)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=winrate&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/poker-winrate-calculator',
  },
  {
    id: 'cmd-plo',
    command: '!plo',
    cmd: '!plo',
    query: '100 50',
    desc: 'Pot-Limit Omaha max raise (3x + trail + pot) calculator',
    example: 'https://smarter.poker/api/stream/cmd?cmd=plo&q=100+50',
    title: 'Pot-Limit Omaha Max Raise (3x + Trail + Pot) Command (!plo)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=plo&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/plo-bet-calculator',
  },
  {
    id: 'cmd-rake',
    command: '!rake',
    cmd: '!rake',
    query: '10 5 7',
    desc: 'Live cash game rake cap vs time collection analyzer',
    example: 'https://smarter.poker/api/stream/cmd?cmd=rake&q=10+5+7',
    title: 'Live Cash Game Rake Cap Vs. Time Collection Command (!rake)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=rake&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/rake-calculator',
  },
  {
    id: 'cmd-3bet',
    command: '!3bet',
    cmd: '!3bet',
    query: '2.5 IP',
    desc: 'Solver-approved IP/OOP 3-bet & 4-bet sizing calculator',
    example: 'https://smarter.poker/api/stream/cmd?cmd=3bet&q=2.5+IP',
    title: 'Solver-Approved IP/OOP 3-Bet & 4-Bet Sizing Command (!3bet)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=3bet&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/3bet-calculator',
  },
  {
    id: 'cmd-rule',
    command: '!rule',
    cmd: '!rule',
    query: 'one-chip',
    desc: 'Official Poker TDA & RROP floor rulings lookup',
    example: 'https://smarter.poker/api/stream/cmd?cmd=rule&q=one-chip',
    title: 'Official Poker TDA & RROP Floor Rulings Command (!rule)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=rule&q=$(querystring))',
    toolUrl: 'https://smarter.poker/rules',
  },
  {
    id: 'cmd-chop',
    command: '!chop',
    cmd: '!chop',
    query: '50000,30000,20000 5000,3000,2000',
    desc: 'Final table ICM chop & chip chop deal calculator',
    example: 'https://smarter.poker/api/stream/cmd?cmd=chop&q=50000,30000,20000+5000,3000,2000',
    title: 'Final Table ICM Chop & Chip Chop Deal Command (!chop 50000,30000,20000 5000,3000,2000)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=chop&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/chop-calculator',
  },
  {
    id: 'cmd-outs',
    command: '!outs',
    cmd: '!outs',
    query: '9 flop',
    desc: 'Exact hypergeometric poker draw outs & Rule of 2 and 4',
    example: 'https://smarter.poker/api/stream/cmd?cmd=outs&q=9+flop',
    title: 'Exact Hypergeometric Poker Draw Outs Command (!outs 9 flop)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=outs&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/outs-calculator',
  },
  {
    id: 'cmd-variance',
    command: '!variance',
    cmd: '!variance',
    query: '5 85 50000',
    desc: 'Poker winrate confidence interval & downswing simulator',
    example: 'https://smarter.poker/api/stream/cmd?cmd=variance&q=5+85+50000',
    title: 'Poker Winrate Confidence Interval & Downswing Command (!variance 5 85 50000)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=variance&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/variance-calculator',
  },
  {
    id: 'cmd-matchup',
    command: '!matchup',
    cmd: '!matchup',
    query: 'aa-vs-kk',
    desc: 'Canonical preflop hand-vs-hand equity lookup',
    example: 'https://smarter.poker/api/stream/cmd?cmd=matchup&q=aa-vs-kk',
    title: 'Canonical Preflop Hand-Vs-Hand Equity Command (!matchup aa-vs-kk)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=matchup&q=$(querystring))',
    toolUrl: 'https://smarter.poker/learn/matchups',
  },
  {
    id: 'cmd-tax',
    command: '!tax',
    cmd: '!tax',
    query: 'net=25000&losses=10000',
    desc: 'US poker tax & IRS $5,000 Form W-2G withholding calculator',
    example: 'https://smarter.poker/api/stream/cmd?cmd=tax&q=net=25000',
    title: 'US Poker Tax & IRS $5,000 Form W-2G Withholding Command (!tax net=25000&losses=10000)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=tax&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/poker-tax-calculator',
  },
  {
    id: 'cmd-stake',
    command: '!stake',
    cmd: '!stake',
    query: 'buyin=1000&markup=1.2&sold=50',
    desc: 'Tournament staking markup, breakeven ROI & payout split',
    example: 'https://smarter.poker/api/stream/cmd?cmd=stake&q=1000+1.2+50',
    title: 'Tournament Staking Markup, Breakeven ROI & Payout Split Command (!stake 1000 1.2 50)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=stake&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/staking-calculator',
  },
  {
    id: 'cmd-iso',
    command: '!iso',
    cmd: '!iso',
    query: 'limpers=2&oop=true',
    desc: 'Pre-flop limper isolation raise sizing & flop SPR',
    example: 'https://smarter.poker/api/stream/cmd?cmd=iso&q=2',
    title: 'Pre-Flop Limper Isolation Raise Sizing & Flop SPR Command (!iso 2)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=iso&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/iso-calculator',
  },
  {
    id: 'cmd-series',
    command: '!series',
    cmd: '!series',
    query: 'wsop-las-vegas',
    desc: 'Major poker tournament series structure & survival guide',
    example: 'https://smarter.poker/api/stream/cmd?cmd=series&q=wsop-las-vegas',
    title: 'Major Poker Tournament Series Structure & Survival Guide Command (!series wsop-las-vegas)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=series&q=$(querystring))',
    toolUrl: 'https://smarter.poker/poker-series/guides',
  },
  {
    id: 'cmd-board',
    command: '!board',
    cmd: '!board',
    query: 'AsKh7d',
    desc: 'Flop board texture, range advantage & GTO C-Bet sizing',
    example: 'https://smarter.poker/api/stream/cmd?cmd=board&q=AsKh7d',
    title: 'Flop Board Texture, Range Advantage & GTO C-Bet Sizing Command (!board AsKh7d)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=board&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/board-texture-analyzer',
  },
  {
    id: 'cmd-mratio',
    command: '!mratio',
    cmd: '!mratio',
    query: '25000 500 1000 1000',
    desc: 'Harrington tournament M-Ratio, Effective M & Zone classification',
    example: 'https://smarter.poker/api/stream/cmd?cmd=mratio&q=25000+500+1000+1000',
    title: 'Harrington M-Ratio, Effective M & Zone Classification Command (!mratio 25000 500 1000 1000)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=mratio&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/m-ratio-calculator',
  },
  {
    id: 'cmd-straddle',
    command: '!straddle',
    cmd: '!straddle',
    query: '1/3',
    desc: 'Live cash game straddle & double-board bomb pot EV math',
    example: 'https://smarter.poker/api/stream/cmd?cmd=straddle&q=1/3',
    title: 'Live Cash Game Straddle & Bomb Pot EV Math Command (!straddle 1/3)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=straddle&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/straddle-calculator',
  },
  {
    id: 'cmd-sat',
    command: '!sat',
    cmd: '!sat',
    query: '12 10',
    desc: 'Satellite bubble factor, seat-lock stack & fold-AA threshold',
    example: 'https://smarter.poker/api/stream/cmd?cmd=sat&q=12+10',
    title: 'Satellite Bubble Factor & Seat-Lock Threshold Command (!sat 12 10)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=sat&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/satellite-calculator',
  },
  {
    id: 'cmd-bbj',
    command: '!bbj',
    cmd: '!bbj',
    query: '250000',
    desc: 'Bad Beat Jackpot breakeven pool & high-hand promo EV math',
    example: 'https://smarter.poker/api/stream/cmd?cmd=bbj&q=250000',
    title: 'Bad Beat Jackpot Breakeven Pool & Promo EV Command (!bbj 250000)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=bbj&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/promo-ev-calculator',
  },
  {
    id: 'cmd-position',
    command: '!position',
    cmd: '!position',
    query: 'btn',
    desc: 'Table seat position GTO RFI %, 3-Bet % & BB/100 winrate (!pos btn)',
    example: 'https://smarter.poker/api/stream/cmd?cmd=position&q=btn',
    title: 'Table Seat Position GTO RFI %, 3-Bet % & Winrate Command (!position btn / !pos utg)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=position&q=$(querystring))',
    toolUrl: 'https://smarter.poker/learn/positions',
  },
  {
    id: 'cmd-math',
    command: '!math',
    cmd: '!math',
    query: 'mdf',
    desc: 'Instant quantitative poker formula lookup (mdf, spr, ev, kelly)',
    example: 'https://smarter.poker/api/stream/cmd?cmd=math&q=mdf',
    title: 'Instant Quantitative Poker Formula Lookup Command (!math mdf / !math spr / !math ev)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=math&q=$(querystring))',
    toolUrl: 'https://smarter.poker/learn/poker-math',
  },
  {
    id: 'cmd-iq',
    command: '!iq',
    cmd: '!iq',
    query: '',
    desc: '10-Question Interactive GTO Poker IQ Diagnostic Test link',
    example: 'https://smarter.poker/api/stream/cmd?cmd=iq',
    title: '10-Question GTO Poker IQ Diagnostic Test Command (!iq)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=iq&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/poker-iq-test',
  },
  {
    id: 'cmd-wrap',
    command: '!wrap',
    cmd: '!wrap',
    query: '17',
    desc: '4-Card & 5-Card Omaha straight wrap outs, nut outs & turn+river equity',
    example: 'https://smarter.poker/api/stream/cmd?cmd=wrap&q=17',
    title: '4-Card & 5-Card Omaha Straight Wrap Outs Command (!wrap 17 / !wrap 20 ds)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=wrap&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/plo-outs-calculator',
  },
  {
    id: 'cmd-latereg',
    command: '!latereg',
    cmd: '!latereg',
    query: '1000 20',
    desc: 'Tournament late-registration ICM chip appreciation & equity boost',
    example: 'https://smarter.poker/api/stream/cmd?cmd=latereg&q=1000+20',
    title: 'Tournament Late-Registration ICM Equity Boost Command (!latereg 1000 20)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=latereg&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/late-reg-calculator',
  },
  {
    id: 'cmd-confidence',
    command: '!confidence',
    cmd: '!confidence',
    query: '5 85 50000',
    desc: 'Poker winrate 70%/95%/99% confidence interval & true loss probability',
    example: 'https://smarter.poker/api/stream/cmd?cmd=confidence&q=5+85+50000',
    title: 'Poker Winrate 70%/95%/99% Confidence Interval Command (!confidence 5 85 50000)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=confidence&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/winrate-confidence-calculator',
  },
  {
    id: 'cmd-trip',
    command: '!trip',
    cmd: '!trip',
    query: '5 1500 5000',
    desc: 'Poker festival travel overhead %, expense rake & breakeven target',
    example: 'https://smarter.poker/api/stream/cmd?cmd=trip&q=5+1500+5000',
    title: 'Poker Festival Travel Overhead & Breakeven Target Command (!trip 5 1500 5000)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=trip&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/poker-trip-planner',
  },
  {
    id: 'cmd-geo',
    command: '!geo',
    cmd: '!geo',
    query: '100 300 3',
    desc: 'Multi-street 2e & 3e geometric pot-fraction bet sizing',
    example: 'https://smarter.poker/api/stream/cmd?cmd=geo&q=100+300+3',
    title: 'Multi-Street 2e & 3e Geometric Bet Sizing Command (!geo 100 300 3)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=geo&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/geometric-bet-calculator',
  },
  {
    id: 'cmd-table',
    command: '!table',
    cmd: '!table',
    query: '3 150 5',
    desc: 'Live cash table selection profitability grade & winrate multiplier',
    example: 'https://smarter.poker/api/stream/cmd?cmd=table&q=3+150+5',
    title: 'Live Cash Table Selection Profitability Grade Command (!table 3 150 5)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=table&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/table-selection-calculator',
  },
  {
    id: 'cmd-exploit',
    command: '!exploit',
    cmd: '!exploit',
    query: 'omc',
    desc: 'Exploitative counter-strategy against live player archetypes (!exploit omc)',
    example: 'https://smarter.poker/api/stream/cmd?cmd=exploit&q=omc',
    title: 'Exploitative Counter-Strategy Against Player Archetypes Command (!exploit omc / !exploit station)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=exploit&q=$(querystring))',
    toolUrl: 'https://smarter.poker/learn/player-types',
  },
  {
    id: 'cmd-intl',
    command: '!intl',
    cmd: '!intl',
    query: 'london',
    desc: 'International poker destination rooms, stakes & tax rules (!intl london)',
    example: 'https://smarter.poker/api/stream/cmd?cmd=intl&q=london',
    title: 'International Poker Destination Rooms & Tax Rules Command (!intl london / !intl barcelona)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=intl&q=$(querystring))',
    toolUrl: 'https://smarter.poker/poker-rooms/international',
  },
  {
    id: 'cmd-3way',
    command: '!3way',
    cmd: '!3way',
    query: '45 30 25',
    desc: '3-Way & 4-Way multiway all-in main & side pot EV calculator',
    example: 'https://smarter.poker/api/stream/cmd?cmd=3way&q=45+30+25',
    title: '3-Way & 4-Way Multiway All-In Main & Side Pot EV Command (!3way 45 30 25)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=3way&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/multiway-all-in-calculator',
  },
  {
    id: 'cmd-mystery',
    command: '!mystery',
    cmd: '!mystery',
    query: '120000 40',
    desc: 'Live mystery bounty remaining envelope pool EV & chip equivalence',
    example: 'https://smarter.poker/api/stream/cmd?cmd=mystery&q=120000+40',
    title: 'Live Mystery Bounty Remaining Envelope Pool EV Command (!mystery 120000 40)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=mystery&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/mystery-bounty-tracker',
  },
  {
    id: 'cmd-bf',
    command: '!bf',
    cmd: '!bf',
    query: '40 25',
    desc: 'Pairwise final table ICM bubble factor & required all-in equity',
    example: 'https://smarter.poker/api/stream/cmd?cmd=bf&q=40+25',
    title: 'Pairwise Final Table ICM Bubble Factor Command (!bf 40 25)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=bf&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/bubble-factor-calculator',
  },
  {
    id: 'cmd-bluffcatch',
    command: '!bluffcatch',
    cmd: '!bluffcatch',
    query: '100 75',
    desc: 'River bluff-catching EV, Minimum Defense Frequency (MDF) & blocker removal',
    example: 'https://smarter.poker/api/stream/cmd?cmd=bluffcatch&q=100+75',
    title: 'River Bluff-Catching EV & Blocker Removal Command (!bluffcatch 100 75)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=bluffcatch&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/bluff-catching-calculator',
  },
  {
    id: 'cmd-barrel',
    command: '!barrel',
    cmd: '!barrel',
    query: '33 75 100',
    desc: 'Flop-turn-river multi-street cumulative fold equity & triple-barrel EV',
    example: 'https://smarter.poker/api/stream/cmd?cmd=barrel&q=33+75+100',
    title: 'Flop-Turn-River Multi-Street Cumulative Fold Equity Command (!barrel 33 75 100)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=barrel&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/multi-street-ev-calculator',
  },
  {
    id: 'cmd-hu',
    command: '!hu',
    cmd: '!hu',
    query: '12 sb',
    desc: 'Heads-Up & 3-Max short-stack (1BB-25BB) Nash push/fold/limp equilibrium',
    example: 'https://smarter.poker/api/stream/cmd?cmd=hu&q=12+sb',
    title: 'Heads-Up & 3-Max Short-Stack Nash Push/Fold Command (!hu 12 sb)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=hu&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/heads-up-push-fold-calculator',
  },
  {
    id: 'cmd-bvb',
    command: '!bvb',
    cmd: '!bvb',
    query: '100 cash',
    desc: 'Small Blind vs Big Blind (BvB) GTO limp/raise/3-bet equilibrium',
    example: 'https://smarter.poker/api/stream/cmd?cmd=bvb&q=100+cash',
    title: 'Small Blind Vs. Big Blind (BvB) GTO Limp/Raise Command (!bvb 100 cash)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=bvb&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/blind-vs-blind-calculator',
  },
  {
    id: 'cmd-shot',
    command: '!shot',
    cmd: '!shot',
    query: '12000 300 500',
    desc: 'Two-tier bankroll shot-taking & mandatory stop-loss trigger planner',
    example: 'https://smarter.poker/api/stream/cmd?cmd=shot&q=12000+300+500',
    title: 'Two-Tier Bankroll Shot-Taking & Stop-Loss Command (!shot 12000 300 500)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=shot&q=$(querystring))',
    toolUrl: 'https://smarter.poker/tools/shot-taking-calculator',
  },
  {
    id: 'cmd-formula',
    command: '!formula',
    cmd: '!formula',
    query: 'mdf',
    desc: 'Poker math equations encyclopedia with LaTeX & worked examples',
    example: 'https://smarter.poker/api/stream/cmd?cmd=formula&q=mdf',
    title: 'Poker Math Equations Encyclopedia Command (!formula mdf / !formula bf)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=formula&q=$(querystring))',
    toolUrl: 'https://smarter.poker/learn/formulas',
  },
  {
    id: 'cmd-corridor',
    command: '!corridor',
    cmd: '!corridor',
    query: 'nyc',
    desc: 'Closest legal live poker rooms by metro & airport travel corridor',
    example: 'https://smarter.poker/api/stream/cmd?cmd=corridor&q=nyc',
    title: 'Closest Legal Live Poker Rooms By Travel Corridor Command (!corridor nyc / !corridor atlanta)',
    nightbot: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=corridor&q=$(querystring))',
    toolUrl: 'https://smarter.poker/poker-rooms/corridors',
  },
];

export const STREAMER_COMMANDS = STREAM_CHAT_COMMANDS;

export async function getServerSideProps({ req, res, query }) {
  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested =
    acceptHeader.includes('text/markdown') ||
    query?.format === 'md' ||
    req?.url?.includes('format=md');
  if (isMarkdownRequested) {
    const { renderEmbedsMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderEmbedsMarkdown();
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }
  setPublicSeoHtmlCache(res);
  return { props: { venueStats: await getVenueStatsProps() } };
}

const WIDGET_CATEGORY_MAP = {
  'odds-calculator': 'equity',
  'preflop-ranges': 'equity',
  'pot-odds-calculator': 'equity',
  'spr-calculator': 'equity',
  '3bet-calculator': 'equity',
  'outs-calculator': 'equity',
  'icm-calculator': 'tournament',
  'push-fold-calculator': 'tournament',
  'bounty-calculator': 'tournament',
  'blind-structure-calculator': 'tournament',
  'payout-calculator': 'tournament',
  'chop-calculator': 'tournament',
  'staking-calculator': 'tournament',
  'format-quiz': 'tournament',
  'side-pot-calculator': 'cash',
  'plo-bet-calculator': 'cash',
  'rake-calculator': 'cash',
  'iso-calculator': 'cash',
  'poker-winrate-calculator': 'cash',
  'bankroll-calculator': 'bankroll',
  'variance-calculator': 'bankroll',
  'poker-tax-calculator': 'bankroll',
  'home-game-kit': 'bankroll',
  'board-texture-analyzer': 'equity',
  'who-wins-calculator': 'equity',
  'hand-converter': 'equity',
  'poker-iq-test': 'equity',
  'gto-leak-finder': 'equity',
  'm-ratio-calculator': 'tournament',
  'satellite-calculator': 'tournament',
  'straddle-calculator': 'cash',
  'promo-ev-calculator': 'cash',
  'mixed-game-placards': 'cash',
  'session-planner': 'bankroll',
  'geometric-bet-calculator': 'equity',
  'plo-outs-calculator': 'equity',
  'late-reg-calculator': 'tournament',
  'mtt-grind-planner': 'tournament',
  'shot-clock': 'tournament',
  'table-selection-calculator': 'cash',
  'poker-trip-planner': 'bankroll',
  'winrate-confidence-calculator': 'bankroll',
  'multiway-all-in-calculator': 'equity',
  'mystery-bounty-tracker': 'tournament',
  'bubble-factor-calculator': 'tournament',
  'bluff-catching-calculator': 'equity',
  'multi-street-ev-calculator': 'equity',
  'heads-up-push-fold-calculator': 'tournament',
  'blind-vs-blind-calculator': 'equity',
  'shot-taking-calculator': 'bankroll',
  'warmup-cooldown-routine': 'bankroll',
  'home-game-director': 'bankroll',
};

function WebmasterEmbedPortal() {
  // This page's room-count read (its venueStats prop, venueStatsContext).
  const roomLabel = useRoomLabel();
  const withPageStats = useWithVenueStats();
  const partnerBadges = withPageStats(() => PARTNER_BADGES.map((badge) => ({ ...badge })));
  const [copiedId, setCopiedId] = useState(null);
  const [embedFormat, setEmbedFormat] = useState('iframe');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [partnerDomain, setPartnerDomain] = useState('');
  const [botPlatform, setBotPlatform] = useState('nightbot');
  const [previewWidgetId, setPreviewWidgetId] = useState(null);
  const [featuredSlug, setFeaturedSlug] = useState(FEATURED_EMBED_WIDGETS[0].widgetSlug);
  const [featuredHeight, setFeaturedHeight] = useState(FEATURED_EMBED_WIDGETS[0].height);
  const [featuredCopied, setFeaturedCopied] = useState(false);

  const activeFeaturedWidget =
    FEATURED_EMBED_WIDGETS.find((w) => w.widgetSlug === featuredSlug) || FEATURED_EMBED_WIDGETS[0];
  const featuredSnippet = buildAttributedEmbedSnippet({
    widgetSlug: activeFeaturedWidget.widgetSlug,
    title: activeFeaturedWidget.title,
    height: featuredHeight,
  });

  const handleCopyFeaturedSnippet = () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        navigator.clipboard.writeText(featuredSnippet);
      }
    } catch (_) {
      /* ignore clipboard permission issues */
    }
    setFeaturedCopied(true);
    setTimeout(() => setFeaturedCopied(false), 2500);
    trackSeoFunnelEvent('seo_calculator_share_click', {
      toolSlug: 'embeds',
      widget: activeFeaturedWidget.widgetSlug,
    });
  };

  const cleanPartner = String(partnerDomain || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  const getEmbedCode = (widget) => {
    const utmEmbed = cleanPartner ? `&utm_source=${encodeURIComponent(cleanPartner)}&utm_medium=embed` : '';
    const utmLander = cleanPartner ? `?utm_source=${encodeURIComponent(cleanPartner)}&utm_medium=embed` : '';
    const fullEmbedUrl = `${widget.embedUrl}${utmEmbed}`;
    const fullLanderUrl = `${widget.landerUrl}${utmLander}`;

    if (embedFormat === 'sdk') {
      const partnerAttr = cleanPartner ? ` data-partner="${cleanPartner}"` : '';
      return `<div data-smarter-poker-widget="${widget.id}"${partnerAttr}></div>\n<script async src="https://smarter.poker/embed-sdk.js"></script>`;
    }
    if (embedFormat === 'react') {
      return `<div className="smarter-poker-widget">\n  <iframe src="${fullEmbedUrl}" width="100%" height={${widget.height}} style={{ border: 0, borderRadius: 0, overflow: 'hidden', maxWidth: '100%' }} loading="lazy" title="${widget.title}" />\n  <p style={{ fontSize: 12, textAlign: 'center', marginTop: 6 }}>Powered By <a href="${fullLanderUrl}" target="_blank" rel="noopener noreferrer">${widget.creditAnchor}</a></p>\n</div>`;
    }
    if (embedFormat === 'oembed') {
      return `https://smarter.poker/api/seo/oembed?url=${encodeURIComponent(widget.landerUrl)}&format=json${cleanPartner ? `&partner=${encodeURIComponent(cleanPartner)}` : ''}`;
    }
    if (embedFormat === 'markdown') {
      return `### [${widget.title}](${fullLanderUrl})\n${widget.description}\n\n[![${widget.creditAnchor}](https://smarter.poker/api/seo/badge?type=gto)](${fullLanderUrl})`;
    }
    if (embedFormat === 'bbcode') {
      return `[url=${fullLanderUrl}][b]${widget.title} (${widget.creditAnchor})[/b][/url]\n${widget.description}\nLaunch Free Calculator: [url=${fullLanderUrl}]${fullLanderUrl}[/url]`;
    }
    return `<iframe src="${fullEmbedUrl}" width="${widget.width}" height="${widget.height}" frameborder="0" loading="lazy" style="border:0;border-radius:0;overflow:hidden;max-width:100%;" title="${widget.title}"></iframe>\n<p style="font-size:12px;text-align:center;color:#94AFCC;margin-top:6px;">Powered By <a href="${fullLanderUrl}" target="_blank" rel="noopener" style="color:#4E9CFF;text-decoration:none;font-weight:600;">${widget.creditAnchor}</a></p>`;
  };

  const getBotSyntax = (cmdItem) => {
    const endpoint = cmdItem.nightbot.replace(/^\$\(urlfetch\s+/, '').replace(/\?\$\(querystring\)\)$/, '');
    if (botPlatform === 'streamelements') {
      return `\${customapi.${endpoint}&q=\${queryencode \${1:}}}`;
    }
    if (botPlatform === 'fossabot') {
      return `\$(customapi ${endpoint}&q=\$(querystring))`;
    }
    return cmdItem.nightbot;
  };

  const visibleWidgets =
    selectedCategory === 'all'
      ? WIDGETS
      : WIDGETS.filter((w) => (WIDGET_CATEGORY_MAP[w.id] || 'equity') === selectedCategory);

  const router = useRouter();
  const rawVenue = String(router?.query?.venue || '').trim();
  const venueParam = /^[a-zA-Z0-9_-]{1,32}$/.test(rawVenue) ? rawVenue : '';
  const roomScheduleEmbedUrl = venueParam
    ? `https://smarter.poker/embed/daily-tournaments?venue=${encodeURIComponent(venueParam)}`
    : 'https://smarter.poker/embed/daily-tournaments?state=NV';

  const handleCopy = (widget) => {
    const code = getEmbedCode(widget);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(code);
      setCopiedId(widget.id);
      setTimeout(() => setCopiedId(null), 2500);
    }
    trackSeoFunnelEvent('seo_calculator_share_click', {
      toolSlug: 'embeds',
      widget: widget.id,
    });
  };

  const EMBEDS_FAQS = [
    {
      question: 'How Do I Embed The Smarter.Poker Odds Calculator On My Website?',
      answer:
        'Copy The Responsive HTML Iframe Snippet From This Portal And Paste It Into Your CMS Or HTML Page. It Automatically Adjusts To Mobile And Desktop Viewports With Zero API Keys Required.',
    },
    {
      question: 'Are Smarter.Poker Embeddable Poker Widgets Free For Commercial And Affiliate Sites?',
      answer:
        'Yes. All Smarter.Poker Widgets Are 100% Free To Embed On Poker Blogs, News Portals, Casino Affiliate Sites, And Media Publications.',
    },
    {
      question: 'Can I Customize The Theme Or Default Poker Game Variant For The Widget?',
      answer:
        'Yes. You Can Append URL Query Parameters Such As ?game=holdem, ?game=plo4, Or ?embed=true To Preselect Specific Variants And Lock Widget Dimensions.',
    },
    {
      question: 'Do These Widgets Require Any JavaScript Dependencies Or External Tracking Scripts?',
      answer:
        'No. Smarter.Poker Widgets Run Entirely Within Sandboxed Responsive Iframes, Requiring Zero External Scripts Or Client Libraries On Your Host Domain.',
    },
  ];

  const EMBEDS_SCHEMA = [
    schemas.organization,
    ...hubProductSchema({
      path: '/tools/embeds',
      name: 'Smarter.Poker Webmaster Widgets & Embed Distribution Center',
      description: 'Free embeddable poker widgets, odds calculators, ICM solvers, and GTO charts for poker webmasters, bloggers, and media sites.',
      applicationCategory: 'WebApplication',
      applicationSubCategory: 'DeveloperApplication',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Embed Widgets', '/tools/embeds'],
      ],
      faqs: EMBEDS_FAQS,
      howTo: {
        name: 'How To Embed Smarter.Poker Calculators On Your Website',
        description: `Step-by-step instructions for copying and embedding all ${WIDGETS.length} responsive poker calculators, ${PARTNER_BADGES.length} SVG badges, and ${STREAM_CHAT_COMMANDS.length} Nightbot stream commands into WordPress, Ghost, Substack, or custom HTML sites.`,
        steps: [
          {
            name: 'Select A Poker Widget Or Attribution Badge',
            text: `Choose from any of the fifty interactive poker calculators (Multiway Odds, ICM, GTO Preflop Ranges, Pot Odds, Push/Fold, Bankroll, Bounty, Winrate, Side Pot, Blind Structure, SPR, PLO Max Bet, Payouts, Rake, 3-Bet Sizing, Final Table Chop, Variance, Draw Outs, Poker Tax, Staking, Iso-Raise, Home Game Kit, Format Quiz, Board Texture, M-Ratio, Session Planner, Straddle EV, Hand Converter, Satellite Seat-Lock, Promo EV, Showdown Winner, Mixed-Game Placards, Poker IQ Test, Geometric Sizing, Late-Reg ICM, MTT Grind Planner, PLO Wrap Outs, Poker Trip Planner, Shot Clock, Table Selection, Winrate Confidence, Multiway All-In EV, Mystery Bounty Tracker, Bubble Factor Matrix, River Bluff-Catching, Multi-Street Barrel EV, Heads-Up Push/Fold Nash, Blind-Vs-Blind Explorer, Bankroll Shot-Taking Planner, Warmup & Cooldown Routine, or Home Game Tournament Director), ${PARTNER_BADGES.length} SVG attribution badges, or ${STREAM_CHAT_COMMANDS.length} Nightbot/StreamElements commands.`,
          },
          {
            name: 'Copy The Responsive Iframe Or Badge Snippet',
            text: 'Click the Copy Code button to copy the clean, sandboxed HTML5 iframe snippet or SVG badge with optimal responsive dimensions.',
          },
          {
            name: 'Paste Into Your Website CMS Or HTML Template',
            text: 'Paste the iframe snippet into your WordPress Custom HTML block, Webflow embed element, or static HTML template.',
          },
          {
            name: 'Test Live Responsiveness Across Desktop And Mobile',
            text: 'Preview your published page on mobile and desktop browsers to verify seamless touch interaction and automatic height scaling.',
          },
        ],
      },
    }),
    {
      '@type': 'ItemList',
      '@id': 'https://smarter.poker/tools/embeds#widget-list',
      name: 'Smarter.Poker Free Embeddable Poker Calculators & Solvers',
      numberOfItems: WIDGETS.length,
      itemListElement: WIDGETS.map((widget, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: widget.title,
        description: widget.description,
        url: widget.landerUrl,
      })),
    },
  ];

  return (
    <>
      <SEOHead
        title="Free Poker Widgets & Embeds"
        description="Free embeddable poker widgets for webmasters and rooms. Embed live odds calculators, ICM solvers, GTO charts, and schedules with one HTML iframe."
        canonical="https://smarter.poker/tools/embeds"
        jsonLd={EMBEDS_SCHEMA}
        ogImage="/api/og/tool-card?tool=embeds&title=Free+Poker+Widgets+And+Embeds&subtitle=Responsive+Iframe+Widgets+For+Odds+ICM+And+Preflop+Ranges&statLabel=WIDGETS&statValue=100%+FREE"
        markdownUrl="https://smarter.poker/tools/embeds.md"
      />

      <div style={{ minHeight: '100vh', background: '#0a0a14', color: '#fff', paddingBottom: '60px' }}>
        <UniversalHeader pageDepth={1} />

        <main style={{ maxWidth: '1000px', margin: '0 auto', padding: '40px 20px' }}>
          <header style={{ textAlign: 'center', marginBottom: '48px' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '6px 14px', borderRadius: '0px', background: 'rgba(78, 156, 255, 0.1)', border: '1px solid rgba(78, 156, 255, 0.25)', color: '#60a5fa', fontSize: '0.85rem', fontWeight: 600, marginBottom: '16px' }}>
              <Code size={14} /> Webmaster Distribution Portal
            </div>
            <h1 style={{ fontSize: '2.4rem', fontWeight: 800, margin: '0 0 16px 0', letterSpacing: '-0.02em' }}>
              Free Embeddable Poker Tools For Webmasters
            </h1>
            <p style={{ fontSize: '1.1rem', color: 'rgba(255, 255, 255, 0.75)', maxWidth: '720px', margin: '0 auto', lineHeight: 1.6 }}>
              Add Interactive, Responsive Poker Calculators And GTO Charts To Your Website, Poker Forum, Or Strategy Blog. All Widgets Are Completely Free To Use With Canonical Attribution.
            </p>
          </header>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '20px', marginBottom: '40px' }}>
            <div style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '0px', padding: '24px' }}>
              <Zap size={24} style={{ color: '#38bdf8', marginBottom: '12px' }} />
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, margin: '0 0 8px 0' }}>Zero Configuration Required</h3>
              <p style={{ margin: 0, fontSize: '0.92rem', color: 'rgba(255, 255, 255, 0.7)', lineHeight: 1.5 }}>
                Copy The HTML Snippet Directly Into Your WordPress Post, Ghost Blog, Or Custom CMS. Works Seamlessly Without External Script Dependencies.
              </p>
            </div>
            <div style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '0px', padding: '24px' }}>
              <ShieldCheck size={24} style={{ color: '#34d399', marginBottom: '12px' }} />
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, margin: '0 0 8px 0' }}>Mobile-Optimized & Responsive</h3>
              <p style={{ margin: 0, fontSize: '0.92rem', color: 'rgba(255, 255, 255, 0.7)', lineHeight: 1.5 }}>
                Each Calculator Dynamically Adapts To Desktop, Tablet, And Smartphone Screens With Lightning-Fast Sub-50ms Touch Response Times.
              </p>
            </div>
          </div>

          {/* Featured 1-Click Embeddable Poker Widget Builder */}
          <section
            aria-labelledby="featured-widget-builder-heading"
            data-testid="featured-embed-widget-builder"
            style={{
              background: '#0b1120',
              border: '1px solid #1e3a5f',
              borderRadius: '0px',
              padding: '24px',
              marginBottom: '40px',
              boxSizing: 'border-box',
              maxWidth: '100%',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '14px' }}>
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '4px' }}>
                  1-Click Webmaster Embed Builder
                </div>
                <h2 id="featured-widget-builder-heading" style={{ fontSize: '1.45rem', fontWeight: 800, margin: 0, color: '#f8fafc' }}>
                  Featured 1-Click Widget Builder
                </h2>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }} role="group" aria-label="Select Embed Height">
                {[560, 680, 800].map((px) => (
                  <button
                    key={px}
                    type="button"
                    onClick={() => setFeaturedHeight(px)}
                    style={{
                      minHeight: '44px',
                      padding: '8px 12px',
                      borderRadius: '0px',
                      border: featuredHeight === px ? '1px solid #38bdf8' : '1px solid #1e3a5f',
                      background: featuredHeight === px ? 'rgba(56, 189, 248, 0.18)' : '#07101f',
                      color: featuredHeight === px ? '#86daff' : '#cbd5e1',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {`${px}px Height`}
                  </button>
                ))}
              </div>
            </div>

            <p style={{ margin: '0 0 18px 0', fontSize: '0.94rem', color: '#cbd5e1', lineHeight: 1.55 }}>
              Pick One Of Our Top Three Embeddable Poker Widgets Below And Copy The Attribution-Ready Responsive HTML Iframe Snippet In One Click.
            </p>

            <div id="poker-room-schedule-badge" style={{ marginBottom: '20px' }}>
              <SmarterScheduleEmbedBox
                embedUrl={roomScheduleEmbedUrl}
                label={
                  venueParam
                    ? `Verified Live Schedule Widget For Venue #${venueParam}`
                    : 'Verified Live Poker Room Schedule Widget (For Casinos & Card Rooms)'
                }
                iframeTitle="Verified Live Schedule On Smarter.Poker"
                description="Paste This Zero-Cookie Iframe On Any Poker Room Website Or Home-Game Page To Display Live Verified Schedules Automatically. Append ?venue=ID To Preview Your Exact Room."
              />
            </div>

            <SmarterScheduleAlertBar
              variant="tool"
              label="Free Poker Widgets & Embeds"
              redirectPath="/tools/embeds"
            />

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '18px' }}>
              {FEATURED_EMBED_WIDGETS.map((item) => {
                const isSelected = activeFeaturedWidget.widgetSlug === item.widgetSlug;
                return (
                  <button
                    key={item.widgetSlug}
                    type="button"
                    onClick={() => {
                      setFeaturedSlug(item.widgetSlug);
                      setFeaturedHeight(item.height);
                      setFeaturedCopied(false);
                    }}
                    aria-pressed={isSelected}
                    style={{
                      textAlign: 'left',
                      minHeight: '44px',
                      padding: '14px',
                      borderRadius: '0px',
                      border: isSelected ? '1px solid #38bdf8' : '1px solid #1e3a5f',
                      background: isSelected ? 'rgba(37, 99, 235, 0.2)' : '#07101f',
                      color: '#f8fafc',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                    }}
                  >
                    <span style={{ fontSize: '0.95rem', fontWeight: 700, color: isSelected ? '#86daff' : '#f8fafc' }}>
                      {item.title}
                    </span>
                    <span style={{ fontSize: '0.8rem', color: '#94a3b8', lineHeight: 1.4 }}>
                      {item.tagline}
                    </span>
                  </button>
                );
              })}
            </div>

            <textarea
              readOnly
              value={featuredSnippet}
              aria-label={`Copy-Ready HTML Embed Snippet For ${activeFeaturedWidget.title}`}
              style={{
                width: '100%',
                minHeight: '108px',
                background: '#050a14',
                border: '1px solid #1e3a5f',
                borderRadius: '0px',
                padding: '12px',
                color: '#86daff',
                fontFamily: 'monospace',
                fontSize: '0.82rem',
                lineHeight: 1.5,
                resize: 'vertical',
                boxSizing: 'border-box',
                marginBottom: '12px',
              }}
            />

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
              <button
                type="button"
                data-testid="copy-embed-snippet-btn"
                onClick={handleCopyFeaturedSnippet}
                style={{
                  minHeight: '44px',
                  padding: '10px 18px',
                  borderRadius: '0px',
                  border: featuredCopied ? '1px solid #10b981' : '1px solid #38bdf8',
                  background: featuredCopied ? '#059669' : '#2563eb',
                  color: '#ffffff',
                  fontSize: '0.88rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                {featuredCopied ? (
                  <>
                    <Check size={15} /> Copied HTML Embed Code!
                  </>
                ) : (
                  <>
                    <Copy size={15} /> Copy HTML Embed Code
                  </>
                )}
              </button>
              <Link
                href={`/tools/${activeFeaturedWidget.widgetSlug}`}
                style={{
                  minHeight: '44px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.86rem',
                  fontWeight: 600,
                  color: '#38bdf8',
                  textDecoration: 'none',
                }}
              >
                Preview Full Tool Page <ExternalLink size={14} />
              </Link>
            </div>
          </section>

          <section aria-labelledby="available-widgets-heading">
            <h2 id="available-widgets-heading" style={{ fontSize: '1.6rem', fontWeight: 700, marginBottom: '16px' }}>
              Available Embeddable Widgets
            </h2>

            {/* Partner Attribution & Multi-Format Configuration Bar */}
            <div
              style={{
                background: 'rgba(56, 189, 248, 0.04)',
                border: '1px solid rgba(56, 189, 248, 0.22)',
                borderRadius: '0px',
                padding: '20px',
                marginBottom: '24px',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ flex: '1 1 260px' }}>
                  <label
                    htmlFor="partner-domain-input"
                    style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#38bdf8', marginBottom: '6px' }}
                  >
                    Optional Partner Domain For Referral Attribution (UTM Source)
                  </label>
                  <input
                    id="partner-domain-input"
                    type="text"
                    value={partnerDomain}
                    onChange={(e) => setPartnerDomain(e.target.value)}
                    placeholder="Enter Your Domain Or Club Name"
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: '0px',
                      background: '#06060c',
                      border: '1px solid rgba(255, 255, 255, 0.16)',
                      color: '#f8fafc',
                      fontSize: '0.88rem',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
                <div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#94a3b8', marginBottom: '6px' }}>
                    Embed Snippet Format
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {[
                      { id: 'iframe', label: 'HTML5 Iframe' },
                      { id: 'sdk', label: '1-Line JS SDK' },
                      { id: 'react', label: 'React / Next.js' },
                      { id: 'oembed', label: 'OEmbed 1.0 URL' },
                      { id: 'markdown', label: 'Markdown / Substack' },
                      { id: 'bbcode', label: 'Forum BBCode' },
                    ].map((fmt) => (
                      <button
                        key={fmt.id}
                        type="button"
                        onClick={() => setEmbedFormat(fmt.id)}
                        style={{
                          padding: '7px 12px',
                          borderRadius: '0px',
                          border: embedFormat === fmt.id ? '1px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.12)',
                          background: embedFormat === fmt.id ? 'rgba(56, 189, 248, 0.18)' : 'rgba(255, 255, 255, 0.03)',
                          color: embedFormat === fmt.id ? '#38bdf8' : '#cbd5e1',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {fmt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {[
                  { id: 'all', label: `All Widgets (${WIDGETS.length})` },
                  { id: 'equity', label: `Equity & Preflop (${WIDGETS.filter((w) => (WIDGET_CATEGORY_MAP[w.id] || 'equity') === 'equity').length})` },
                  { id: 'tournament', label: `Tournament & ICM (${WIDGETS.filter((w) => WIDGET_CATEGORY_MAP[w.id] === 'tournament').length})` },
                  { id: 'cash', label: `Cash Game & Rake (${WIDGETS.filter((w) => WIDGET_CATEGORY_MAP[w.id] === 'cash').length})` },
                  { id: 'bankroll', label: `Bankroll, Tax & Home Game (${WIDGETS.filter((w) => WIDGET_CATEGORY_MAP[w.id] === 'bankroll').length})` },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '0px',
                      border: selectedCategory === cat.id ? '1px solid #60a5fa' : '1px solid rgba(255, 255, 255, 0.1)',
                      background: selectedCategory === cat.id ? 'rgba(96, 165, 250, 0.16)' : 'transparent',
                      color: selectedCategory === cat.id ? '#93c5fd' : '#94a3b8',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
              {visibleWidgets.map((widget) => {
                const code = getEmbedCode(widget);
                const isCopied = copiedId === widget.id;

                return (
                  <article
                    key={widget.id}
                    style={{
                      background: 'rgba(255, 255, 255, 0.02)',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      borderRadius: '0px',
                      padding: '28px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
                      <h3 style={{ fontSize: '1.35rem', fontWeight: 700, margin: 0 }}>{widget.title}</h3>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => setPreviewWidgetId(previewWidgetId === widget.id ? null : widget.id)}
                          style={{
                            padding: '5px 11px',
                            borderRadius: '0px',
                            border: '1px solid rgba(56, 189, 248, 0.35)',
                            background: previewWidgetId === widget.id ? 'rgba(56, 189, 248, 0.22)' : 'rgba(56, 189, 248, 0.08)',
                            color: '#7dd3fc',
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          {previewWidgetId === widget.id ? 'Hide Inline Preview' : 'Test Inline Preview'}
                        </button>
                        <Link
                          href={widget.landerUrl}
                          target="_blank"
                          rel="noopener"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.88rem', color: '#60a5fa', textDecoration: 'none' }}
                        >
                          Open Full Tool <ExternalLink size={14} />
                        </Link>
                      </div>
                    </div>

                    <p style={{ fontSize: '0.95rem', color: 'rgba(255, 255, 255, 0.75)', lineHeight: 1.5, margin: '0 0 16px 0' }}>
                      {widget.description}
                    </p>

                    {previewWidgetId === widget.id && (
                      <div style={{ marginBottom: '16px', borderRadius: '0px', overflow: 'hidden', border: '1px solid rgba(56, 189, 248, 0.28)', background: '#050811' }}>
                        <iframe
                          src={widget.embedUrl}
                          width="100%"
                          height={widget.height}
                          style={{ border: 0, display: 'block', maxWidth: '100%' }}
                          loading="lazy"
                          title={`Live Preview: ${widget.title}`}
                        />
                      </div>
                    )}

                    <div style={{ position: 'relative' }}>
                      <textarea
                        readOnly
                        value={code}
                        aria-label={`HTML Embed Code for ${widget.title}`}
                        style={{
                          width: '100%',
                          height: '90px',
                          background: '#06060c',
                          border: '1px solid rgba(255, 255, 255, 0.12)',
                          borderRadius: '0px',
                          padding: '12px',
                          color: '#86daff',
                          fontFamily: 'monospace',
                          fontSize: '0.85rem',
                          resize: 'none',
                          boxSizing: 'border-box',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => handleCopy(widget)}
                        style={{
                          position: 'absolute',
                          top: '10px',
                          right: '10px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          background: isCopied ? '#059669' : '#2563eb',
                          color: '#fff',
                          border: 0,
                          borderRadius: '0px',
                          padding: '6px 12px',
                          fontSize: '0.82rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {isCopied ? (
                          <>
                            <Check size={14} /> Copied!
                          </>
                        ) : (
                          <>
                            <Copy size={14} /> Copy Embed Code
                          </>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <div style={{ marginTop: '36px' }}>
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-embeds"
              redirectPath="/tools/embeds"
            />
          </div>

          {/* Verified Partner & Venue SVG Backlink Badges */}
          <section aria-labelledby="partner-badges-heading" style={{ marginTop: '48px' }}>
            <h2 id="partner-badges-heading" style={{ fontSize: '1.6rem', fontWeight: 700, marginBottom: '12px' }}>
              Verified Partner, Venue & Media Attribution Badges
            </h2>
            <p style={{ fontSize: '0.96rem', color: 'rgba(255, 255, 255, 0.72)', lineHeight: 1.6, marginBottom: '24px' }}>
              Card Rooms, Club Operators, Strategy Bloggers, And Journalists Can Embed These Lightweight Dynamic SVG Badges On Their Websites, Footers, Or GitHub Readmes With Direct Canonical Attribution.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {partnerBadges.map((badge) => {
                const badgeSnippet = `<a href="${badge.targetUrl}" target="_blank" rel="noopener" title="${badge.altText}"><img src="${badge.badgeUrl}" alt="${badge.altText}" height="28" /></a>`;
                const isBadgeCopied = copiedId === badge.id;
                return (
                  <article
                    key={badge.id}
                    style={{
                      background: 'rgba(255, 255, 255, 0.02)',
                      border: '1px solid rgba(56, 189, 248, 0.18)',
                      borderRadius: '0px',
                      padding: '22px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '10px' }}>
                      <h3 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0 }}>{badge.title}</h3>
                      <img src={badge.badgeUrl} alt={badge.altText} height="28" style={{ display: 'block' }} />
                    </div>
                    <p style={{ fontSize: '0.9rem', color: 'rgba(255, 255, 255, 0.72)', margin: '0 0 12px 0' }}>
                      {badge.description}
                    </p>
                    <div style={{ position: 'relative' }}>
                      <textarea
                        readOnly
                        value={badgeSnippet}
                        aria-label={`HTML Badge Embed Code for ${badge.title}`}
                        style={{
                          width: '100%',
                          height: '64px',
                          background: '#06060c',
                          border: '1px solid rgba(255, 255, 255, 0.12)',
                          borderRadius: '0px',
                          padding: '10px',
                          color: '#7dd3fc',
                          fontFamily: 'monospace',
                          fontSize: '0.82rem',
                          resize: 'none',
                          boxSizing: 'border-box',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof navigator !== 'undefined' && navigator.clipboard) {
                            navigator.clipboard.writeText(badgeSnippet);
                            setCopiedId(badge.id);
                            setTimeout(() => setCopiedId(null), 2500);
                          }
                        }}
                        style={{
                          position: 'absolute',
                          top: '10px',
                          right: '10px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          background: isBadgeCopied ? '#059669' : '#1f6feb',
                          color: '#fff',
                          border: 0,
                          borderRadius: '0px',
                          padding: '6px 12px',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {isBadgeCopied ? (
                          <>
                            <Check size={14} /> Copied!
                          </>
                        ) : (
                          <>
                            <Copy size={14} /> Copy Badge HTML
                          </>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* Twitch, YouTube & Kick Streamer Chatbot Commands */}
          <section aria-labelledby="streamer-commands-heading" style={{ marginTop: '48px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
              <h2 id="streamer-commands-heading" style={{ fontSize: '1.6rem', fontWeight: 700, margin: 0 }}>
                44 Twitch, YouTube &amp; Kick Streamer Chatbot Commands (Nightbot / StreamElements)
              </h2>
              <div style={{ display: 'flex', gap: '8px' }}>
                {[
                  { id: 'nightbot', label: 'Nightbot' },
                  { id: 'streamelements', label: 'StreamElements' },
                  { id: 'fossabot', label: 'Fossabot' },
                ].map((plat) => (
                  <button
                    key={plat.id}
                    type="button"
                    onClick={() => setBotPlatform(plat.id)}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '0px',
                      border: botPlatform === plat.id ? '1px solid #38bdf8' : '1px solid rgba(148, 184, 224, 0.28)',
                      background: botPlatform === plat.id ? 'rgba(56, 189, 248, 0.18)' : 'rgba(255, 255, 255, 0.03)',
                      color: botPlatform === plat.id ? '#ffffff' : '#94a3b8',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {plat.label}
                  </button>
                ))}
              </div>
            </div>
            <p style={{ fontSize: '0.96rem', color: 'rgba(255, 255, 255, 0.72)', lineHeight: 1.6, marginBottom: '24px' }}>
              Add All 44 Instant Live Poker Equity, Pot Odds, ICM Bubble Factors, Final Table Chop, Variance, Draw Outs, US Poker Tax, Staking Markup, Limper Isolation, Series Survival Guides, Flop Board Texture, Harrington M-Ratio, Straddle &amp; Bomb Pot EV, Satellite Bubble Factor, Bad Beat Jackpot EV, Seat Position Ranges, Poker Math Formulas, GTO IQ Test, PLO Max Bet Math, Omaha Straight Wraps (!Wrap), Late-Registration ICM (!Latereg), Winrate Confidence Intervals (!Confidence), Festival Trip Overhead (!Trip), Geometric 2e/3e Sizing (!Geo), Live Table Selection (!Table), Player Archetype Exploits (!Exploit), International Poker Destinations (!Intl), Multiway All-In EV (!3way), Mystery Bounty Pool (!Mystery), Pairwise Bubble Factors (!Bf), River Bluff-Catching (!Bluffcatch), Triple-Barrel EV (!Barrel), Heads-Up Nash (!HU), Blind-Vs-Blind (!Bvb), Bankroll Shot-Taking (!Shot), Equations Encyclopedia (!Formula), Travel Corridors (!Corridor), And Official TDA Floor Rulings Commands Directly To Your Stream Chat. Viewers Type The Command In Chat And Receive An Instant Sub-380-Character Mathematical Answer With Canonical Attribution.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '16px' }}>
              {STREAM_CHAT_COMMANDS.map((cmdItem) => {
                const isCmdCopied = copiedId === cmdItem.id;
                const botSyntax = getBotSyntax(cmdItem);
                return (
                  <article
                    key={cmdItem.id}
                    style={{
                      background: 'rgba(255, 255, 255, 0.02)',
                      border: '1px solid rgba(148, 184, 224, 0.28)',
                      borderRadius: '0px',
                      padding: '20px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '4px 10px',
                          borderRadius: '0px',
                          background: 'rgba(56, 189, 248, 0.14)',
                          border: '1px solid rgba(56, 189, 248, 0.35)',
                          color: '#38bdf8',
                          fontFamily: 'monospace',
                          fontWeight: 700,
                          fontSize: '0.92rem',
                        }}
                      >
                        {cmdItem.command}
                      </span>
                      <Link
                        href={cmdItem.toolUrl}
                        style={{ fontSize: '0.8rem', color: '#60a5fa', textDecoration: 'none', fontWeight: 600 }}
                      >
                        Open Tool &rarr;
                      </Link>
                    </div>
                    <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: '0 0 10px 0', color: '#f8fafc' }}>
                      {cmdItem.title}
                    </h3>
                    <div style={{ position: 'relative' }}>
                      <textarea
                        readOnly
                        value={botSyntax}
                        aria-label={`Nightbot Command Syntax for ${cmdItem.command}`}
                        style={{
                          width: '100%',
                          height: '58px',
                          background: '#06060c',
                          border: '1px solid rgba(255, 255, 255, 0.12)',
                          borderRadius: '0px',
                          padding: '8px 10px',
                          color: '#e2e8f0',
                          fontFamily: 'monospace',
                          fontSize: '0.78rem',
                          resize: 'none',
                          boxSizing: 'border-box',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof navigator !== 'undefined' && navigator.clipboard) {
                            navigator.clipboard.writeText(botSyntax);
                            setCopiedId(cmdItem.id);
                            setTimeout(() => setCopiedId(null), 2500);
                          }
                        }}
                        style={{
                          marginTop: '8px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          background: isCmdCopied ? '#059669' : '#1d4ed8',
                          color: '#fff',
                          border: 0,
                          borderRadius: '0px',
                          padding: '6px 12px',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {isCmdCopied ? (
                          <>
                            <Check size={13} /> Copied Nightbot Syntax!
                          </>
                        ) : (
                          <>
                            <Copy size={13} /> Copy Nightbot Command
                          </>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* 12-Item Dead-Tool Replacement & Webmaster Migration Matrix */}
          <section aria-labelledby="dead-tool-replacements-heading" style={{ marginTop: '48px' }}>
            <h2 id="dead-tool-replacements-heading" style={{ fontSize: '1.6rem', fontWeight: 700, marginBottom: '12px' }}>
              Legacy &amp; Discontinued Poker Tool Replacement Matrix (12 Drop-In Upgrades)
            </h2>
            <p style={{ fontSize: '0.96rem', color: 'rgba(255, 255, 255, 0.72)', lineHeight: 1.6, marginBottom: '24px' }}>
              Maintaining A Poker Strategy Guide, University Syllabus, Or Forum Resource Thread With Broken Links To Discontinued Software? Replace Retired Tools With Free, Zero-Install Browser Calculators And Copy The Clean HTML Anchor Snippet Below.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
              {DEAD_TOOL_REPLACEMENTS.map((item) => {
                const anchorHtml = `<a href="${item.replacementUrl}" target="_blank" rel="noopener">${item.recommendedAnchorText}</a>`;
                const copyKey = `dead-${item.id}`;
                const isDeadCopied = copiedId === copyKey;
                return (
                  <article
                    key={item.id}
                    style={{
                      background: 'rgba(255, 255, 255, 0.02)',
                      border: '1px solid rgba(148, 184, 224, 0.28)',
                      borderRadius: '0px',
                      padding: '20px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                        <span
                          style={{
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            padding: '3px 8px',
                            borderRadius: '0px',
                            background: 'rgba(56, 189, 248, 0.14)',
                            color: '#38bdf8',
                          }}
                        >
                          {item.category}
                        </span>
                        <Link
                          href={item.replacementUrl}
                          style={{ fontSize: '0.8rem', color: '#60a5fa', textDecoration: 'none', fontWeight: 600 }}
                        >
                          Live Tool &rarr;
                        </Link>
                      </div>
                      <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 6px 0', color: '#f8fafc' }}>
                        {item.legacyToolName}
                      </h3>
                      <p style={{ fontSize: '0.84rem', color: 'rgba(255, 255, 255, 0.65)', margin: 0, lineHeight: 1.5 }}>
                        {item.status}
                      </p>
                    </div>
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof navigator !== 'undefined' && navigator.clipboard) {
                            navigator.clipboard.writeText(anchorHtml);
                            setCopiedId(copyKey);
                            setTimeout(() => setCopiedId(null), 2500);
                          }
                        }}
                        style={{
                          width: '100%',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                          background: isDeadCopied ? '#059669' : 'rgba(56, 189, 248, 0.14)',
                          border: '1px solid rgba(56, 189, 248, 0.35)',
                          color: isDeadCopied ? '#fff' : '#38bdf8',
                          borderRadius: '0px',
                          padding: '7px 12px',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {isDeadCopied ? (
                          <>
                            <Check size={13} /> Copied Replacement Link!
                          </>
                        ) : (
                          <>
                            <Copy size={13} /> Copy Replacement HTML Link
                          </>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* Open Datasets, JSON Feed & Syndication APIs */}
          <section
            aria-labelledby="syndication-apis-heading"
            style={{
              marginTop: '48px',
              padding: '24px',
              background: 'rgba(16, 185, 129, 0.04)',
              border: '1px solid rgba(16, 185, 129, 0.25)',
              borderRadius: '0px',
            }}
          >
            <h2 id="syndication-apis-heading" style={{ fontSize: '1.35rem', fontWeight: 700, margin: '0 0 10px 0', color: '#34d399' }}>
              Open Datasets, JSON Feed 1.1 & Multilingual Syndication APIs
            </h2>
            <p style={{ fontSize: '0.92rem', color: 'rgba(255, 255, 255, 0.78)', lineHeight: 1.55, margin: '0 0 16px 0' }}>
              Developers, Academic Researchers, And International Poker Portals Can Ingest Smarter.Poker Citations, Structured Datasets, Zenodo/DataCite Metadata, And Localized Embeds In 7 Languages Directly Via REST Or MCP:
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <a
                href="/api/datasets/catalog"
                style={{
                  padding: '8px 14px',
                  background: '#064e3b',
                  border: '1px solid #10b981',
                  borderRadius: '0px',
                  color: '#ecfdf5',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                Open Dataset Catalog API
              </a>
              <a
                href="/api/datasets/catalog?format=cff"
                style={{
                  padding: '8px 14px',
                  background: '#0f172a',
                  border: '1px solid #38bdf8',
                  borderRadius: '0px',
                  color: '#bae6fd',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                Academic Citation File Format Manifest
              </a>
              <a
                href="/api/feeds/research"
                style={{
                  padding: '8px 14px',
                  background: '#0f172a',
                  border: '1px solid #38bdf8',
                  borderRadius: '0px',
                  color: '#bae6fd',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                Research & Calculator JSON Feed 1.1
              </a>
              <a
                href="/api/seo/outreach-generator"
                style={{
                  padding: '8px 14px',
                  background: '#0f172a',
                  border: '1px solid #38bdf8',
                  borderRadius: '0px',
                  color: '#e2e8f0',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                Multilingual Outreach & Snippet Generator API
              </a>
              <a
                href="/api/ai/backlink-opportunities"
                style={{
                  padding: '8px 14px',
                  background: '#0f172a',
                  border: '1px solid rgba(148, 184, 224, 0.35)',
                  borderRadius: '0px',
                  color: '#38bdf8',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                AI Backlink & Citation Catalog API
              </a>
              <a
                href="/api/seo/oembed?mode=catalog"
                style={{
                  padding: '8px 14px',
                  background: '#0f172a',
                  border: '1px solid #38bdf8',
                  borderRadius: '0px',
                  color: '#bae6fd',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                OEmbed 1.0 & Partner Manifest API
              </a>
              <a
                href="/embed-sdk.js"
                style={{
                  padding: '8px 14px',
                  background: '#0f172a',
                  border: '1px solid #10b981',
                  borderRadius: '0px',
                  color: '#a7f3d0',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                One-Line JS Widget SDK
              </a>
            </div>
          </section>
          {/* Frequently Asked Questions */}
          <section
            aria-label="Frequently Asked Questions"
            style={{
              marginTop: '40px',
              padding: '24px',
              background: '#0d1117',
              border: '1px solid #30363d',
              borderRadius: '0px',
            }}
          >
            <h2
              style={{
                fontSize: '1.25rem',
                fontWeight: 700,
                color: '#f0f6fc',
                margin: '0 0 16px 0',
              }}
            >
              Frequently Asked Questions
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {EMBEDS_FAQS.map((faq, idx) => (
                <details
                  key={idx}
                  style={{
                    background: '#161b22',
                    border: '1px solid #30363d',
                    borderRadius: '0px',
                    padding: '12px 16px',
                    color: '#f0f6fc',
                  }}
                >
                  <summary
                    style={{
                      fontWeight: 600,
                      fontSize: '0.95rem',
                      cursor: 'pointer',
                      color: '#58a6ff',
                      outline: 'none',
                    }}
                  >
                    {faq.question}
                  </summary>
                  <p
                    style={{
                      margin: '10px 0 0',
                      fontSize: '0.88rem',
                      lineHeight: 1.6,
                      color: '#8b949e',
                    }}
                  >
                    {faq.answer}
                  </p>
                </details>
              ))}
            </div>
          </section>

          {/* Related Free Poker Ecosystem Hubs */}
          <section
            aria-label="Related Free Poker Tools And Freerolls"
            style={{
              marginTop: '40px',
              padding: '24px',
              background: '#0d1117',
              border: '1px solid #30363d',
              borderRadius: '0px',
            }}
          >
            <h2
              style={{
                fontSize: '1.25rem',
                fontWeight: 700,
                color: '#f0f6fc',
                margin: '0 0 16px 0',
              }}
            >
              Related Free Poker Ecosystem Hubs
            </h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <Link
                href="/tools"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '8px 14px',
                  background: 'rgba(56, 189, 248, 0.14)',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  borderRadius: '0px',
                  color: '#38bdf8',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                Explore All 52 Free Poker Calculators
              </Link>
              <Link
                href="/compare"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '8px 14px',
                  background: 'rgba(88, 166, 255, 0.12)',
                  border: '1px solid rgba(88, 166, 255, 0.3)',
                  borderRadius: '0px',
                  color: '#58a6ff',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                Compare Free Poker Tools Vs. Paid Software
              </Link>
              <Link
                href="/freerolls"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '8px 14px',
                  background: 'rgba(0, 230, 118, 0.12)',
                  border: '1px solid rgba(0, 230, 118, 0.3)',
                  borderRadius: '0px',
                  color: '#00e676',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                Play Five Free Daily Poker Tournaments
              </Link>
              <Link
                href="/rules"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '8px 14px',
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '0px',
                  color: '#f0f6fc',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                30 Official TDA &amp; Cash Rules
              </Link>
              <Link
                href="/games"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '8px 14px',
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '0px',
                  color: '#f0f6fc',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                15 Poker Variants &amp; Mixed Games
              </Link>
              <Link
                href="/learn/poker-hand-rankings"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '8px 14px',
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '0px',
                  color: '#f0f6fc',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                Poker Hand Rankings Cheat Sheet
              </Link>
              <Link
                href="/poker-rooms/guides"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '8px 14px',
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '0px',
                  color: '#f0f6fc',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                12 US Regional Poker Market Guides
              </Link>
              <Link
                href="/research"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '8px 14px',
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '0px',
                  color: '#f0f6fc',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                15 Poker Research Pages
              </Link>
              <Link
                href="/tools/poker-odds-calculator"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '8px 14px',
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '0px',
                  color: '#f0f6fc',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                Poker Odds Calculator
              </Link>
              <Link
                href="/tools/icm-calculator"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '8px 14px',
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '0px',
                  color: '#f0f6fc',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                Tournament ICM Calculator
              </Link>
              <Link
                href="/embed/poker-academy-spot"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '8px 14px',
                  background: 'rgba(56, 189, 248, 0.12)',
                  border: '1px solid rgba(56, 189, 248, 0.4)',
                  borderRadius: '0px',
                  color: '#bae6fd',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                Free Poker Academy 3-Spot Widget
              </Link>
            </div>
          </section>

          <SmarterConversionCta
            compact
            eyebrow="Free Smarter.Poker Account"
            title="Unlock All 52 Poker Calculators, 107 GTO Drills & Live Room Data"
            description={`Create A Free Smarter.Poker Account To Save Custom Calculator Presets, Track Bankroll Sessions, And Access ${roomLabel} Poker Rooms.`}
            primaryLabel="Create Free Account"
            primaryHref="/auth/signup?redirect=/tools/embeds&src=tools-embeds"
            secondaryLabel="Sign In"
            secondaryHref="/auth/login?redirect=/tools/embeds"
          />

          <CitationBacklinkBox
            title="Smarter.Poker Free Embeddable Poker Calculators & Streamer Bot API"
            canonicalUrl="https://smarter.poker/tools/embeds"
            badgeType="gto"
            badgeLabel="Embed Widgets Portal"
            badgeValue="51 Widgets + 16 Badges + 44 Bot Commands"
            summary="Free Responsive Iframe Widgets, 1-Line JS SDK, 16 SVG Attribution Badges, And 44 Nightbot And StreamElements Chatbot Commands For Poker Webmasters And Streamers."
            slug="poker-embeds-and-widgets"
          />

          <AiPromptLauncher
            title="Smarter.Poker Free Embeddable Poker Calculators & Streamer Bot API"
            canonicalUrl="https://smarter.poker/tools/embeds"
            markdownUrl="https://smarter.poker/tools/embeds.md"
          />
        </main>
      </div>
    </>
  );
}

// The venueStats prop is the room-count read every component on this page states.
export default withPageVenueStats(WebmasterEmbedPortal);
