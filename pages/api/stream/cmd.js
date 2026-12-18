/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  GET /api/stream/cmd
 *  Twitch / YouTube Streamer Chatbot (Nightbot / StreamElements / Fossabot)
 *  & OBS Browser-Source Overlay Endpoint
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Returns concise single-line text/plain responses (< 380 chars) for live
 * stream chat bots with canonical https://smarter.poker/tools/... attribution
 * links, or structured JSON when ?format=json is requested.
 *
 * Supported Commands (?cmd=...):
 * - odds     : Preflop matchup & draw equity (!odds AA vs KK)
 * - potodds  : Pot odds & Minimum Defense Frequency (!potodds 100 50)
 * - pushfold : Short-stack Nash equilibrium push/fold (!pushfold 10bb BTN)
 * - icm      : Final table ICM bubble factor & risk premium (!icm)
 * - bounty   : PKO & Mystery Bounty chip equivalent (!bounty)
 * - winrate  : Bankroll Risk of Ruin & win-rate variance (!winrate)
 * - help     : Command summary & setup link
 */

import { HAND_MATCHUPS, getMatchupBySlug } from '../../../src/content/learn/matchups.js';
import { SERIES_GUIDES, getSeriesGuideBySlug } from '../../../src/content/guides/seriesGuides.js';
import { recordSeoTelemetryEvent } from '../seo/referral-stats.js';
import { formatBubbleFactor as formatSatelliteBubbleFactor, solveSatelliteSpot } from '../../../src/lib/poker/satelliteIcm.mjs';
// calculator-audit B2
import { bountyStreamLine } from '../../../src/lib/poker/tools/bounty-calculator.mjs';
import { mysteryStreamLine } from '../../../src/lib/poker/tools/mystery-bounty-tracker.mjs';
import { threeBetStreamLine } from '../../../src/lib/poker/tools/3bet-calculator.mjs';
import { isoStreamLine } from '../../../src/lib/poker/tools/iso-calculator.mjs';

// calculator-audit A1
import { solveLateRegSpot } from '../../../src/lib/poker/tools/late-reg-calculator.mjs';

// calculator-audit D2
import { formatRakeDollars, formatRakeNumber, solveRakeSpot } from '../../../src/lib/poker/tools/rake-calculator.mjs';
import { formatRatio as formatStraddleRatio, formatStraddleNumber, solveStraddleSpot } from '../../../src/lib/poker/tools/straddle-calculator.mjs';

// calculator-audit E1
import { solveBankroll } from '../../../src/lib/poker/tools/bankroll-calculator.mjs';
import { solveVariance } from '../../../src/lib/poker/tools/variance-calculator.mjs';
import { solveWinrateConfidence } from '../../../src/lib/poker/tools/winrate-confidence-calculator.mjs';
import { solveStaking } from '../../../src/lib/poker/tools/staking-calculator.mjs';

// calculator-audit F1
import { tableEstimate, TABLE_RULE_SHORT } from '../../../src/lib/poker/tools/table-selection-calculator.mjs';
import { tripBudget } from '../../../src/lib/poker/tools/poker-trip-planner.mjs';

// calculator-audit A2
import { parseChopQuery, solveChop } from '../../../src/lib/poker/tools/chop-calculator.mjs';
import { solveMRatio } from '../../../src/lib/poker/tools/m-ratio-calculator.mjs';
import { BUBBLE_FACTOR_DEFAULTS, pairwiseBubbleFactor, solveStreamBubbleFactor } from '../../../src/lib/poker/tools/bubble-factor-calculator.mjs';

// calculator-audit D1
import { ploHeadsUpLadder } from '../../../src/lib/poker/tools/plo-bet-calculator.mjs';
import { solveGeometric } from '../../../src/lib/poker/tools/geometric-bet-calculator.mjs';
import { mdfLine } from '../../../src/lib/poker/tools/multi-street-ev-calculator.mjs';

// calculator-audit E2
import { estimatePokerTax } from '../../../src/lib/poker/tools/poker-tax-calculator.mjs';
import { describePromoEv, solvePromoEv } from '../../../src/lib/poker/tools/promo-ev-calculator.mjs';
import { describeShotPlan, solveShotPlan } from '../../../src/lib/poker/tools/shot-taking-calculator.mjs';

// calculator-audit C1
import { ploWrapAnswer } from '../../../src/lib/poker/tools/plo-outs-calculator.mjs';
import { solveOutsSpot } from '../../../src/lib/poker/tools/outs-calculator.mjs';
import { classEquityLine, classWinLine, drawLine } from '../../../src/lib/poker/tools/poker-odds-calculator.mjs';
import { solvePotOdds } from '../../../src/lib/poker/tools/pot-odds-calculator.mjs';
import { solveBluffCatch } from '../../../src/lib/poker/tools/bluff-catching-calculator.mjs';
import { solveMultiwayAllIn } from '../../../src/lib/poker/tools/multiway-all-in-calculator.mjs';
import { analyzeFlop, guidelineLine } from '../../../src/lib/poker/tools/board-texture-analyzer.mjs';

// calculator-audit B1
import { PUSH_FOLD_POSITION_KEYS, normalizePushFoldPosition, solvePushFold } from '../../../src/lib/poker/tools/push-fold-calculator.mjs';
import { solveHeadsUpPushFold } from '../../../src/lib/poker/tools/heads-up-push-fold-calculator.mjs';
import { solveBlindVsBlind } from '../../../src/lib/poker/tools/blind-vs-blind-calculator.mjs';

export const STREAMER_BOT_COMMANDS = [
  {
    command: '!odds',
    description: 'Preflop All-In Equity & Postflop Draw Odds With Canonical Calculator Link',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=odds&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=odds&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/poker-odds-calculator',
  },
  {
    command: '!potodds',
    description: 'Instant Pot Odds Required Equity (%) & Minimum Defense Frequency (MDF %)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=potodds&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=potodds&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/pot-odds-calculator',
  },
  {
    command: '!pushfold',
    description: 'Short-Stack (1BB To 20BB) Push/Fold Chart By Seat: Heads-Up Nash For SB, Approximate For Other Seats (!pushfold 10 btn)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=pushfold&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=pushfold&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/push-fold-calculator',
  },
  {
    command: '!icm',
    description: 'Tournament ICM Bubble Factor & Final Table Risk Premium Reference',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=icm&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=icm&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/icm-calculator',
  },
  {
    command: '!bounty',
    description: 'PKO & Mystery Bounty Chip Conversion (!bounty 100 = $100 Bounty, 20,000 Stack, $50 Regular Pool Per Entry)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=bounty&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=bounty&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/bounty-calculator',
  },
  {
    command: '!winrate',
    description: 'Poker Win-Rate Confidence Interval & Risk-Of-Ruin Bankroll Calculator',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=winrate&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=winrate&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/poker-winrate-calculator',
  },
  {
    command: '!plo',
    description: 'Pot-Limit Omaha (PLO) Maximum Raise Formula (3x + Trail + Pot) & Bomb Pot Math',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=plo&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=plo&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/plo-bet-calculator',
  },
  {
    command: '!rake',
    description: 'Live Cash Game Rake Vs. Timed Seat Estimate In $/Hr And BB/100 (!rake 3 5 1 = Big Blind, Cap, Promo Drop)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=rake&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=rake&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/rake-calculator',
  },
  {
    command: '!3bet',
    description: 'Standard-Rule IP/OOP Preflop 3-Bet, Squeeze & 4-Bet Sizing With MDF',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=3bet&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=3bet&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/3bet-calculator',
  },
  {
    command: '!rule',
    description: 'Official Poker TDA & Robert\'s Rules Of Poker (RROP) Floor Rulings Lookup',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=rule&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=rule&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/rules',
  },
  {
    command: '!chop',
    description: 'Final Table ICM Chop Vs. Chip Chop Deal Payouts (!chop 50000,30000,20000 5000,3000,2000)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=chop&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=chop&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/chop-calculator',
  },
  {
    command: '!outs',
    description: 'Exact Hypergeometric Turn %, River % & Flop-To-River Draw Odds (!outs 9)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=outs&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=outs&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/outs-calculator',
  },
  {
    command: '!variance',
    description: 'Poker Win-Rate EV, 95% Confidence Interval & Loss Probability (!variance 5 85 100000)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=variance&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=variance&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/variance-calculator',
  },
  {
    command: '!matchup',
    description: 'Exact Preflop Hand-Vs-Hand Win/Tie/Loss Equity (!matchup aa-vs-kk or !matchup AKs QQ)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=matchup&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=matchup&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/learn/matchups',
  },
  {
    command: '!tax',
    description: 'US Poker Tax Estimator (Schedule A Session Cap Vs Schedule C Pro & IRS Form W-2G Check, Tax Year 2026 Single Filer Brackets, 90% Loss Rule)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=tax&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=tax&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/poker-tax-calculator',
  },
  {
    command: '!stake',
    description: 'Tournament Staking & Markup Split Calculator (Share Cost, Breakeven ROI & Payout Splits)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=stake&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=stake&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/staking-calculator',
  },
  {
    command: '!iso',
    description: 'Pre-Flop Limper Isolation Raise Sizing, Standard Sizing Rule (!iso 2 oop live) & Flop SPR',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=iso&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=iso&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/iso-calculator',
  },
  {
    command: '!series',
    description: 'Major Poker Series Strategy & Structure Guide (!series wsop-las-vegas or !series wpt)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=series&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=series&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/poker-series/guides',
  },
  {
    command: '!board',
    description: 'Flop Board Texture, Draw Density & Rule-Of-Thumb C-Bet Guideline (!board AsKh7d or !board QsJsTs)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=board&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=board&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/board-texture-analyzer',
  },
  {
    command: '!mratio',
    description: 'Harrington Tournament M-Ratio, Effective M & Zone Classification (!mratio 25000 500 1000 1000)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=mratio&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=mratio&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/m-ratio-calculator',
  },
  {
    command: '!straddle',
    description: 'Live Cash Game Straddle & Double-Board Bomb Pot EV Math (!straddle 1/3)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=straddle&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=straddle&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/straddle-calculator',
  },
  {
    command: '!sat',
    description: 'Satellite Seat Probability, Bubble Factor & Calling Equity, Exact ICM (!sat 12 10 or !sat 12 10 45000 600000)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=sat&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=sat&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/satellite-calculator',
  },
  {
    command: '!bbj',
    description: 'Bad Beat Jackpot Breakeven Pool & High-Hand Promo EV Math (!bbj 250000)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=bbj&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=bbj&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/promo-ev-calculator',
  },
  {
    command: '!position',
    description: 'Table Seat Position GTO RFI %, 3-Bet % & BB/100 Winrate (!position btn or !pos utg)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=position&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=position&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/learn/positions',
  },
  {
    command: '!math',
    description: 'Instant Quantitative Poker Formula Lookup (!math mdf, !math spr, !math ev, !math kelly)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=math&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=math&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/learn/poker-math',
  },
  {
    command: '!iq',
    description: '10-Question Interactive GTO Poker IQ Diagnostic Test & Percentile Challenge (!iq)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=iq&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=iq&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/poker-iq-test',
  },
  {
    command: '!wrap',
    description: '4-Card & 5-Card Omaha Straight Wrap Outs, Nut Outs & Turn+River Equity (!wrap 17 or !wrap 20 ds)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=wrap&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=wrap&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/plo-outs-calculator',
  },
  {
    command: '!latereg',
    description: 'Tournament Late-Registration ICM Chip Appreciation & Equity Boost (!latereg 1000 20)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=latereg&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=latereg&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/late-reg-calculator',
  },
  {
    command: '!confidence',
    description: 'Poker Winrate 70%/95%/99% Confidence Interval & True Loss Probability (!confidence 5 85 50000)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=confidence&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=confidence&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/winrate-confidence-calculator',
  },
  {
    command: '!trip',
    description: 'Poker Festival Travel Overhead, Expense Rake % Of Total Action & Breakeven Target (!trip 5 1500 5000, Optional 4th Number = Bullets Multiplier)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=trip&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=trip&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/poker-trip-planner',
  },
  {
    command: '!geo',
    description: 'Multi-Street 2e & 3e Geometric Pot-Fraction Bet Sizing (!geo 100 300 3)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=geo&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=geo&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/geometric-bet-calculator',
  },
  {
    command: '!table',
    description: 'Live Cash Table Selection Rule-Of-Thumb Estimate & Tier (!table 3 150 5 = Recreational Players, Avg Stack BB, Rake Cap $; Optional 4th Number = Big Blind $)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=table&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=table&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/table-selection-calculator',
  },
  {
    command: '!exploit',
    description: 'Exploitative Counter-Strategy Against Live Player Archetypes (!exploit omc, !exploit station, !exploit maniac)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=exploit&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=exploit&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/learn/player-types',
  },
  {
    command: '!intl',
    description: 'International Poker Destination Rooms, Stakes & Tax Rules (!intl london, !intl barcelona, !intl rozvadov)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=intl&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=intl&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/poker-rooms/international',
  },
  {
    command: '!3way',
    description: '3-Way & 4-Way Multiway All-In Main & Side Pot EV Calculator (!3way 45 30 25)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=3way&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=3way&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/multiway-all-in-calculator',
  },
  {
    command: '!mystery',
    description: 'Live Mystery Bounty Remaining Envelope Pool EV & Chip Equivalence (!mystery 120000 40)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=mystery&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=mystery&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/mystery-bounty-tracker',
  },
  {
    command: '!bf',
    description: 'Pairwise Final Table ICM Bubble Factor & Required All-In Equity On The Default 4-Handed Table (!bf 40 25, Or !bf 40 25 22 8 For All Four Stacks)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=bf&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=bf&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/bubble-factor-calculator',
  },
  {
    command: '!bluffcatch',
    description: 'River Bluff-Catching EV, Minimum Defense Frequency (MDF) & Blocker Removal (!bluffcatch 100 75)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=bluffcatch&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=bluffcatch&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/bluff-catching-calculator',
  },
  {
    command: '!barrel',
    description: 'Flop-Turn-River Multi-Street Cumulative Fold Equity & Triple-Barrel EV (!barrel 33 75 100)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=barrel&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=barrel&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/multi-street-ev-calculator',
  },
  {
    command: '!hu',
    description: 'Heads-Up (1BB-20BB) Push Or Fold Nash Equilibrium (!hu 12 sb)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=hu&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=hu&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/heads-up-push-fold-calculator',
  },
  {
    command: '!bvb',
    description: 'Small Blind Vs Big Blind (BvB) Pot Odds, MDF And Approximate Chart (!bvb 100 3)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=bvb&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=bvb&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/blind-vs-blind-calculator',
  },
  {
    command: '!shot',
    description: 'Two-Tier Bankroll Shot-Taking & Mandatory Stop-Loss Trigger Planner (!shot 12000 300 500)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=shot&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=shot&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/tools/shot-taking-calculator',
  },
  {
    command: '!formula',
    description: 'Poker Math Equations Encyclopedia With LaTeX & Worked Examples (!formula mdf, !formula bf, !formula ror)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=formula&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=formula&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/learn/formulas',
  },
  {
    command: '!corridor',
    description: 'Closest Legal Live Poker Rooms By Metro & Airport Travel Corridor (!corridor nyc, !corridor atlanta, !corridor lax)',
    nightbotSyntax: '$(urlfetch https://smarter.poker/api/stream/cmd?cmd=corridor&q=$(querystring))',
    streamElementsSyntax: '${customapi.https://smarter.poker/api/stream/cmd?cmd=corridor&q=${queryencode}}',
    canonicalToolUrl: 'https://smarter.poker/poker-rooms/corridors',
  },
];

// Every figure is derived from exact showdown counts (hand classes averaged
// over all suit pairings) or from the hypergeometric draw formula.
const PREFLOP_MATCHUPS = [
  { pattern: /aa\s*(?:v|vs)\s*kk/i, label: 'AA vs KK', equity: `${classEquityLine('aa-vs-kk')} (Overpair vs Underpair)` },
  { pattern: /aa\s*(?:v|vs)\s*aks/i, label: 'AA vs AKs', equity: classEquityLine('aa-vs-aks') },
  { pattern: /aa\s*(?:v|vs)\s*ako/i, label: 'AA vs AKo', equity: classEquityLine('aa-vs-ako') },
  { pattern: /qq\s*(?:v|vs)\s*aks/i, label: 'QQ vs AKs', equity: `${classEquityLine('qq-vs-aks')} (Classic Coinflip)` },
  { pattern: /jj\s*(?:v|vs)\s*aks/i, label: 'JJ vs AKs', equity: `${classEquityLine('jj-vs-aks')} (Classic Coinflip)` },
  { pattern: /tt\s*(?:v|vs)\s*aks/i, label: 'TT vs AKs', equity: `${classEquityLine('tt-vs-aks')} (Classic Coinflip)` },
  { pattern: /qq\s*(?:v|vs)\s*ako/i, label: 'QQ vs AKo', equity: `${classEquityLine('qq-vs-ako')} (Preflop Race)` },
  { pattern: /jj\s*(?:v|vs)\s*ako/i, label: 'JJ vs AKo', equity: `${classEquityLine('jj-vs-ako')} (Preflop Race)` },
  { pattern: /tt\s*(?:v|vs)\s*ako/i, label: 'TT vs AKo', equity: `${classEquityLine('tt-vs-ako')} (Preflop Race)` },
  { pattern: /ak\s*(?:v|vs)\s*aq/i, label: 'AKo vs AQo', equity: `${classEquityLine('ako-vs-aqo')} (Dominated Ace)` },
  { pattern: /flush\s*draw/i, label: '9-Out Flush Draw (Hit Probability)', equity: drawLine(9) },
  { pattern: /open\s*ended|oesd/i, label: '8-Out Open-Ended Straight Draw (Hit Probability)', equity: drawLine(8) },
  { pattern: /combo\s*draw/i, label: '15-Out Flush + Straight Combo Draw (Hit Probability)', equity: drawLine(15) },
];

export function evaluateStreamCommand({ cmd = 'help', q = '', pot = '', bet = '' } = {}) {
  const normalizedCmd = String(cmd || 'help').trim().toLowerCase().replace(/^!/, '');
  const queryText = String(q || '').trim();

  if (normalizedCmd === 'odds') {
    const matched = PREFLOP_MATCHUPS.find((m) => m.pattern.test(queryText));
    if (matched) {
      return {
        command: '!odds',
        text: `[Smarter.Poker Odds] ${matched.label}: ${matched.equity} | Run Any 6-Game Matchup Free: https://smarter.poker/tools/poker-odds-calculator`,
        canonicalUrl: 'https://smarter.poker/tools/poker-odds-calculator',
      };
    }
    return {
      command: '!odds',
      text: `[Smarter.Poker Odds] Exact Preflop Benchmarks: QQ vs AKo = ${classEquityLine('qq-vs-ako')} | AA vs KK = ${classEquityLine('aa-vs-kk')} | AKo vs AQo = ${classEquityLine('ako-vs-aqo')} | Full Calculator: https://smarter.poker/tools/poker-odds-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/poker-odds-calculator',
    };
  }

  if (normalizedCmd === 'potodds') {
    const nums = `${pot} ${bet} ${queryText}`
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => n > 0);
    const potSize = nums && nums.length >= 1 ? nums[0] : 100;
    const betSize = nums && nums.length >= 2 ? nums[1] : 50;
    const potSpot = solvePotOdds({ pot: potSize, bet: betSize });
    const reqEquity = (potSpot.requiredEquity * 100).toFixed(1);
    const mdf = (potSpot.mdf * 100).toFixed(1);

    return {
      command: '!potodds',
      text: `[Smarter.Poker Math] Facing ${betSize} Into ${potSize}: Required Equity = ${reqEquity}% | Minimum Defense Frequency (MDF) = ${mdf}% | Interactive Tool: https://smarter.poker/tools/pot-odds-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/pot-odds-calculator',
    };
  }

  if (normalizedCmd === 'pushfold') {
    // !pushfold [stack] [seat] [noante]. Figures come from src/lib/poker/tools/push-fold-calculator.mjs.
    const stackMatch = queryText.match(/\d+(?:\.\d+)?/);
    const seatMatch = queryText.match(/\b(utg|mp|lj|lojack|hj|hijack|co|cutoff|btn|button|sb)\b/i);
    const ante = /\bno\s*ante\b|\bnoante\b/i.test(queryText) ? 'none' : 'bba';
    const stackBb = stackMatch ? stackMatch[0] : 10;
    let text;
    if (seatMatch) {
      const r = solvePushFold({ stackBb, position: normalizePushFoldPosition(seatMatch[1]), ante });
      text = `[Smarter.Poker Push/Fold] ${r.stackBb}BB ${r.position} (${r.anteLabel}): ${r.isNash ? 'Heads-Up Nash Push' : 'Approximate Push (Single-Caller Model, Not Nash)'} ${r.shovePct.toFixed(1)}% | BB Call ${r.bbCallPct.toFixed(1)}%`;
    } else {
      const parts = PUSH_FOLD_POSITION_KEYS.filter((k) => k !== 'MP').map((position) => {
        const r = solvePushFold({ stackBb, position, ante });
        return `${r.position} ${r.shovePct.toFixed(1)}%${r.isNash ? ' (Heads-Up Nash)' : ''}`;
      });
      const first = solvePushFold({ stackBb, position: 'BTN', ante });
      text = `[Smarter.Poker Push/Fold] ${first.stackBb}BB Push Frequencies (${first.anteLabel}): ${parts.join(', ')}. Seats Other Than SB Are An Approximate Single-Caller Chart, Not Nash`;
    }
    return {
      command: '!pushfold',
      text: `${text} | Charts: https://smarter.poker/tools/push-fold-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/push-fold-calculator',
    };
  }

  if (normalizedCmd === 'icm') {
    // Computed, not quoted: the second stack calling the chip leader on the
    // calculator's default four-handed table.
    const d = BUBBLE_FACTOR_DEFAULTS;
    const cell = pairwiseBubbleFactor([...d.stacks], [...d.payouts], 1, 0);
    const prizes = d.payouts.map((p) => `$${Math.round(p / 1000)}K`).join('/');
    return {
      command: '!icm',
      text: `[Smarter.Poker ICM] Example Final Table (${d.stacks.join('/')} BB, ${prizes}): The ${d.stacks[1]}BB Stack Calling The ${d.stacks[0]}BB Leader All-In Has A ${cell.bubbleFactor.toFixed(2)}x Bubble Factor (Needs ${cell.requiredEquityPct.toFixed(1)}% Equity vs 50% Chip EV) | Solve Payouts Free: https://smarter.poker/tools/icm-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/icm-calculator',
    };
  }

  if (normalizedCmd === 'bounty') {
    // !bounty [target bounty $] [starting stack] [regular pool $ per entry]; 50% paid now.
    const nums = queryText
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n) && n > 0);
    return {
      command: '!bounty',
      text: bountyStreamLine({
        targetBounty: nums?.[0] ?? 100,
        startStack: nums?.[1] ?? 20000,
        regularPerEntry: nums?.[2] ?? 50,
        startBounty: nums?.[2] ?? 50,
      }),
      canonicalUrl: 'https://smarter.poker/tools/bounty-calculator',
    };
  }

  if (normalizedCmd === 'winrate') {
    // Buy-in figure from src/lib/poker/tools/bankroll-calculator.mjs.
    const winrateExample = solveBankroll({ wr: 5, sd: 85 });
    return {
      command: '!winrate',
      text: `[Smarter.Poker Bankroll Math] At ${winrateExample.winrate} BB/100 Win Rate (${winrateExample.stdDev} BB/100 StdDev), A 5% Risk-Of-Ruin Requires ${winrateExample.buyInsForFivePct} Buy-Ins | Simulate Your Variance Free: https://smarter.poker/tools/poker-winrate-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/poker-winrate-calculator',
    };
  }

  if (normalizedCmd === 'plo') {
    return {
      command: '!plo',
      text: `[Smarter.Poker PLO Math] Dealer Pot-Limit Max Raise = (3 x Last Bet) + Trail Calls + Previous Pot | Heads-Up Preflop Re-Raise Ladder (0.5/1 Blinds, Same Two Players): ${ploHeadsUpLadder().map((x) => `${Number(x.toFixed(1))}BB`).join(' -> ')} | PLO & Bomb Pot Tool: https://smarter.poker/tools/plo-bet-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/plo-bet-calculator',
    };
  }

  if (normalizedCmd === 'rake') {
    // One source of truth: src/lib/poker/tools/rake-calculator.mjs.
    // "!rake 3 5 1" = big blind, cap, promo drop. A typed 0 stays 0.
    const rakeNums = (queryText.match(/\d+(?:\.\d+)?/g) || []).map((n) => parseFloat(n)).filter((n) => Number.isFinite(n));
    const spot = solveRakeSpot({
      bigBlind: rakeNums.length >= 1 ? rakeNums[0] : 3,
      rakeCap: rakeNums.length >= 2 ? rakeNums[1] : 5,
      promoDrop: rakeNums.length >= 3 ? rakeNums[2] : 1,
      timeChargeHalfHour: 6.5,
    });
    const ri = spot.inputs;
    return {
      command: '!rake',
      text: `[Smarter.Poker Rake Math] $${formatRakeDollars(ri.bigBlind)} BB, ${formatRakeNumber(ri.rakePercent)}% To $${formatRakeDollars(ri.rakeCap)} Cap + $${formatRakeDollars(ri.promoDrop)} Drop, $${formatRakeDollars(ri.avgRakedPot)} Avg Raked Pot, ${formatRakeNumber(ri.handsPerHour)} Hands/Hr (${formatRakeNumber(ri.rakedHandSharePct)}% Raked), ${ri.players} Players Equal Shares = Est. $${spot.hourlyPotRake.toFixed(2)}/Hr (${spot.potRakeBbPer100.toFixed(2)} BB/100) | $${spot.hourlyTimeCharge.toFixed(2)}/Hr Time Charge = ${spot.timeChargeBbPer100.toFixed(2)} BB/100 | Compare Live Rake: https://smarter.poker/tools/rake-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/rake-calculator',
    };
  }

  if (normalizedCmd === '3bet') {
    const openMatch = queryText.match(/\d+(?:\.\d+)?/);
    return {
      command: '!3bet',
      text: threeBetStreamLine({ open: openMatch ? parseFloat(openMatch[0]) : undefined }),
      canonicalUrl: 'https://smarter.poker/tools/3bet-calculator',
    };
  }

  if (normalizedCmd === 'rule') {
    return {
      command: '!rule',
      text: `[Smarter.Poker Floor Rules] TDA & RROP Quick Rulings: Last River Aggressor Shows First (Left Of Button If Checked) | Single Oversized Chip Without "Raise" = Call | 30 Official Rules: https://smarter.poker/rules`,
      canonicalUrl: 'https://smarter.poker/rules',
    };
  }

  if (normalizedCmd === 'chop') {
    // Real Malmuth-Harville ICM from the shared chop module (the same numbers
    // as the calculator page). Stacks first, then prizes: !chop 50000,30000,20000 5000,3000,2000
    const groups = queryText.split(/\s+/).filter(Boolean);
    const typedStacks = groups[0] || '';
    const typedPayouts = groups[1] || '';
    const parsed = parseChopQuery(
      typedStacks && typedPayouts
        ? { stacks: typedStacks, payouts: typedPayouts }
        : { stacks: typedStacks || '50000,30000,20000', payouts: '5000,3000,2000' },
    );
    let deal;
    try {
      deal = solveChop(parsed);
    } catch (_) {
      deal = solveChop({ stacks: [50000, 30000, 20000], payouts: [5000, 3000, 2000] });
    }
    const chipChopStr = deal.players.map((pl) => `P${pl.seat}: $${Math.round(pl.chipChop)}`).join(', ');
    const icmStr = deal.players.map((pl) => `P${pl.seat}: $${Math.round(pl.icmChop)}`).join(', ');
    const icmLabel = deal.method === 'exact' ? 'ICM Chop' : `ICM Chop Estimate, ${deal.trials} Trials`;

    return {
      command: '!chop',
      text: `[Smarter.Poker Chop] ${icmLabel} (${icmStr}) vs Chip Chop (${chipChopStr}) | Full Deal Calculator: https://smarter.poker/tools/chop-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/chop-calculator',
    };
  }

  if (normalizedCmd === 'outs') {
    const numMatch = queryText.match(/\d+/);
    const outsSpot = solveOutsSpot({ outs: numMatch ? parseInt(numMatch[0], 10) : 9 });
    const outs = outsSpot.outs;
    const turnPct = (outsSpot.turnHit * 100).toFixed(1);
    const riverPct = (outsSpot.riverHit * 100).toFixed(1);
    const flopToRiverPct = (outsSpot.flopToRiver * 100).toFixed(1);
    const reqOdds = outsSpot.oddsAgainst.toFixed(2);

    return {
      command: '!outs',
      text: `[Smarter.Poker Outs] ${outs} Clean Outs: Turn = ${turnPct}% | River = ${riverPct}% | Flop-To-River = ${flopToRiverPct}% (All-In Break-Even Pot Odds ${reqOdds}:1) | Full Chart: https://smarter.poker/tools/outs-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/outs-calculator',
    };
  }

  if (normalizedCmd === 'variance') {
    const nums = queryText
      .match(/-?\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n));
    // Math: src/lib/poker/tools/variance-calculator.mjs.
    const solvedVariance = solveVariance({
      wr: nums && nums.length >= 1 ? nums[0] : 5,
      sd: nums && nums.length >= 2 ? nums[1] : 85,
      hands: nums && nums.length >= 3 ? nums[2] : 100000,
    });
    const wr = solvedVariance.winrate;
    const sd = solvedVariance.stdDev;
    const hands = solvedVariance.hands;
    const evBb = Math.round(solvedVariance.evBb);
    const low95 = Math.round(solvedVariance.ci95LowBb);
    const high95 = Math.round(solvedVariance.ci95HighBb);
    const lossPct = solvedVariance.probLossPct.toFixed(1);

    return {
      command: '!variance',
      text: `[Smarter.Poker Variance] ${wr} BB/100 (${sd} SD) Over ${hands.toLocaleString()} Hands: EV = ${evBb >= 0 ? '+' : ''}${evBb} BB | 95% CI = [${low95} BB, ${high95 >= 0 ? '+' : ''}${high95} BB] | Loss Prob = ${lossPct}% | Simulator: https://smarter.poker/tools/variance-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/variance-calculator',
    };
  }

  if (normalizedCmd === 'matchup' || normalizedCmd === 'matchups') {
    const cleanQ = queryText.toLowerCase().replace(/\s+/g, '-');
    const canonicalMatchup =
      getMatchupBySlug(cleanQ) ||
      HAND_MATCHUPS.find(
        (m) =>
          m.slug === cleanQ ||
          m.title.toLowerCase().includes(queryText.toLowerCase()) ||
          `${m.handA.toLowerCase()}-vs-${m.handB.toLowerCase()}` === cleanQ
      );
    if (canonicalMatchup && queryText) {
      return {
        command: '!matchup',
        text: `[Smarter.Poker Matchups] ${canonicalMatchup.handA} vs ${canonicalMatchup.handB}: ${canonicalMatchup.handAWinPct}% Win vs ${canonicalMatchup.handBWinPct}% Win (${canonicalMatchup.tiePct}% Tie) | Guide: https://smarter.poker/learn/matchups/${canonicalMatchup.slug}`,
        canonicalUrl: `https://smarter.poker/learn/matchups/${canonicalMatchup.slug}`,
      };
    }
    const matched = PREFLOP_MATCHUPS.find((m) => m.pattern.test(queryText));
    const label = matched ? matched.label : 'QQ vs AKs (Classic Coinflip)';
    const eq = matched ? matched.equity : classWinLine('qq-vs-aks');
    return {
      command: '!matchup',
      text: `[Smarter.Poker Matchups] ${label}: ${eq} | 25 Canonical Preflop Matchup Guides: https://smarter.poker/learn/matchups`,
      canonicalUrl: 'https://smarter.poker/learn/matchups',
    };
  }

  if (normalizedCmd === 'tax' || normalizedCmd === 'taxes' || normalizedCmd === 'w2g') {
    const nums = queryText
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n) && n >= 0);
    // Shared tax module: tax on the poker profit alone (no other income),
    // bracket by bracket, on tax year 2026 single filer brackets with the
    // 90% loss rule. A typed 0 stays 0.
    const r = estimatePokerTax({
      wins: nums && nums.length >= 1 ? Math.round(nums[0]) : undefined,
      losses: nums && nums.length >= 2 ? Math.round(nums[1]) : undefined,
      status: 'recreational',
      otherIncome: 0,
      tourneyNet: 0,
    });
    return {
      command: '!tax',
      text: `[Smarter.Poker Tax] $${r.wins.toLocaleString()} Wins / $${r.losses.toLocaleString()} Losses: Net Taxable = $${r.netGamblingProfit.toLocaleString()} (~$${r.federalIncomeTaxOnPoker.toLocaleString()} Est. Fed Income Tax With No Other Income; Tax Year ${r.taxYear} Single Filer, ${r.lossDeductibleSharePct}% Of Losses Deductible; Not Tax Advice) | Form W-2G Working Figure: >$${r.w2gThresholdDollars.toLocaleString()} Net, Confirm The ${r.taxYear} Poker Threshold With The IRS | Calculator: https://smarter.poker/tools/poker-tax-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/poker-tax-calculator',
    };
  }

  if (normalizedCmd === 'stake' || normalizedCmd === 'staking' || normalizedCmd === 'markup') {
    const nums = queryText
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n) && n > 0);
    // Math: src/lib/poker/tools/staking-calculator.mjs.
    const solvedStake = solveStaking({
      package: nums && nums.length >= 1 ? Math.round(nums[0]) : 5000,
      markup: nums && nums.length >= 2 ? Number(nums[1].toFixed(2)) : 1.15,
      share: nums && nums.length >= 3 ? nums[2] : 10,
    });
    const pkg = solvedStake.packageDollars;
    const markup = solvedStake.markup;
    const pct = solvedStake.sharePct;
    const cost = Math.round(solvedStake.investorShareCost);
    const breakevenRoi = solvedStake.breakevenRoiPct.toFixed(1);
    return {
      command: '!stake',
      text: `[Smarter.Poker Staking] $${pkg.toLocaleString()} Package @ ${markup}x Markup: ${pct}% Share = $${cost.toLocaleString()} | Investor Breakeven ROI = +${breakevenRoi}% | Split Calculator: https://smarter.poker/tools/staking-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/staking-calculator',
    };
  }

  if (normalizedCmd === 'iso' || normalizedCmd === 'isolation') {
    const nums = queryText
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n) && n > 0);
    const limpers = nums && nums.length >= 1 ? Math.min(6, Math.max(1, Math.round(nums[0]))) : 2;
    const isOop = /\boop|sb|bb\b/i.test(queryText);
    return {
      command: '!iso',
      text: isoStreamLine({
        limpers,
        pos: isOop ? 'OOP' : 'IP',
        env: /\blive\b/i.test(queryText) ? 'live' : 'online',
      }),
      canonicalUrl: 'https://smarter.poker/tools/iso-calculator',
    };
  }

  if (
    normalizedCmd === 'series' ||
    normalizedCmd === 'tour' ||
    normalizedCmd === 'wsop' ||
    normalizedCmd === 'wpt' ||
    normalizedCmd === 'mspt'
  ) {
    const aliasMap = {
      wsop: 'wsop-las-vegas',
      wpt: 'wpt-world-championship',
      wsopc: 'wsop-circuit',
      mspt: 'mspt-mid-states-poker-tour',
      'mspt-major': 'mspt-mid-states-poker-tour',
      rgps: 'rgps-rungood-poker-series',
      'run-good-poker-series': 'rgps-rungood-poker-series',
      shrpo: 'seminole-hard-rock-poker-open',
      borgata: 'borgata-poker-open',
      'borgata-open': 'borgata-poker-open',
      wynn: 'wynn-millions-classic',
      'wynn-millions': 'wynn-millions-classic',
      venetian: 'venetian-deepstack-championship',
      'venetian-deepstack': 'venetian-deepstack-championship',
      tch: 'texas-card-house-lodge-championship',
      'texas-card-house-series': 'texas-card-house-lodge-championship',
    };
    const rawTarget = (
      queryText || (normalizedCmd !== 'series' && normalizedCmd !== 'tour' ? normalizedCmd : 'wsop-las-vegas')
    )
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '-');
    const resolvedSlug = aliasMap[rawTarget] || rawTarget;
    const guide =
      getSeriesGuideBySlug(resolvedSlug) ||
      SERIES_GUIDES.find(
        (g) =>
          g.slug.includes(rawTarget) ||
          g.name.toLowerCase().includes(rawTarget) ||
          g.shortName.toLowerCase().includes(rawTarget)
      ) ||
      SERIES_GUIDES[0];

    return {
      command: '!series',
      text: `[Smarter.Poker Series] ${guide.shortName} (${guide.cityState}): Buy-Ins ${guide.buyInRange} (Main: ${guide.mainEventBuyIn}) | Structure: ${guide.blindStructureRating} | Guide: https://smarter.poker/poker-series/guides/${guide.slug}`,
      canonicalUrl: `https://smarter.poker/poker-series/guides/${guide.slug}`,
    };
  }

  if (normalizedCmd === 'board' || normalizedCmd === 'flop' || normalizedCmd === 'texture') {
    const boardTokens = (queryText || '').match(/(?:10|[2-9TJQKA])[shdc]/gi);
    const texture = analyzeFlop(boardTokens && boardTokens.length >= 3 ? boardTokens.slice(0, 3).join(' ') : 'AsKh7d');
    if (!texture.valid) {
      return {
        command: '!board',
        text: `[Smarter.Poker Board] ${texture.error} | Analyzer: https://smarter.poker/tools/board-texture-analyzer`,
        canonicalUrl: 'https://smarter.poker/tools/board-texture-analyzer',
      };
    }

    return {
      command: '!board',
      text: `[Smarter.Poker Board] [${texture.flopString.match(/../g).join(' ')}] (${texture.suitTexture.split(' (')[0]}, ${texture.pairTexture}): ${texture.drawDensity}% Of Holdings Have A Strong Draw | Rule Of Thumb (Not Solver Output): ${guidelineLine(texture)} | Analyzer: https://smarter.poker/tools/board-texture-analyzer`,
      canonicalUrl: 'https://smarter.poker/tools/board-texture-analyzer',
    };
  }

  if (normalizedCmd === 'mratio' || normalizedCmd === 'm') {
    const nums = queryText
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n) && n >= 0);
    const stack = nums && nums.length >= 1 ? nums[0] : 25000;
    const sb = nums && nums.length >= 2 ? nums[1] : 500;
    const bb = nums && nums.length >= 3 ? nums[2] : 1000;
    const ante = nums && nums.length >= 4 ? nums[3] : bb;
    const players = nums && nums.length >= 5 ? Math.min(10, Math.max(2, Math.round(nums[4]))) : 9;
    // Shared M-ratio module: same formula and zone boundaries as the page.
    const solvedM = solveMRatio({ stack: stack > 0 ? stack : 25000, sb: sb > 0 ? sb : 500, bb: bb > 0 ? bb : 1000, ante, players });
    const orbitCost = solvedM.orbitCost;
    const mRatio = solvedM.mRatio.toFixed(1);
    const effM = solvedM.effectiveM.toFixed(1);
    const zone = solvedM.zone.id === 'red' ? 'Red Zone (Push/Fold)' : solvedM.zone.name;

    return {
      command: '!mratio',
      text: `[Smarter.Poker M-Ratio] Stack ${stack.toLocaleString()} (${(stack / bb).toFixed(1)}BB, Orbit ${orbitCost.toLocaleString()}): M = ${mRatio} | Effective M (${players}-Handed) = ${effM} (${zone}) | Tool: https://smarter.poker/tools/m-ratio-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/m-ratio-calculator',
    };
  }

  if (normalizedCmd === 'straddle' || normalizedCmd === 'bombpot') {
    const nums = queryText
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n) && n > 0);
    // One source of truth: src/lib/poker/tools/straddle-calculator.mjs.
    // Stack is 100 big blinds and the bomb pot is 8 players at a 5 big blind ante.
    const sbIn = nums && nums.length >= 1 ? nums[0] : 1;
    const bbIn = nums && nums.length >= 2 ? nums[1] : 3;
    const spot = solveStraddleSpot({
      sb: sbIn,
      bb: bbIn,
      straddle: nums && nums.length >= 3 ? nums[2] : bbIn * 2,
      stack: bbIn * 100,
      bombAnte: bbIn * 5,
      bombPlayers: 8,
      straddleType: 'UTG_2X',
    });
    const si = spot.inputs;
    const sn = formatStraddleNumber;

    return {
      command: '!straddle',
      text: `[Smarter.Poker Straddle] $${sn(si.sb)}/$${sn(si.bb)}/$${sn(si.straddle)}: $${sn(si.stack)} Stack Goes From ${spot.unstraddledBbs.toFixed(0)}BB To ${spot.straddledBbs.toFixed(0)} Effective Blinds | Straddler Raise To $${sn(spot.raiseTotal)} Needs ${formatStraddleRatio(spot.breakevenStealPct, 1)}% Folds ($${sn(spot.deadMoney)} Dead) | 8-Way $${sn(si.bombAnte)} Bomb Pot = $${sn(spot.bombPool)} Dead Money, SPR ${formatStraddleRatio(spot.bombSpr)} | Calculator: https://smarter.poker/tools/straddle-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/straddle-calculator',
    };
  }

  if (normalizedCmd === 'sat' || normalizedCmd === 'satellite') {
    const nums = queryText
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n) && n > 0);
    const remaining = nums && nums.length >= 1 ? Math.max(2, Math.round(nums[0])) : 12;
    const seats = nums && nums.length >= 2 ? Math.max(1, Math.min(remaining - 1, Math.round(nums[1]))) : 10;
    // "!sat 12 10" asks about an average stack; "!sat 12 10 45000 600000"
    // gives the hero stack and total chips. Exact ICM from the shared module.
    const hasStacks = nums && nums.length >= 4 && nums[3] > nums[2];
    const totalChips = hasStacks ? Math.round(nums[3]) : remaining * 10000;
    const hero = hasStacks ? Math.round(nums[2]) : Math.round(totalChips / remaining);
    const spot = solveSatelliteSpot({ seats, playersRemaining: remaining, totalChips, heroStack: hero });
    const targetStack = Math.round(spot.targetSeatStack);
    const bf = formatSatelliteBubbleFactor(spot.bubbleFactor);
    const who = hasStacks ? `${hero.toLocaleString()} Of ${totalChips.toLocaleString()} Chips` : 'An Average Stack';

    return {
      command: '!sat',
      text: `[Smarter.Poker Satellite] ${remaining} Left For ${seats} Seats, ${who}: Seat Probability = ${spot.seatProbabilityPct.toFixed(1)}% (Exact ICM, Equal Opponents) | Target Stack = ${hasStacks ? targetStack.toLocaleString() : `${(remaining / seats).toFixed(2)}x Average`} | ${bf === null ? 'No Call Can Be Profitable' : `Bubble Factor = ${bf}x (${spot.requiredEquityPct.toFixed(1)}% Equity To Call An All-In)`} | Tool: https://smarter.poker/tools/satellite-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/satellite-calculator',
    };
  }

  if (normalizedCmd === 'bbj' || normalizedCmd === 'promo') {
    const nums = queryText
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n) && n > 0);
    // Shared promo EV module: Aces Full Of Tens tier, 9-handed, $1 drop,
    // default payout shares, no high-hand prize.
    const r = solvePromoEv({
      pool: nums && nums.length >= 1 ? Math.round(nums[0]) : undefined,
      tier: 'ACES_FULL_TENS',
      drop: 1,
      highHand: 0,
    });

    return {
      command: '!bbj',
      text: `[Smarter.Poker BBJ] ${describePromoEv(r)}; ${r.isPlusEv ? '+EV Jackpot Pool' : 'Below Breakeven'}. Ceiling Assumes Every Hand Reaches Showdown, Real Tables Hit Less Often | Tool: https://smarter.poker/tools/promo-ev-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/promo-ev-calculator',
    };
  }

  if (normalizedCmd === 'position' || normalizedCmd === 'pos') {
    const posData = {
      utg: { slug: 'utg', label: 'UTG (Under The Gun)', rfi: '10.5%', threeBet: '3.2%', wr: '+11.5 BB/100' },
      'utg-1': { slug: 'utg-1', label: 'UTG+1', rfi: '12.2%', threeBet: '3.8%', wr: '+12.8 BB/100' },
      mp: { slug: 'mp', label: 'MP (Middle Position)', rfi: '14.8%', threeBet: '4.5%', wr: '+14.5 BB/100' },
      lj: { slug: 'lj', label: 'LJ (Lojack / 6-Max UTG)', rfi: '17.5%', threeBet: '5.4%', wr: '+17.2 BB/100' },
      hj: { slug: 'hj', label: 'HJ (Hijack)', rfi: '21.5%', threeBet: '6.8%', wr: '+21.0 BB/100' },
      co: { slug: 'co', label: 'CO (Cutoff)', rfi: '27.8%', threeBet: '8.9%', wr: '+28.4 BB/100' },
      btn: { slug: 'btn', label: 'BTN (Button / Dealer)', rfi: '44.5%', threeBet: '11.4%', wr: '+42.0 BB/100' },
      sb: { slug: 'sb', label: 'SB (Small Blind)', rfi: '41.0%', threeBet: '12.5%', wr: '-14.5 BB/100' },
      bb: { slug: 'bb', label: 'BB (Big Blind)', rfi: '0.0% (38.5% Defend)', threeBet: '10.8%', wr: '-26.0 BB/100' },
    };
    const cleanPos = queryText.toLowerCase().trim().replace(/\+/g, '-');
    const alias = { button: 'btn', dealer: 'btn', cutoff: 'co', hijack: 'hj', lojack: 'lj', utg1: 'utg-1' }[cleanPos] || cleanPos;
    const p = posData[alias] || posData.btn;

    return {
      command: '!position',
      text: `[Smarter.Poker Position] ${p.label}: GTO RFI = ${p.rfi} | 3-Bet = ${p.threeBet} | Expected Winrate = ${p.wr} | Seat Guide: https://smarter.poker/learn/positions/${p.slug}`,
      canonicalUrl: `https://smarter.poker/learn/positions/${p.slug}`,
    };
  }

  if (normalizedCmd === 'math') {
    const cleanQ = queryText.toLowerCase().trim();
    const formulas = {
      mdf: 'MDF (Minimum Defense Frequency) = Pot / (Pot + Bet) | Half-Pot Bet = 66.7% MDF, Pot-Sized Bet = 50.0% MDF',
      spr: 'SPR (Stack-To-Pot Ratio) = Effective Stack / Pot | 2-Street Geometric Bet % = ((sqrt(1 + 2*SPR) - 1) / 2) * 100',
      ev: 'Expected Value (EV) = (%Win * $Won) - (%Lose * $Lost) | Required Fold Equity = Risk / (Risk + Reward)',
      kelly: `Bankroll Risk Of Ruin (RoR) = exp(-2 * Winrate * Bankroll / Variance) | 5% RoR @ 5 BB/100 & 85 SD = ${solveBankroll({ wr: 5, sd: 85 }).buyInsForFivePct} Buy-Ins`,
      potodds: 'Required Calling Equity (%) = Call / (Pot + Bet + Call) | 50% Pot Bet = 25.0% Equity, 100% Pot Bet = 33.3% Equity',
    };
    const fText = formulas[cleanQ] || formulas.mdf;

    return {
      command: '!math',
      text: `[Smarter.Poker Math] ${fText} | 20 Core Poker Formulas: https://smarter.poker/learn/poker-math`,
      canonicalUrl: 'https://smarter.poker/learn/poker-math',
    };
  }

  if (normalizedCmd === 'formula' || normalizedCmd === 'formulas') {
    const cleanQ = queryText.toLowerCase().trim();
    const formulas = {
      mdf: 'MDF = Pot / (Pot + Bet) | 33% Bet = 75.0% MDF | 50% Bet = 66.7% MDF | 75% Bet = 57.1% MDF | 100% Bet = 50.0% MDF',
      bf: 'Bubble Factor = Dollar_EV_Lost / Dollar_EV_Gained | Required All-In Equity = BF / (BF + 1) | 1.85x BF = 64.9% Equity',
      ror: 'Risk Of Ruin = exp(-2 * Winrate * Bankroll / Variance) | 5% RoR @ 5 BB/100 & 85 SD = 22 Buy-Ins',
      spr: 'SPR = Effective_Stack / Pot | N-Street Geometric Bet g = 0.5 * ((1 + 2*SPR)^(1/N) - 1)',
      potodds: 'Required Calling Equity = Call / (Pot_Before_Call + Call) | 75% Pot Bet = 30.0% Equity',
      alpha: 'Bluff Breakeven Alpha = Bet / (Pot + Bet) | Optimal Polarized Bluff Share = Bet / (Pot + 2*Bet)',
    };
    const fText = formulas[cleanQ] || formulas.mdf;

    return {
      command: '!formula',
      text: `[Smarter.Poker Formulas] ${fText} | 15 LaTeX Proofs & Examples: https://smarter.poker/learn/formulas`,
      canonicalUrl: 'https://smarter.poker/learn/formulas',
    };
  }

  if (normalizedCmd === 'iq' || normalizedCmd === 'quiz' || normalizedCmd === 'test') {
    return {
      command: '!iq',
      text: `[Smarter.Poker GTO IQ Test] Can You Pass All 10 Solver Scenarios (Pot Odds, MDF, ICM, PKO Bounties & Combinatorics)? Take The Free 3-Minute Diagnostic: https://smarter.poker/tools/poker-iq-test`,
      canonicalUrl: 'https://smarter.poker/tools/poker-iq-test',
    };
  }

  if (normalizedCmd === 'wrap' || normalizedCmd === 'ploouts') {
    const numMatch = queryText.match(/\d+/);
    const rawOuts = numMatch ? parseInt(numMatch[0], 10) : 17;
    const isFd = /\bds|double\b|\bfd|flush|single\b/i.test(queryText);
    const ploAnswer = ploWrapAnswer({ outs: rawOuts >= 1 && rawOuts <= 30 ? rawOuts : 17, flushDraw: isFd ? 'single' : 'none' });
    const outs = ploAnswer.wrapOuts;
    const totalOuts = ploAnswer.upperBoundOuts;
    const turnToRiverPct = (ploAnswer.upperBoundHit.flopToRiver * 100).toFixed(1);
    const nutTag = ploAnswer.example ? ` (${ploAnswer.example.nutOuts} Nut Outs In ${ploAnswer.example.exampleHand})` : '';
    const flushTag = isFd ? ' + Flush Draw (Up To 9 More Outs)' : '';

    return {
      command: '!wrap',
      text: `[Smarter.Poker PLO Wrap] ${outs}-Out Omaha Wrap${nutTag}${flushTag}: ${isFd ? 'Up To ' : ''}${totalOuts} Outs = ${turnToRiverPct}% Flop-To-River Hit Probability (Not Equity) | Calculator: https://smarter.poker/tools/plo-outs-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/plo-outs-calculator',
    };
  }

  if (normalizedCmd === 'latereg' || normalizedCmd === 'lateregistration') {
    const nums = queryText
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n) && n > 0);
    const buyin = nums && nums.length >= 1 ? Math.round(nums[0]) : 1000;
    const entryBb = nums && nums.length >= 2 ? Math.round(nums[1]) : 20;
    // Third number, when given, is the percent of the field already out.
    const fieldOutPct = nums && nums.length >= 3 ? Math.min(100, nums[2]) : 42;
    // Exact Malmuth-Harville ICM against equal opponent stacks, from the same
    // module as the page; the rest of the table is the page default.
    const spot = solveLateRegSpot({ buyIn: buyin, bb: entryBb, remPct: 100 - fieldOutPct });
    const icmEq = Math.round(spot.icmEntryValue);
    const boostPct = spot.freeIcmPct.toFixed(1);

    return {
      command: '!latereg',
      text: `[Smarter.Poker Late-Reg] $${buyin.toLocaleString()} MTT Entry @ ${entryBb}BB (${spot.playersRemaining} Of ${spot.entries} Entries Left, ${spot.rakePct}% Fee, ${spot.placesPaid} Paid): Starting Stack ICM Value = $${icmEq.toLocaleString()} (+${boostPct}% Over Its Level 1 Value Of $${Math.round(spot.level1StackValue).toLocaleString()}) | Exact ICM, Equal Opponent Stacks Assumed | Tool: https://smarter.poker/tools/late-reg-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/late-reg-calculator',
    };
  }

  if (normalizedCmd === 'confidence' || normalizedCmd === 'ci') {
    const nums = queryText
      .match(/-?\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n));
    // Math: src/lib/poker/tools/winrate-confidence-calculator.mjs.
    const solvedConfidence = solveWinrateConfidence({
      mode: 'bb100',
      wr: nums && nums.length >= 1 ? nums[0] : 5,
      sd: nums && nums.length >= 2 ? nums[1] : 85,
      hands: nums && nums.length >= 3 ? nums[2] : 50000,
    });
    const wr = solvedConfidence.winrate;
    const sd = solvedConfidence.stdDev;
    const hands = solvedConfidence.hands;
    const se = solvedConfidence.standardError;
    const low95 = solvedConfidence.ci95.low.toFixed(2);
    const high95 = solvedConfidence.ci95.high.toFixed(2);

    return {
      command: '!confidence',
      text: `[Smarter.Poker Winrate CI] ${wr} BB/100 (${sd} SD) Over ${hands.toLocaleString()} Hands: 95% Confidence = [${low95}, ${solvedConfidence.ci95.high >= 0 ? '+' : ''}${high95} BB/100] (SE ${se.toFixed(2)}) | Tool: https://smarter.poker/tools/winrate-confidence-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/winrate-confidence-calculator',
    };
  }

  if (normalizedCmd === 'trip' || normalizedCmd === 'tripbudget') {
    // !trip <nights> <total travel expenses> <base buy-ins> [bullets multiplier]
    // Zero is a value (a free trip is 0 expenses), so only negatives are dropped.
    const nums = queryText
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n) && n >= 0);
    const nights = nums && nums.length >= 1 ? Math.max(1, Math.round(nums[0])) : 5;
    const expenses = nums && nums.length >= 2 ? Math.round(nums[1]) : 1500;
    const buyins = nums && nums.length >= 3 ? Math.round(nums[2]) : 5000;
    const bullets = nums && nums.length >= 4 ? nums[3] : 1;
    // Same module as the page: expense rake = overhead / total action
    // (base buy-ins x bullets). The chat command takes travel as one total.
    const trip = tripBudget({ days: nights, flight: expenses, hotel: 0, food: 0, transport: 0, buyins, bullets, roi: 0, chrs: 0, crate: 0 });
    const rakeText = trip.expenseRakePct === null ? 'No Action Planned' : `${trip.expenseRakePct.toFixed(1)}% Of Total Action`;

    return {
      command: '!trip',
      text: `[Smarter.Poker Trip Planner] ${nights} Nights ($${Math.round(trip.overhead).toLocaleString()} Travel On $${Math.round(trip.totalAction).toLocaleString()} Total Action = $${trip.buyins.toLocaleString()} Buy-Ins x ${trip.bullets} Bullets): Expense Rake = ${rakeText} | Breakeven Target = $${Math.round(trip.breakEven).toLocaleString()} | Tool: https://smarter.poker/tools/poker-trip-planner`,
      canonicalUrl: 'https://smarter.poker/tools/poker-trip-planner',
    };
  }

  if (normalizedCmd === 'geo' || normalizedCmd === 'geometric') {
    const nums = queryText
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n) && n > 0);
    const potSize = nums && nums.length >= 1 ? nums[0] : 100;
    const stackSize = nums && nums.length >= 2 ? nums[1] : 300;
    const streets = nums && nums.length >= 3 ? Math.min(3, Math.max(1, Math.round(nums[2]))) : 3;
    // Numbers from src/lib/poker/tools/geometric-bet-calculator.mjs.
    const geoSolved = solveGeometric({ pot: potSize, stack: stackSize, streets, mode: `${streets}e` });
    const spr = geoSolved.spr.toFixed(2);
    const geoPct = (geoSolved.fraction * 100).toFixed(1);

    return {
      command: '!geo',
      text: `[Smarter.Poker Geometric Sizing] Pot ${potSize} / Stack ${stackSize} (SPR ${spr}, ${streets}e): Bet ${geoPct}% Of Pot Per Street To Smoothly Jam River | Defender MDF ${(geoSolved.mdf * 100).toFixed(1)}% | Balanced Bluff Share ${(geoSolved.bluffShare * 100).toFixed(1)}% | Tool: https://smarter.poker/tools/geometric-bet-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/geometric-bet-calculator',
    };
  }

  if (normalizedCmd === 'table' || normalizedCmd === 'tableselect') {
    // !table <recreational players> <avg stack BB> <rake cap $> [big blind $]
    const nums = queryText
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n) && n >= 0);
    // ONE rule-of-thumb estimate for every surface
    // (src/lib/poker/tools/table-selection-calculator.mjs). The chat command
    // has no straddle or bomb pot arguments, so both are 0 and the text says so.
    const est = tableEstimate({
      recs: nums && nums.length >= 1 ? nums[0] : 3,
      depth: nums && nums.length >= 2 ? nums[1] : 150,
      rake: nums && nums.length >= 3 ? nums[2] : 5,
      bb: nums && nums.length >= 4 && nums[3] > 0 ? nums[3] : 5,
      straddle: 0,
      bomb: 0,
    });

    return {
      command: '!table',
      text: `[Smarter.Poker Table Estimate] ${est.recs} Recreational Players, ${est.depth}BB Avg Stack, $${est.rake} Rake Cap, $${est.bb} BB, No Straddles Or Bomb Pots: Rule-Of-Thumb Estimate = ${est.netBbHr.toFixed(1)} BB/Hr After Rake, Tier ${est.tierLabel} (${TABLE_RULE_SHORT}) | Tool: https://smarter.poker/tools/table-selection-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/table-selection-calculator',
    };
  }

  if (normalizedCmd === 'exploit' || normalizedCmd === 'archetype') {
    const cleanQ = queryText.toLowerCase().trim();
    const archetypeMap = {
      omc: { slug: 'omc', label: 'OMC (8/3 Ultra-Nit)', tip: 'Steal Blinds Relentlessly; Fold Overpairs To Any Postflop Raise Or 3-Bet' },
      nit: { slug: 'omc', label: 'OMC (8/3 Ultra-Nit)', tip: 'Steal Blinds Relentlessly; Fold Overpairs To Any Postflop Raise Or 3-Bet' },
      station: { slug: 'calling-station', label: 'Calling Station (46/6)', tip: 'Bluff 0% Of Hands; Value-Bet 80%-125% Pot With Top Pair Good Kicker+' },
      'calling-station': { slug: 'calling-station', label: 'Calling Station (46/6)', tip: 'Bluff 0% Of Hands; Value-Bet 80%-125% Pot With Top Pair Good Kicker+' },
      maniac: { slug: 'maniac', label: 'Maniac / Whale (62/44)', tip: 'Tighten Flats To High-Card Bluff-Catchers & Let Them Punt 3 Streets' },
      tag: { slug: 'tag', label: 'TAG Regular (21/17)', tip: 'Float Flop C-Bets IP & Attack Their Capped Turn Checks With 75% Pot' },
      lag: { slug: 'lag', label: 'LAG Crusher (31/25)', tip: 'Trap With Slowplayed Sets/Overpairs & 4-Bet Bluff Polarized Blockers' },
      'short-stack': { slug: 'short-stack', label: 'Short-Stack Capper (20-40BB)', tip: 'Fold Speculative Suited Connectors To 3-Bets; Isolate With High Broadways' },
      trapper: { slug: 'trapper', label: 'Passive Trapper (26/11)', tip: 'Check Back Medium Value On Wet Rivers & Fold To Sudden River Check-Jams' },
      gto: { slug: 'gto-grinder', label: 'GTO Grinder (25/21)', tip: 'Under-Bluff Their MDF Bluff-Catchers & Exploit High-Rake Multiway Pots' },
    };
    const matched = archetypeMap[cleanQ] || archetypeMap.omc;

    return {
      command: '!exploit',
      text: `[Smarter.Poker Exploit] Vs ${matched.label}: ${matched.tip} | 8 Player Archetype Guides: https://smarter.poker/learn/player-types`,
      canonicalUrl: 'https://smarter.poker/learn/player-types',
    };
  }

  if (normalizedCmd === 'intl' || normalizedCmd === 'international') {
    const cleanQ = queryText.toLowerCase().trim().replace(/\s+/g, '-');
    const intlMap = {
      london: { slug: 'london', label: 'London, UK (Hippodrome / Empire / Vic)', info: '£1/£2-£5/£10 | 5% Rake Cap | 100% Tax-Free UK Gambling Winnings' },
      barcelona: { slug: 'barcelona', label: 'Barcelona, Spain (Casino Barcelona)', info: '€1/€3-€10/€25 | 5% Rake Cap | Home Of EPT Barcelona' },
      rozvadov: { slug: 'rozvadov', label: "Rozvadov, Czechia (King's Resort)", info: '160+ Tables | €1/€3-€50/€100 PLO | Home Of WSOP Europe' },
      'monte-carlo': { slug: 'monte-carlo', label: 'Monte Carlo, Monaco (Sporting)', info: '€2/€5-€25/€50+ | Zero Local Income Tax | EPT Grand Final' },
      prague: { slug: 'prague', label: "Prague, Czechia (Hilton King's / Savarin)", info: '€1/€3-€5/€10 | 5% Rake Cap | EPT Prague December Hub' },
      manila: { slug: 'manila', label: 'Manila, Philippines (Okada / Newport)', info: '₱50/₱100-₱200/₱400 | Low Rake Cap | APPT & APT Hub' },
      macau: { slug: 'macau', label: 'Macau SAR (Wynn / Venetian)', info: 'HK$25/$50-HK$100/$200+ | High-Stakes Cash Capital Of Asia' },
      melbourne: { slug: 'melbourne', label: 'Melbourne, Australia (Crown)', info: 'A$2/A$5-A$10/A$25 | 100% Tax-Free Australian Winnings' },
      montreal: { slug: 'montreal', label: 'Montreal, Canada (Playground)', info: 'C$1/C$2-C$5/C$10 | Free Food/Drinks | Tax-Free Recreational Wins' },
      nassau: { slug: 'nassau', label: 'Nassau, Bahamas (Atlantis / Baha Mar)', info: '$2/$5-$25/$50+ USD | Home Of WSOP Paradise' },
    };
    const matched = intlMap[cleanQ] || intlMap.london;

    return {
      command: '!intl',
      text: `[Smarter.Poker International] ${matched.label}: ${matched.info} | Global Hub: https://smarter.poker/poker-rooms/international`,
      canonicalUrl: 'https://smarter.poker/poker-rooms/international',
    };
  }

  if (normalizedCmd === '3way' || normalizedCmd === 'multiway') {
    const nums = queryText
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n) && n > 0);
    const eq1 = nums && nums.length >= 1 && nums[0] <= 95 ? nums[0] : 45;
    const eq2 = nums && nums.length >= 2 && nums[1] <= 95 ? nums[1] : 30;
    const eq3 = Math.max(1, Number((100 - eq1 - eq2).toFixed(1)));
    // Three equal 100BB stacks and 15BB dead: one pot, so the typed equities apply to all of it.
    const threeWay = solveMultiwayAllIn({
      dead: 15,
      players: [{ stack: 100 }, { stack: 100 }, { stack: 100 }],
      potEquities: [[eq1, eq2, eq3]],
    });
    const netEvBb = threeWay.players[0].netEv.toFixed(1);
    const breakEvenPct = ((100 / threeWay.pots[0].amount) * 100).toFixed(1);

    return {
      command: '!3way',
      text: `[Smarter.Poker 3-Way All-In] Typed Equities ${eq1}% / ${eq2}% / ${eq3}% (Three 100BB Stacks + 15BB Dead): Hero Net EV = ${Number(netEvBb) >= 0 ? '+' : ''}${netEvBb}BB (Breakeven = ${breakEvenPct}% Equity) | Exact From Hole Cards: https://smarter.poker/tools/multiway-all-in-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/multiway-all-in-calculator',
    };
  }

  if (normalizedCmd === 'mystery' || normalizedCmd === 'mysterybounty') {
    const nums = queryText
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n) && n > 0);
    const pool = nums && nums.length >= 1 ? Math.round(nums[0]) : 120000;
    const env = nums && nums.length >= 2 ? Math.max(1, Math.round(nums[1])) : 40;

    return {
      command: '!mystery',
      text: mysteryStreamLine({ pool, envelopes: env }),
      canonicalUrl: 'https://smarter.poker/tools/mystery-bounty-tracker',
    };
  }

  if (normalizedCmd === 'bf' || normalizedCmd === 'bubblefactor') {
    // Computed from ICM for the stacks typed. Hero and villain take seats 1
    // and 2 of the calculator's default four-handed table; a third and fourth
    // number replace the other two stacks. The reply names the table used.
    const nums = queryText
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n) && n > 0);
    const typed = nums && nums.length >= 2 ? nums.slice(0, 4) : [40, 25];
    const spot = solveStreamBubbleFactor(typed);
    const [heroBb, villainBb, thirdBb, fourthBb] = spot.stacks;
    const prizes = spot.payouts.map((p) => `$${Math.round(p / 1000)}K`).join('/');
    const cell = spot.cell;
    const bf = cell.bubbleFactor === null ? null : cell.bubbleFactor.toFixed(2);
    const reqEq = cell.requiredEquityPct === null ? null : cell.requiredEquityPct.toFixed(1);
    const result =
      bf === null
        ? 'No Bubble Factor (Nothing To Gain)'
        : `Bubble Factor = ${bf}x | Required All-In Equity = ${reqEq}% (${cell.riskPremiumPct >= 0 ? '+' : ''}${cell.riskPremiumPct.toFixed(1)}% Risk Premium)`;

    return {
      command: '!bf',
      text: `[Smarter.Poker Bubble Factor] ${heroBb}BB Hero vs ${villainBb}BB Villain (4-Handed ICM, Others ${thirdBb}BB/${fourthBb}BB, Prizes ${prizes}): ${result} | Tool: https://smarter.poker/tools/bubble-factor-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/bubble-factor-calculator',
    };
  }

  if (normalizedCmd === 'bluffcatch' || normalizedCmd === 'rivercall') {
    const nums = queryText
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n) && n > 0);
    const potSize = nums && nums.length >= 1 ? nums[0] : 100;
    const betSize = nums && nums.length >= 2 ? nums[1] : 75;
    const bluffCatch = solveBluffCatch({ pot: potSize, bet: betSize });
    const reqBluffPct = (bluffCatch.requiredBluffShare * 100).toFixed(1);
    const mdfPct = (bluffCatch.mdf * 100).toFixed(1);

    return {
      command: '!bluffcatch',
      text: `[Smarter.Poker Bluff-Catch] Facing ${betSize} Into ${potSize}: Need Villain Bluffing >= ${reqBluffPct}% To Call | Defender MDF = ${mdfPct}% | Blocker Solver: https://smarter.poker/tools/bluff-catching-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/bluff-catching-calculator',
    };
  }

  if (normalizedCmd === 'barrel' || normalizedCmd === 'triplebarrel') {
    const nums = queryText
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n) && n > 0);
    const fPct = nums && nums.length >= 1 ? Math.round(nums[0]) : 33;
    const tPct = nums && nums.length >= 2 ? Math.round(nums[1]) : 75;
    const rPct = nums && nums.length >= 3 ? Math.round(nums[2]) : 100;
    // Numbers from src/lib/poker/tools/multi-street-ev-calculator.mjs.
    const cumFold = mdfLine(1, [fPct, tPct, rPct]).foldPct.toFixed(1);

    return {
      command: '!barrel',
      text: `[Smarter.Poker Triple Barrel] ${fPct}% Flop -> ${tPct}% Turn -> ${rPct}% River Line: Cumulative MDF Fold Pressure = ${cumFold}% By River | Multi-Street EV Tool: https://smarter.poker/tools/multi-street-ev-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/multi-street-ev-calculator',
    };
  }

  if (normalizedCmd === 'hu' || normalizedCmd === 'headsup') {
    // !hu [stack] [sb|bb] [ante]. Figures come from src/lib/poker/tools/heads-up-push-fold-calculator.mjs.
    const stackMatch = queryText.match(/\d+(?:\.\d+)?/);
    const isBbCall = /\bbb\b|\bcall\b/i.test(queryText);
    const ante = /\bante\b|\bbba\b/i.test(queryText) && !/\bno\s*ante\b/i.test(queryText) ? 'bba' : 'none';
    const r = solveHeadsUpPushFold({ stackBb: stackMatch ? stackMatch[0] : 12, role: isBbCall ? 'BB_CALL' : 'SB_PUSH', ante });

    return {
      command: '!hu',
      text: `[Smarter.Poker HU Nash] ${r.stackBb}BB Heads-Up Push Or Fold (${r.anteLabel}): Small Blind Pushes ${r.pushPct.toFixed(1)}%, Big Blind Calls ${r.callPct.toFixed(1)}% (Nash Equilibrium) | 1BB-20BB HU Charts: https://smarter.poker/tools/heads-up-push-fold-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/heads-up-push-fold-calculator',
    };
  }

  if (normalizedCmd === 'bvb' || normalizedCmd === 'blindvsblind') {
    // !bvb [stack] [open size]. Pot odds and MDF are exact; the chart share is an approximate rule of thumb.
    const nums = (queryText.match(/\d+(?:\.\d+)?/g) || []).map((n) => parseFloat(n));
    const stackBb = nums.find((n) => n >= 15);
    const sizing = nums.find((n) => n >= 2 && n <= 5);
    const isMtt = /\bmtt\b|\bante\b|\btourney\b|\blimp\b/i.test(queryText);
    const r = solveBlindVsBlind({ stackBb, action: isMtt ? 'SB_MIXED_LIMP' : 'SB_RFI', sizing });
    const chart = r.hasPassive ? `SB ${r.raiseWord} ${r.raisePct.toFixed(1)}% / ${r.passiveWord} ${r.passivePct.toFixed(1)}%` : `SB ${r.raiseWord} ${r.raisePct.toFixed(1)}%`;
    const summary = `Vs A ${r.sizing.toFixed(1)}BB SB Open (No Ante) The BB Needs ${r.bbRequiredEquityPct.toFixed(1)}% Equity To Call, MDF ${r.bbMdfPct.toFixed(1)}% | ${r.stackBb}BB Approximate Chart (Rule Of Thumb, Not A Solver Output): ${chart}`;

    return {
      command: '!bvb',
      text: `[Smarter.Poker BvB] ${summary} | Interactive BvB Explorer: https://smarter.poker/tools/blind-vs-blind-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/blind-vs-blind-calculator',
    };
  }

  if (normalizedCmd === 'shot' || normalizedCmd === 'shottaking') {
    const nums = queryText
      .match(/\d+(?:\.\d+)?/g)
      ?.map((n) => parseFloat(n))
      .filter((n) => Number.isFinite(n) && n > 0);
    // Shared shot-taking module. Arguments are bankroll, base buy-in and
    // target buy-in in dollars (100 BB each); 3 buy-in stop-loss.
    const br = nums && nums.length >= 1 ? Math.round(nums[0]) : 12000;
    const baseBi = nums && nums.length >= 2 ? Math.round(nums[1]) : 300;
    const targetBi = nums && nums.length >= 3 ? Math.round(nums[2]) : 500;
    const plan = solveShotPlan({ bankroll: br, baseBb: baseBi / 100, shotBb: targetBi / 100, stopLossBi: 3 });

    return {
      command: '!shot',
      text: `[Smarter.Poker Shot-Taking] ${describeShotPlan(plan)} (Default Winrates ${plan.wrShot} Shot / ${plan.wrBase} Base BB/100) | Tool: https://smarter.poker/tools/shot-taking-calculator`,
      canonicalUrl: 'https://smarter.poker/tools/shot-taking-calculator',
    };
  }

  if (normalizedCmd === 'corridor' || normalizedCmd === 'corridors') {
    const cleanQ = queryText.toLowerCase().trim();
    const corridorMap = {
      nyc: 'NYC Corridor: Parx Bensalem PA (75m, 48 Tables) | Borgata AC NJ (2h, 52 Tables) | Wind Creek PA (85m, 26 Tables)',
      atlanta: 'Atlanta (ATL) Corridor: Harrah\'s Cherokee NC (2.75h, WSOPC Host) | bestbet Jacksonville FL (5h / 55m Flight, 63 Tables)',
      chicago: 'Chicago (ORD) Corridor: Rivers Des Plaines (5m From ORD, 22 Tables) | Grand Victoria Elgin (40m)',
      dallas: 'Dallas (DFW) Corridor: Texas Card House Dallas (15m, $0 Pot Rake) | WinStar OK (70m, 55 Tables) | Choctaw Durant (75m)',
      lax: 'Los Angeles (LAX) Corridor: Hollywood Park (10m) | Hustler Casino (15m) | Bike (25m) | Commerce Casino (30m, 200+ Tables)',
      las: 'Las Vegas (LAS) Corridor: ARIA (10m) | Bellagio (11m) | Horseshoe WSOP (11m) | Venetian (13m) | Wynn (14m)',
    };
    const key = Object.keys(corridorMap).find((k) => cleanQ.includes(k)) || 'nyc';

    return {
      command: '!corridor',
      text: `[Smarter.Poker Travel Corridors] ${corridorMap[key]} | All 10 Airport & Border Corridors: https://smarter.poker/poker-rooms/corridors`,
      canonicalUrl: 'https://smarter.poker/poker-rooms/corridors',
    };
  }

  return {
    command: '!help',
    text: `[Smarter.Poker Streamer Bot] 44 Commands: !odds, !potodds, !pushfold, !icm, !bounty, !winrate, !plo, !rake, !3bet, !rule, !chop, !outs, !variance, !matchup, !tax, !stake, !iso, !series, !board, !mratio, !straddle, !sat, !bbj, !position, !math, !iq, !wrap, !latereg, !confidence, !trip, !geo, !table, !exploit, !intl, !3way, !mystery, !bf, !bluffcatch, !barrel, !hu, !bvb, !shot, !formula, !corridor | Setup: https://smarter.poker/tools/embeds`,
    canonicalUrl: 'https://smarter.poker/tools/embeds',
  };
}

export default function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const { cmd = 'help', q = '', pot = '', bet = '', format = 'text', channel = '' } = req.query || {};
  const result = evaluateStreamCommand({ cmd, q, pot, bet });
  recordSeoTelemetryEvent({
    category: 'streamer_commands',
    item: result.command || String(cmd || 'help'),
    partner: channel || req.headers?.['nightbot-channel'] || req.headers?.referer || '',
    source: 'stream-cmd',
    req,
  });

  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
  res.setHeader('Access-Control-Allow-Origin', '*');

  if (String(format || '').toLowerCase() === 'json') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.status(200).json({
      ...result,
      available_commands: STREAMER_BOT_COMMANDS,
    });
  }

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  return res.status(200).send(result.text);
}
