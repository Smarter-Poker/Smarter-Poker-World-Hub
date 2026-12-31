/**
 * Model Context Protocol (MCP) Server for Smarter.Poker
 *
 * Implements the standard MCP JSON-RPC protocol specification:
 * - initialize
 * - notifications/initialized
 * - ping
 * - tools/list
 * - tools/call
 *
 * Tools offered:
 * 1. search_poker_venues: Search poker rooms by city, state, or name with stakes and table counts.
 * 2. get_venue_details: Retrieve full profile, daily tournament schedules, and live action for a specific venue ID.
 * 3. search_tournament_series: Search major and regional poker tournament series and championships.
 * 4. get_series_details: Retrieve detailed tournament series schedules, buy-ins, and guarantees for a series ID.
 * 5. calculate_poker_odds: Compute exact equity, win, and tie probabilities for Texas Hold'em and Omaha.
 * 6. get_preflop_chart: Retrieve GTO preflop opening ranges and frequencies for 6-max cash games at 100BB.
 * 7. calculate_icm_payouts: Compute Malmuth-Harville Independent Chip Model tournament equity payouts.
 * 8. get_poker_term_definition: Look up official poker definitions, GTO concepts, and table rules.
 */
import { COMMANDER_PLANS, firstYearCents } from '../commanderPlans.mjs';
import { settleHomeGameCashLedger, buildHomeGameInviteKit, drawHomeGameSeats, calculateHomeGameBountyPayouts } from '../home-games/homeGameSolvers.mjs';
import {
  bankroll as bankrollFacts, toke as tokeFacts, coach as coachFacts, sandbox as sandboxFacts, commander as commanderFacts, messenger as messengerFacts, trivia as triviaFacts, training as trainingFacts, homeGames as homeGamesFacts, video as videoFacts, nearMe as nearMeFacts, clubs as clubsFacts, reels as reelsFacts, preflop as preflopFacts, equity as equityFacts,
} from '../../content/product/productFacts.mjs';
import { SITE_ORIGIN } from '../seo/indexingService.mjs';
import { buildSsrHeaders, internalSsrToken, isInternalSsrOrigin } from '../poker-near-me/seriesSeo.mjs';
import { freeBuyAgentSchedule, FREE_BUY_SUMMARY } from '../freerolls/freeBuySchedule.mjs';
import { calculateEquity, makeCard } from '../poker/pokerOddsEngine.js';
import { calculateICM } from '../../engines/ICMCalculator.js';
import {
  SATELLITE_ICM_MAX_EXPLICIT_STACKS,
  formatBubbleFactor as formatSatelliteBubbleFactor,
  parseStackList as parseSatelliteStackList,
  premiumRuling as satellitePremiumRuling,
  solveSatelliteSpot,
} from '../poker/satelliteIcm.mjs';
import { RFI } from '../../config/solverRanges.js';
import { GLOSSARY_TERMS } from '../../content/glossary/terms.js';
import { LESSONS, LEARN_CATEGORIES, trainingCta } from '../../content/learn/lessons.js';
import { STARTING_HANDS, findStartingHand, getExpandedHandMatchups } from '../../content/learn/hands.js';
import { RESEARCH_REPORTS, findResearchReport } from '../../content/research/reports.js';
import { TRAINING_LIBRARY } from '../../data/TRAINING_LIBRARY.js';
import { SCHEMA_ROUTES } from '../seo/summarySchema.js';
import { getHubPageSummaries } from '../seo/hubPageSummariesData.js';
import {
  AS_OF,
  COMPARE_PAGES,
  PRODUCTS,
  cellFor,
  getComparePage,
  pageSources,
} from '../../content/compare/pages.js';
import mergedPages from '../seo/mergedPages.js';
import { getBacklinkOpportunitiesPayload } from '../seo/backlinkCatalog.mjs';
import { getDatasetCatalogPayload } from '../seo/datasetCatalog.mjs';
import { generateOutreachPackage } from '../seo/outreachEngine.mjs';
import { POKER_RULES, RULES_AS_OF, getRuleBySlug } from '../../content/rules/rules.js';
import { POKER_VARIANTS, GAMES_AS_OF, getGameVariantBySlug } from '../../content/games/variants.js';
import { POKER_MARKET_GUIDES, MARKET_GUIDES_AS_OF } from '../../content/guides/markets.js';
import { HAND_MATCHUPS, getMatchupBySlug } from '../../content/learn/matchups.js';
import { SERIES_GUIDES, getSeriesGuideBySlug } from '../../content/guides/seriesGuides.js';
import { PLAYER_ARCHETYPES, findPlayerArchetype } from '../../content/learn/playerTypes.js';
import { BOARD_TEXTURES, findBoardTexture } from '../../content/learn/boardTextures.js';
import { INTERNATIONAL_POKER_GUIDES, findInternationalGuide } from '../../content/guides/internationalMarkets.js';
import { venueStatsOr } from '../venueClaims.mjs';
// calculator-audit B2
import { BOUNTY_MODEL_LINE, bountyChipEquivalent, requiredEquityPct as bountyRequiredEquityPct, toNumber as bountyToNumber } from '../poker/tools/bounty-calculator.mjs';
import { MYSTERY_MODEL_LINE, solveMysteryBountySpot } from '../poker/tools/mystery-bounty-tracker.mjs';
import { ISO_MODEL_LINE, ISO_RULE_TEXT, isoSizing } from '../poker/tools/iso-calculator.mjs';

// calculator-audit A1
import { solveLateRegSpot, LATE_REG_MODEL_LINE } from '../poker/tools/late-reg-calculator.mjs';

// calculator-audit D2
import { RAKE_MODEL_LINE, RAKE_NOT_MODELLED_LINE, numberOr as rakeNumberOr, rakeShareBasisLabel, solveRakeSpot } from '../poker/tools/rake-calculator.mjs';
import { STRADDLE_MODEL_LINE, STRADDLE_NOT_MODELLED_LINE, callEquityFraction, solveStraddleSpot, stealLineLabel } from '../poker/tools/straddle-calculator.mjs';

// calculator-audit E1
import { solveBankroll } from '../poker/tools/bankroll-calculator.mjs';
import { solveVariance } from '../poker/tools/variance-calculator.mjs';
import { solveWinrateConfidence } from '../poker/tools/winrate-confidence-calculator.mjs';
import { solveStaking } from '../poker/tools/staking-calculator.mjs';

// calculator-audit F1
import { sessionPlan, riskOfRuinBankrollBb, SESSION_STOP_LOSS_RULE, SESSION_BANKROLL_RULE, SESSION_METHOD_LINE } from '../poker/tools/session-planner.mjs';
import { tableEstimate, TABLE_RULE_TEXT, TABLE_TIER_TEXT, TABLE_METHOD_LINE } from '../poker/tools/table-selection-calculator.mjs';
import { mttGrindPlan, MTT_METHOD_LINE, MTT_FIELD_RULE } from '../poker/tools/mtt-grind-planner.mjs';
import { tripBudget, TRIP_METHOD_LINE, TRIP_RAKE_LABEL } from '../poker/tools/poker-trip-planner.mjs';

// calculator-audit F2
import { CHIP_SET_SIZES as HOME_KIT_CHIP_SET_SIZES, chipTubeFormula as homeKitChipTubeFormula, computeHomeGameKit } from '../poker/tools/home-game-kit.mjs';
import { computeHomeGameDirector, HOME_GAME_DIRECTOR_BLIND_LEVELS, HOME_GAME_DIRECTOR_MODEL_LINE } from '../poker/tools/home-game-director.mjs';

// calculator-audit A2
import { ICM_METHOD_LINE, solveIcm } from '../poker/tools/icm-calculator.mjs';
import { CHOP_METHOD_LINE, SAVE_DEAL_DEFINITION, solveChop } from '../poker/tools/chop-calculator.mjs';
import { M_RATIO_METHOD_LINE, solveMRatio } from '../poker/tools/m-ratio-calculator.mjs';
import { BLIND_STRUCTURE_METHOD_LINE, buildBlindSchedule, describeColorUp, describeFinish, describeTargetFit } from '../poker/tools/blind-structure-calculator.mjs';
import { BUBBLE_FACTOR_DEFAULTS, BUBBLE_FACTOR_METHOD_LINE, bubbleFactorMatrix } from '../poker/tools/bubble-factor-calculator.mjs';

// calculator-audit D1
import { computeSidePots } from '../poker/tools/side-pot-calculator.mjs';
import { potLimitRaise, parseAmount as parsePloAmount } from '../poker/tools/plo-bet-calculator.mjs';
import { solveGeometric, GEOMETRIC_MIN_POT } from '../poker/tools/geometric-bet-calculator.mjs';
import { solveSpr } from '../poker/tools/spr-calculator.mjs';
import { solveBarrelLine } from '../poker/tools/multi-street-ev-calculator.mjs';

// calculator-audit E2
import { POKER_TAX_ILLUSTRATIVE_FIGURES, POKER_TAX_ILLUSTRATIVE_LINE, POKER_TAX_LOSS_RULE_LINE, POKER_TAX_LOSS_RULE_SHORT, POKER_TAX_MODEL_LINE, POKER_TAX_W2G_CONFIRM_LINE, estimatePokerTax, normalizeTaxStatus } from '../poker/tools/poker-tax-calculator.mjs';
import { PROMO_EV_MODEL_LINE, PROMO_EV_ODDS_LABEL, resolveBbjTierId, solvePromoEv } from '../poker/tools/promo-ev-calculator.mjs';
import { SHOT_TAKING_MODEL_LINE, finiteOr as shotFiniteOr, solveShotPlan } from '../poker/tools/shot-taking-calculator.mjs';

// calculator-audit C1
import { ploWrapAnswer } from '../poker/tools/plo-outs-calculator.mjs';
import { solveOutsSpot } from '../poker/tools/outs-calculator.mjs';
import { withExactMatchupCounts, exactSpotEquity } from '../poker/tools/poker-odds-calculator.mjs';
import { getToolHandMatchup } from '../../content/tools/handMatchups.js';
import { solvePotOdds } from '../poker/tools/pot-odds-calculator.mjs';
import { solveBluffCatch } from '../poker/tools/bluff-catching-calculator.mjs';
import { resolveHoldemShowdown } from '../poker/tools/who-wins-calculator.mjs';
import { solveMultiwayAllIn } from '../poker/tools/multiway-all-in-calculator.mjs';
import { analyzeFlop, guidelineLine, BOARD_TEXTURE_GUIDELINE_LABEL, BOARD_TEXTURE_GUIDELINE_BASIS } from '../poker/tools/board-texture-analyzer.mjs';

// calculator-audit B1
import { HEADS_UP_METHOD_LINE, HEADS_UP_NOT_MODELLED_LINE, solveHeadsUpPushFold } from '../poker/tools/heads-up-push-fold-calculator.mjs';
import { CHART_MODEL_LABEL, PUSH_FOLD_CHART_METHOD_LINE, PUSH_FOLD_NOT_MODELLED_LINE, solvePushFold } from '../poker/tools/push-fold-calculator.mjs';
import { BVB_CHART_LABEL, BVB_CHART_RULE, BVB_METHOD_LINE, BVB_NOT_MODELLED_LINE, solveBlindVsBlind } from '../poker/tools/blind-vs-blind-calculator.mjs';
import {
  ALLOWED_VERTICALS,
  BAR_LEAGUE_POINTS_SCALE,
  VERTICAL_CONFIG,
  assignAndBalanceMultiTableSeats,
  calculateBarLeaguePlan,
  calculateCharityPlan,
  calculateHomeGamePlan,
  calculateLeaguePoints,
  generateTableCode,
} from '../growth/pokerLeadEngine.mjs';
import { CHARITY_COMPLIANCE_DISCLAIMER, STATE_CHARITY_GUIDES, getStateCharityGuide } from '../growth/stateCharityGuides.mjs';
import { serviceRoleKeyOrNull } from '../server/serviceRoleKey.js';
import { createClient as createSupabaseReadClient } from '@supabase/supabase-js';

export const getHandMatchupBySlug = getMatchupBySlug;

export function parseCardToken(str) {
  const match = String(str || '').trim().match(/^(10|[2-9TJQKA])([shdc])$/i);
  if (!match) return null;
  const rank = match[1].toUpperCase() === 'T' ? '10' : match[1].toUpperCase();
  const suits = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
  return makeCard(rank, suits[match[2].toLowerCase()]);
}

export function normalizeCardGroup(input) {
  if (Array.isArray(input)) {
    return input.map(parseCardToken).filter(Boolean);
  }
  if (typeof input === 'string') {
    const tokens = input.includes(',')
      ? input.split(',')
      : (input.includes(' ')
          ? input.split(' ')
          : input.match(/(?:10|[2-9TJQKA])[shdc]/gi) || []);
    return tokens.map(parseCardToken).filter(Boolean);
  }
  return [];
}

export const MCP_SERVER_INFO = {
  name: 'smarter-poker-mcp-server',
  version: '2.2.0',
  packageVersion: '1.0.8',
};
export const SERVER_INFO = MCP_SERVER_INFO;

const MCP_SYNTHETIC_GROWTH_RE =
  /(?:^|[-_\s:])(?:e2e|postdeploy|synthetic|crest[-_]?cert|playwright|cypress|audit[-_]?probe|qa[\s_-]?(?:walkthrough|table|test)|smoke[\s_-]?test)(?:$|[-_\s:0-9])/i;

export function isSyntheticGrowthRecord(...values) {
  for (const val of values) {
    if (val == null) continue;
    const s = String(val).trim();
    if (!s) continue;
    if (
      /audit\.smarter\.poker/i.test(s) ||
      /^(?:[A-Z]{2,4}-)?E2E/i.test(s) ||
      MCP_SYNTHETIC_GROWTH_RE.test(s)
    ) {
      return true;
    }
  }
  return false;
}

export function inferVerticalFromTableCode(tableCode, rawVertical, meta = null) {
  const code = String(tableCode || '').trim().toUpperCase();
  const rv = String(rawVertical || '').trim().toLowerCase();
  const metaSub = String(
    meta?.vertical_subtype || meta?.verticalSubtype || meta?.league_vertical || ''
  )
    .trim()
    .toLowerCase();
  if (rv === 'creators' || metaSub === 'creators' || code.startsWith('CR-')) return 'creators';
  if (
    rv === 'college_corporate' ||
    metaSub === 'college_corporate' ||
    code.startsWith('CC-') ||
    code.startsWith('CM-')
  ) {
    return 'college_corporate';
  }
  if (rv === 'bar_leagues' || metaSub === 'bar_leagues' || code.startsWith('BL-')) return 'bar_leagues';
  if (rv === 'charities' || metaSub === 'charities' || code.startsWith('CH-') || code.startsWith('CP-')) {
    return 'charities';
  }
  if (rv === 'poker_clubs' || metaSub === 'poker_clubs' || code.startsWith('PC-')) return 'poker_clubs';
  if (rv === 'casino_vendors' || metaSub === 'casino_vendors' || code.startsWith('CV-') || code.startsWith('VN-')) {
    return 'casino_vendors';
  }
  if (rv === 'online_players' || code.startsWith('OP-')) return 'online_players';
  return rv || 'bar_leagues';
}

export const MCP_INSTRUCTIONS = [
  'Smarter.Poker MCP Server v2.2.0 (package release v1.0.8) exposes 91 read-only, deterministic quantitative poker tools, 14 structured prompts, 24 resource templates, 52 interactive calculators, 44 streamer bot commands, 6 Zenodo DOI datasets (10.5281/zenodo.24115647, 10.5281/zenodo.24115636, 10.5281/zenodo.24115447, 10.5281/zenodo.24115452, 10.5281/zenodo.24115453, 10.5281/zenodo.24115454), and Glama Registry metadata (https://glama.ai/mcp/servers/Smarter-Poker/smarter-poker-mcp).',
  'Tool Family Disambiguation Rules:',
  '1. Equity, Showdown & Board Texture Family: Use calculate_poker_odds for multiway card-vs-card equity with specific hole cards or board cards (exact enumeration for every Hold\'em spot and for Omaha with a flop; Omaha preflop is a labelled sample); use calculate_multiway_all_in_ev for 2 to 6 player main pot and side pot all-in EV (exact when hole cards are given); use resolve_holdem_showdown_winner to evaluate two 2-card Hold\'em hands on a 5-card board and determine the exact winning 5-card hand, kicker, or split pot; use analyze_flop_board_texture to classify any 3-card flop (Rainbow/Two-Tone/Monotone, pairing, connectedness, exact draw density, and an approximate rule-of-thumb C-Bet guideline that is not solver output); use get_flop_board_texture_guide for the 12 canonical flop board texture guides (strategy guidelines, not solver output); use lookup_hand_matchup for canonical preflop hand-vs-hand benchmarks (e.g. AA vs KK, AKs vs QQ, 55 vs KTs); use calculate_draw_outs for hypergeometric turn/river draw completion from clean out counts (1-21 outs) and Rule of 4 & 2 error; use calculate_plo_wrap_outs for 4-Card/5-Card Omaha straight wrap outs (exact hypergeometric hit odds, enumerated example hands); use calculate_pot_odds_and_mdf when given pot size and bet size to compute break-even calling equity and Minimum Defense Frequency (MDF); use calculate_river_bluff_catch_ev for river MDF, blocker removal, and bluff-catch EV; use calculate_multi_street_barrel_ev for flop-turn-river cumulative fold equity and triple-barrel breakeven.',
  '2. Preflop, Positional & Exploitative Strategy Family: Use get_preflop_chart to retrieve a full 100BB 6-Max positional opening range matrix; use solve_heads_up_push_fold_nash for the heads-up 1BB-20BB Nash push/fold equilibrium; use solve_blind_vs_blind_matrix for an approximate SB vs BB limp/raise/3-bet chart (a stated rule of thumb, not solver output); use get_poker_position_strategy for detailed seat-by-seat GTO RFI %, 3-Bet %, cold-call %, and BB/100 winrate across all 9-max/6-max seats (utg, utg-1, mp, lj, hj, co, btn, sb, bb); use get_player_archetype_exploit for exploitative counter-strategies against the 8 player archetypes (omc, calling-station, maniac, tag, lag, short-stack, trapper, gto-grinder); use lookup_starting_hand to inspect a single canonical starting hand (any of the 169 hands such as AA, AKs, 87s, 72o); use calculate_preflop_isolation_raise to compute standard-rule 3x/4x + 1x per limper + out-of-position preflop isolation raise sizing (a convention, not solver output); use calculate_straddle_bomb_pot_ev for UTG/Button straddle effective stack reduction and single/double-board bomb pot dead money math; use calculate_geometric_bet_sizing for multi-street 2e/3e geometric pot-fraction bet sizing; use lookup_poker_math_formula for the poker formulas encyclopedia with LaTeX and worked examples; use lookup_mtt_tournament_stage_strategy for the 8 MTT stages playbook; use diagnose_poker_leak_cure for the 12 common poker leaks and EV loss in BB/100; use lookup_hud_stat_gto_benchmark for GTO 6-max/9-max targets and population exploits across 15 HUD stats; use verify_poker_myth_claim to fact-check poker myths with solver equilibrium proof; use batch_solve_poker_spots to solve an array of up to 20 poker math spots in one deterministic batch call.',
  '3. Live Poker Venue, Table Selection, US State Law, Corridors & International Family: Use search_poker_venues to filter cardrooms by city, state, keyword, or venue type; use get_venue_details only after obtaining a numeric venue ID; use score_live_table_selection to grade live cash table profitability (S-Tier to F); use get_regional_market_guide for the 12 regional cardroom hubs; use get_us_state_poker_guide for state-by-state legal status, minimum age, tax withholding rate, rake model, and top poker cities; use lookup_poker_travel_corridor for closest legal poker rooms by metro/airport corridor; use get_international_poker_guide for the 10 global poker destinations (london, barcelona, rozvadov, monte-carlo, prague, manila, macau, melbourne, montreal, nassau).',
  '4. Tournament Series & Festival Planning Family: Use search_tournament_series to search live database schedules; use get_series_details when you have a specific numeric series ID; use get_poker_series_strategy_guide for deep festival strategy, late-reg windows, and bankroll planning across the 10 major poker tours (wsop-las-vegas, wpt-world-championship, mspt-major, etc.) or first-time-guide; use calculate_poker_trip_budget for festival travel overhead and effective expense rake %; use calculate_mtt_session_abi_plan for MTT session exposure, ABI bankroll ratio, and 0-ITM brick risk.',
  '5. Tournament Math, Satellites, Cash Session, Promotions, Staking, Taxes & Hand History Family: Use calculate_icm_payouts for Malmuth-Harville ICM equity; use calculate_bubble_factor_matrix for pairwise final table ICM bubble factors and required equity; use calculate_late_reg_icm_ev for tournament late-registration ICM chip appreciation at 15BB-30BB; use calculate_tournament_m_ratio for Harrington M-Ratio, Effective M, Q-Ratio, and Zone classification; use calculate_satellite_bubble_factor for satellite seat-lock thresholds and bubble factors; use calculate_tournament_chop to compare ICM Chop vs Chip Chop vs Save-Amount deals; use calculate_bounty_chip_equity for PKO/Mystery Bounty chip conversion; use calculate_mystery_bounty_live_pool for remaining mystery bounty envelope EV and chip equivalence; use calculate_cash_session_plan for net $/hr with comps/expenses, stop-loss, and 5% RoR bankroll; use calculate_bankroll_shot_taking_plan for 2-tier bankroll shot-taking and stop-loss triggers; use calculate_bad_beat_jackpot_ev for Bad Beat Jackpot and high-hand promotion EV; use format_poker_hand_history to convert raw hand details into Reddit/Discord markdown with street-by-street SPR; use calculate_bankroll_risk_of_ruin for Risk of Ruin; use simulate_poker_variance and calculate_winrate_confidence_interval for sample confidence intervals; use calculate_poker_taxes_w2g for IRS Form W-2G and Schedule A vs C tax math; use calculate_staking_markup_split for tournament staking markup; use calculate_home_game_chip_set for physical chip tube breakdowns.',
  '6. Live Poker Organizers, Charity Galas, Bar Leagues, Standings & Club Migration Family: Use plan_home_game_night, draw_home_game_random_seats, settle_home_game_cash_ledger, calculate_home_game_bounty_payouts, build_home_game_invite_kit, rebalance_multi_table_poker_seats, and generate_recurring_game_night_kit for home game and multi-table tournament hosting; use plan_charity_poker_fundraiser, plan_charity_gala_with_nonprofit_benchmarks, get_charity_poker_state_guide, and search_public_charity_and_bar_poker_events (alias get_public_charity_and_league_events) for 501(c)(3) charity poker fundraisers, gala nonprofit benchmarks, state compliance guides, and public event discovery; use plan_bar_poker_league_season, get_poker_league_standings_and_embed_kit, and discover_public_poker_leagues_and_circuits for bar, campus, and creator leagues, regional circuits, season points, recaps, and zero-cookie embeds; use plan_poker_club_migration_and_local_demand for migrating clubs, importing CSV/TSV standings, and scoring local venue demand; use calculate_poker_room_software_roi_and_demo for comparing legacy per-table monthly poker room software licensing fees against flat-rate Club Commander operations and generating personalized ROI calculator, 24/7 Club JAQK live floor sandbox, and 14-day trial URLs.',
].join('\n');

export const MCP_TOOLS = [
  {
    name: 'search_poker_venues',
    description: 'Search listed poker rooms and casinos by name, city, state, or venue type across the United States.',
    annotations: {
      title: 'Search Live Poker Venues',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        search: {
          type: 'string',
          description: 'Keyword search for venue name, city, or address (e.g. "Bellagio", "Austin", "Dallas").',
        },
        state: {
          type: 'string',
          description: 'Two-letter US state code or full state name (e.g. "NV", "TX", "California").',
        },
        city: {
          type: 'string',
          description: 'City name (e.g. "Las Vegas", "Houston").',
        },
        type: {
          type: 'string',
          enum: ['casino', 'card_room', 'charity', 'poker_club'],
          description: 'Type of poker venue.',
        },
        limit: {
          type: 'integer',
          description: 'Maximum number of results to return (default: 10, max: 50).',
          default: 10,
        },
      },
    },
  },
  {
    name: 'get_venue_details',
    description: 'Retrieve detailed information, address, phone, games offered, table counts, and tournament schedules for a specific poker venue ID.',
    annotations: {
      title: 'Get Poker Venue Details By ID',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: 'Numeric venue ID (e.g. "2499" for Bellagio Poker Room).',
        },
      },
      required: ['id'],
    },
  },
  {
    name: 'search_tournament_series',
    description: 'Search poker tournament series, championship festivals, and tours (WSOP, WPT, MSPT, RGPS, PGT, DeepStack).',
    annotations: {
      title: 'Search Poker Tournament Series',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        search: {
          type: 'string',
          description: 'Search query for series title, tour, or host venue (e.g. "Venetian", "World Series of Poker", "WPT").',
        },
        tour: {
          type: 'string',
          description: 'Tour abbreviation (e.g. "WSOP", "WPT", "MSPT", "RGPS", "PGT", "DSE").',
        },
        upcoming: {
          type: 'string',
          enum: ['true', 'false'],
          description: 'Filter for upcoming or active series only.',
        },
        limit: {
          type: 'integer',
          description: 'Maximum number of results to return (default: 10, max: 50).',
          default: 10,
        },
      },
    },
  },
  {
    name: 'get_series_details',
    description: 'Retrieve full details for a tournament series, including event schedules, buy-ins, guarantees, and host venue information.',
    annotations: {
      title: 'Get Tournament Series Details By ID',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: 'Numeric series ID (e.g. "468" for DeepStack Showdown).',
        },
      },
      required: ['id'],
    },
  },
  {
    name: 'calculate_poker_odds',
    description: 'Calculate win, tie and equity for Texas Hold\'em and Omaha hands, optionally on a board. Every Hold\'em spot and every Omaha spot with a flop is enumerated exactly over all remaining boards (method: exact); Omaha before the flop is a random sample (method: sampled, iterations deals) and is labelled as one.',
    annotations: {
      title: 'Calculate Multiway Poker Hand Equity & Odds',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        game: {
          type: 'string',
          enum: ['nlhe', 'plo4', 'plo5', 'plo6'],
          description: 'Poker game variant (default: nlhe for No-Limit Texas Hold\'em).',
          default: 'nlhe',
        },
        hands: {
          type: 'array',
          items: {
            oneOf: [
              { type: 'array', items: { type: 'string' } },
              { type: 'string' },
            ],
          },
          description: 'Array of player hands (e.g. [["Ah", "Kd"], ["Qc", "Qd"]] or ["AhKd", "QcQd"]).',
        },
        board: {
          oneOf: [
            { type: 'array', items: { type: 'string' } },
            { type: 'string' },
          ],
          description: 'Optional community board cards (e.g. ["Jh", "Ts", "2c"] or "Jh,Ts,2c").',
        },
        iterations: {
          type: 'integer',
          description: 'Deals to sample when a spot is too large to enumerate (Omaha before the flop only; default: 10000, max: 50000). Ignored for exact spots.',
          default: 10000,
        },
      },
      required: ['hands'],
    },
  },
  {
    name: 'get_preflop_chart',
    description: 'Retrieve GTO opening ranges and frequencies for 6-max cash games at 100BB stack depth.',
    annotations: {
      title: 'Get 100BB 6-Max GTO Preflop Chart',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        position: {
          type: 'string',
          enum: ['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB'],
          description: 'Table position to inspect (default: UTG).',
          default: 'UTG',
        },
      },
    },
  },
  {
    name: 'calculate_icm_payouts',
    description: 'Calculate Malmuth-Harville Independent Chip Model (ICM) tournament equity in dollars from stack sizes and prize payouts. Exact for up to 12 players; above 12 unequal stacks the result is a seeded simulation estimate and is labelled as one (icm_method, monte_carlo_trials).',
    annotations: {
      title: 'Calculate Tournament ICM Payout Equity',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        stacks: {
          type: 'array',
          items: { type: 'number' },
          description: 'Array of chip counts for each player at the table (e.g. [100000, 75000, 50000, 25000]).',
        },
        payouts: {
          type: 'array',
          items: { type: 'number' },
          description: 'Array of tournament payout prize values in order of 1st, 2nd, 3rd, etc. (e.g. [5000, 3000, 1500, 500]).',
        },
      },
      required: ['stacks', 'payouts'],
    },
  },
  {
    name: 'get_poker_term_definition',
    description: 'Look up authoritative definitions, GTO concepts, and rules from the official Smarter.Poker glossary.',
    annotations: {
      title: 'Look Up Poker Glossary Term Definition',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        term: {
          type: 'string',
          description: 'Poker term, jargon, or GTO acronym (e.g. "pot odds", "icm", "3-bet", "straddle", "equity").',
        },
      },
      required: ['term'],
    },
  },
  {
    name: 'get_freeroll_schedule',
    description: 'Retrieve the daily Free Buy freeroll schedule (five free No-Limit Hold\'em tournaments a day), prize guarantees in chips, and entry requirements on Smarter.Poker.',
    annotations: {
      title: 'Get Daily Freeroll Tournament Schedule',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        tier: {
          type: 'string',
          enum: ['all', 'open', 'diamond'],
          description: 'Filter by freeroll tier: "open" for daily open tournaments, "diamond" for Diamond Arena availability (no funded events currently open), or "all".',
          default: 'all',
        },
      },
    },
  },
  {
    name: 'get_platform_feature_specs',
    description: 'Retrieve comprehensive specifications, free alternatives comparisons, URLs, and Markdown specs for all 15 Smarter.Poker platform verticals (Bankroll W-2G Tax Ledger, Dealer Toke Tracker, Jarvis AI Coach, Virtual Sandbox, Club Commander, Video Messenger, Trivia, GTO Training, Home Games, Video Library, Poker Near Me, Club Arena, Social Reels, Preflop Charts, and Equity Calculators).',
    annotations: {
      title: 'Get Smarter.Poker Platform Vertical Specs',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        vertical: {
          type: 'string',
          enum: [
            'all',
            'bankroll',
            'toke_tracker',
            'ai_coach',
            'sandbox',
            'club_commander',
            'messenger',
            'trivia',
            'training',
            'home_games',
            'video_library',
            'poker_near_me',
            'club_arena',
            'social_reels',
            'preflop_charts',
            'equity_calculators',
          ],
          description: 'Specific vertical to inspect, or "all" for the complete 15-vertical directory.',
          default: 'all',
        },
      },
    },
  },
  {
    name: 'search_strategy_lessons',
    description: 'Search and retrieve complete GTO poker strategy lessons, answer-first summaries, mathematical tables, and training tool recommendations from the 40-lesson Smarter.Poker curriculum.',
    annotations: {
      title: 'Search GTO Poker Strategy Lessons',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search keyword or lesson slug (e.g. "pot odds", "3-bet", "icm", "button-opening-range", "c-bet").',
        },
        category: {
          type: 'string',
          enum: ['Preflop', 'Postflop', 'Math', 'Tournaments', 'Cash', 'Bankroll', 'Mental Game', 'Theory'],
          description: 'Optional strategy category filter.',
        },
      },
    },
  },
  {
    name: 'get_competitor_comparison',
    description: 'Retrieve verified, source-cited side-by-side comparison matrices and best-of benchmarks across all 30 Smarter.Poker competitor comparisons (PokerBros, PPPoker, ClubGG, Pokerrrr 2, Bravo Poker Live, PokerAtlas, TableCaptain, GTO Wizard, DTO Poker, Sharp Poker, Pokerbase, Poker Bankroll Tracker, DownCount, Bellagio, Aria, Wynn, Venetian, Commerce, The Lodge, Texas Card House, Borgata, Seminole Hard Rock, Run It Once, Upswing Poker, PokerCoaching, Red Chip Poker, PokerTracker 4, Holdem Manager 3, PioSolver, MonkerSolver, ICMIZER, Equilab).',
    annotations: {
      title: 'Get Verified Competitor Comparison Matrix',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        slug: {
          type: 'string',
          description: 'Comparison slug (e.g. "best-poker-club-apps", "smarter-poker-vs-gto-wizard", "smarter-poker-vs-piosolver", "smarter-poker-vs-run-it-once", "wynn-vs-venetian-las-vegas-poker") or omit to list all 30 verified comparisons.',
        },
      },
    },
  },
  {
    name: 'lookup_starting_hand',
    description: 'Look up combinatorics, 100BB 6-Max GTO positional opening ranges, 3-bet strategies, and preflop equities for any of the 169 canonical Texas Holdem starting hands (e.g. "AA", "KK", "88", "AKs", "AQo", "KJs", "87s", "65s", "J9s", "54s", "72o", "pocket-aces", "ace-king-suited").',
    annotations: {
      title: 'Look Up Canonical Starting Hand (169 Hands)',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        hand: {
          type: 'string',
          description: 'Hand code or slug (e.g. "AA", "KK", "88", "AKs", "AQo", "KJs", "87s", "65s", "J9s", "54s", "72o", "pocket-aces"). Omit to list all 169 canonical starting hand guides.',
        },
      },
    },
  },
  {
    name: 'get_research_report',
    description: 'Retrieve Smarter.Poker research pages (computed poker math, US tax rules, dated directory data, editorial guides; each states the basis of its figures) across all 15 pages (US Live Poker Room Rake & Jackpot Benchmark, Daily Tournament Buy-In Index, GTO vs Population Leak Study, Private Club Software Economics, Poker Dealer Toke & Hourly Rate Benchmark, Tournament ICM Bubble Factor & Risk Premium Study, PLO4/PLO5/PLO6 Equity & Variance Study, US Poker Tax W-2G & Session Accounting Benchmark, Cardroom Waitlist Turnover & Table Utilization Benchmark, Private Poker Club Markup & Union Settlement Study, Mystery Bounty vs PKO EV Study, Short Deck 6+ Equity Benchmark, Double-Board PLO Bomb Pot Study, Live Low-Stakes Population Tendencies, Satellite Bubble Survival Math Study).',
    annotations: {
      title: 'Get Poker Research Report',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        slug: {
          type: 'string',
          description: 'Research report slug (e.g. "us-live-poker-room-rake-and-jackpot-benchmark", "mystery-bounty-vs-pko-ev-and-bounty-power-factor-study") or omit to list all 15 empirical studies.',
        },
      },
    },
  },
  {
    name: 'search_training_simulators',
    description: 'Search and retrieve interactive Smarter.Poker World Hub tools, GTO solvers, ICM calculators, leak scanners, range builders, and all 107 scenario training games by skill topic, format, or slug.',
    annotations: {
      title: 'Search GTO Simulators & 107 Training Games',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Keyword or slug to search (e.g. "icm", "rake", "range builder", "leak", "autopilot", "short deck", "tilt", "warmup", "push/fold"). Omit to list the full simulator and training catalog.',
        },
        category: {
          type: 'string',
          enum: ['ALL', 'SIMULATORS', 'MTT', 'CASH', 'SPINS', 'PSYCHOLOGY', 'ADVANCED'],
          description: 'Optional category filter.',
          default: 'ALL',
        },
      },
    },
  },
  {
    name: 'calculate_pot_odds_and_mdf',
    description: 'Calculate exact poker pot odds ratio, required break-even calling equity, Minimum Defense Frequency (MDF), optimal polarized river bluff ratio, and 1-card/2-card hypergeometric draw completion probabilities.',
    annotations: {
      title: 'Calculate Pot Odds & Minimum Defense Frequency',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        pot: {
          type: 'number',
          description: 'Pot size before the opponent bet (default: 100).',
          default: 100,
        },
        bet: {
          type: 'number',
          description: 'Opponent bet / call amount (default: 50).',
          default: 50,
        },
        outs: {
          type: 'integer',
          description: 'Number of clean unseen draw outs (0 to 20, default: 9).',
          default: 9,
        },
      },
    },
  },
  {
    name: 'calculate_bankroll_risk_of_ruin',
    description: 'Calculate exact Brownian motion poker Risk of Ruin (RoR) percentage and required buy-in buffers for 5% and 1% Risk of Ruin from true winrate (BB/100), standard deviation (BB/100), and bankroll buy-ins.',
    annotations: {
      title: 'Calculate Poker Bankroll Risk Of Ruin (RoR)',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        winrate_bb100: {
          type: 'number',
          description: 'True winrate in Big Blinds per 100 hands (default: 5).',
          default: 5,
        },
        std_dev_bb100: {
          type: 'number',
          description: 'Standard deviation in Big Blinds per 100 hands (e.g. 70 live NLH, 85 online 6-max NLH, 135 PLO4, default: 85).',
          default: 85,
        },
        buy_ins: {
          type: 'number',
          description: 'Current bankroll expressed in 100BB buy-ins (default: 30).',
          default: 30,
        },
      },
    },
  },
  {
    name: 'calculate_bounty_chip_equity',
    description: 'Convert a Progressive Knockout (PKO) or Mystery Bounty dollar amount into tournament chip-equivalent value (cash won now divided by regular-prize-pool dollars per chip; chip-proportional, no ICM) and compute bounty-adjusted required calling equity.',
    annotations: {
      title: 'Calculate PKO & Mystery Bounty Chip Equity',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        bounty_dollars: {
          type: 'number',
          description: 'Immediate cash bounty prize won upon eliminating the player (default: 50).',
          default: 50,
        },
        regular_pool_buyin: {
          type: 'number',
          description: 'Regular prize pool contribution per tournament entry (default: 50).',
          default: 50,
        },
        starting_stack: {
          type: 'number',
          description: 'Tournament starting chip stack (default: 10000).',
          default: 10000,
        },
        regular_prize_pool_dollars: {
          type: 'number',
          description: 'Optional. Total regular (non-bounty) prize pool in dollars. Give it together with total_chips_in_play to use event totals instead of the per-entry figures.',
        },
        retained_bounty_dollars: {
          type: 'number',
          description: 'Optional. Bounty money that is NOT paid out when a player is eliminated and so stays attached to chips: per entry, starting bounty x (1 - share paid now), e.g. 25 for a $50 starting bounty in a standard progressive knockout. Use the event total when giving event totals. Default 0 (flat knockout or mystery bounty). With it, a standard PKO starting bounty is one third of a starting stack.',
        },
        total_chips_in_play: {
          type: 'number',
          description: 'Optional. Total chips in play that share the regular prize pool.',
        },
        pot_chips: {
          type: 'number',
          description: 'Current pot in chips before calling the all-in (default: 15000).',
          default: 15000,
        },
        call_chips: {
          type: 'number',
          description: 'Chips required to call the all-in shove (default: 10000).',
          default: 10000,
        },
      },
    },
  },
  {
    name: 'calculate_side_pots',
    description: 'Calculate exact Multi-Way All-In Main Pot, Side Pots, and Uncalled Bet returns for 2 to 9 players plus dead money (blinds/antes/folded bets).',
    annotations: {
      title: 'Calculate Multi-Way All-In Side Pots',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        contributions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              amount: { type: 'number' },
              folded: { type: 'boolean' },
            },
            required: ['amount'],
          },
          description: 'Array of player chip contributions (e.g. [{"name":"Player 1","amount":2500},{"name":"Player 2","amount":6000},{"name":"Player 3","amount":12000}]).',
        },
        dead_money: {
          type: 'number',
          description: 'Optional dead money from blinds, antes, or folded players (default: 0).',
          default: 0,
        },
      },
      required: ['contributions'],
    },
  },
  {
    name: 'generate_blind_structure',
    description: 'Generate a poker tournament blind schedule, estimated finish level, colour-up schedule and starting chip breakdown from players, starting stack, level duration, target hours of play, and ante format. Blinds grow geometrically to the finish big blind (total chips / 25, a rule of thumb) across the target hours.',
    annotations: {
      title: 'Generate Tournament Blind Structure Schedule',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        players: {
          type: 'integer',
          description: 'Number of entries (default: 18). Sets the total chips in play and so the finish big blind.',
          default: 18,
        },
        starting_stack: {
          type: 'number',
          description: 'Starting tournament chip stack per player (default: 20000).',
          default: 20000,
        },
        level_minutes: {
          type: 'integer',
          description: 'Duration of each blind level in minutes (default: 20).',
          default: 20,
        },
        target_hours: {
          type: 'number',
          description: 'Target total tournament duration in hours (default: 4).',
          default: 4,
        },
        ante_format: {
          type: 'string',
          enum: ['bba', 'none'],
          description: 'Big Blind Ante ("bba") or No Ante ("none", default: "bba").',
          default: 'bba',
        },
      },
    },
  },
  {
    name: 'calculate_spr_sizing',
    description: 'Calculate exact Stack-To-Pot Ratio (SPR), Commitment Zone classification, and 1-street, 2-street, and 3-street Geometric Bet Sizing percentages.',
    annotations: {
      title: 'Calculate Stack-To-Pot Ratio & Geometric Sizing',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        effective_stack: {
          type: 'number',
          description: 'Remaining effective stack size in chips or Big Blinds (default: 90).',
          default: 90,
        },
        pot_size: {
          type: 'number',
          description: 'Current pot size on the flop or turn (default: 10).',
          default: 10,
        },
      },
    },
  },
  {
    name: 'get_citation_and_backlink_kit',
    description: 'Retrieve ready-to-paste HTML backlinks, SVG authority/award badges, Markdown/Substack citations, TwoPlusTwo/CardsChat BBCode, Wikipedia {{cite web}} templates, BibTeX academic records, Zenodo DOIs, Software Heritage SWHIDs, Glama MCP listing, all 44 Twitch/YouTube streamer chatbot commands (!odds, !potodds, !pushfold, !icm, !bounty, !winrate, !plo, !rake, !3bet, !rule, !chop, !outs, !variance, !matchup, !tax, !stake, !iso, !series, !board, !mratio, !straddle, !sat, !bbj, !position, !math, !iq, !wrap, !latereg, !confidence, !trip, !geo, !table, !exploit, !intl, !3way, !mystery, !bf, !bluffcatch, !barrel, !hu, !bvb, !shot, !formula, !corridor), and multilingual embeds across 7 languages (en, es, pt, de, fr, it, ja).',
    annotations: {
      title: 'Get Academic DOI Citation & Streamer Backlink Kit',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        campaign: {
          type: 'string',
          enum: [
            'all',
            'unlinked-brand',
            'competitor-404',
            'cardroom-awards',
            'cpa-tax-w2g',
            'dealer-schools',
            'edu-quant-clubs',
            'podcast-show-notes',
            'multilingual',
          ],
          description: 'Optional outreach or syndication campaign filter (default: "all").',
          default: 'all',
        },
        lang: {
          type: 'string',
          enum: ['en', 'es', 'pt', 'de', 'fr', 'it', 'ja'],
          description: 'Language code for localized HTML/Markdown/BBCode/iframe embed generation (default: "en").',
          default: 'en',
        },
        target: {
          type: 'string',
          description: 'Optional target publication, cardroom, or blog name for personalized outreach templates.',
          default: 'Your Publication',
        },
      },
    },
  },
  {
    name: 'lookup_poker_rule',
    description: 'Look up official Poker Tournament Directors Association (TDA) and Robert\'s Rules of Poker (RROP) floor rulings across all 30 Smarter.Poker rule guides (showdown order, verbal declarations, oversized chip rule, string bets, action out of turn, short all-in reopening, odd chip award, dead button, rabbit hunting, and more).',
    annotations: {
      title: 'Look Up Official TDA & RROP Floor Rule',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Rule slug or keyword (e.g. "showdown-order-who-shows-first", "oversized-chip", "string-bet", "verbal", "reopen"). Omit to list all 30 official floor rulings.',
        },
      },
    },
  },
  {
    name: 'lookup_game_variant',
    description: 'Look up dealing rules, mandatory hole-card usage, betting structures, hand ranking systems, and starting hand strategy tiers across all 15 poker variants (Texas Hold\'em, PLO4, PLO5, PLO6, Big O Hi-Lo, Short Deck 6+, Double-Board PLO Bomb Pots, Pineapple/Crazy Pineapple, 7-Card Stud, Stud Hi-Lo, Razz, 2-7 Triple Draw, NL 2-7 Single Draw, Badugi, H.O.R.S.E. & 8-Game Mix).',
    annotations: {
      title: 'Look Up Poker Game Variant Rules & Strategy',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        variant: {
          type: 'string',
          description: 'Variant slug or keyword (e.g. "pot-limit-omaha-plo4", "short-deck-six-plus", "double-board-plo-bomb-pot", "razz", "badugi"). Omit to list all 15 poker game variants.',
        },
      },
    },
  },
  {
    name: 'get_regional_market_guide',
    description: 'Retrieve live poker room counts, rake/drop/time-collection structures, buy-in caps, flagship venues, and strategic adjustments across the 12 largest US live poker markets (Las Vegas, Los Angeles, Austin, Houston, Dallas, South Florida, Tampa, Atlantic City, Pennsylvania, Connecticut/New England, Northern California, and Arizona).',
    annotations: {
      title: 'Get Regional US Live Poker Market Guide',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        market: {
          type: 'string',
          description: 'Market slug, city, or state code (e.g. "las-vegas-nevada", "los-angeles-california", "houston-texas", "TX", "FL"). Omit to list all 12 regional market guides.',
        },
      },
    },
  },
  {
    name: 'calculate_plo_max_bet_and_rake',
    description: 'Compute exact Pot-Limit Omaha (PLO) maximum raise total (3x last bet + trail calls + center pot), preflop 3-bet/4-bet MDF, and live cash game rake cost in $/hr and BB/100 drag.',
    annotations: {
      title: 'Calculate PLO Max Pot Raise & Live Rake Drag',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        previous_pot: {
          type: 'number',
          description: 'Center pot before current street betting or previous pot in BBs/dollars (default: 1.5).',
          default: 1.5,
        },
        facing_bet: {
          type: 'number',
          description: 'Current bet or raise being faced in BBs/dollars (default: 3.5).',
          default: 3.5,
        },
        trail_calls: {
          type: 'number',
          description: 'Total chips called in between the bettor and hero on this street (default: 0).',
          default: 0,
        },
        hero_already_in: {
          type: 'number',
          description: 'Chips hero has already posted on the current street (e.g. 1.0 in BB, default: 0).',
          default: 0,
        },
        big_blind_dollars: {
          type: 'number',
          description: 'Big blind dollar value for live cash rake BB/100 calculation (default: 3).',
          default: 3,
        },
        rake_cap_dollars: {
          type: 'number',
          description: 'Casino max pot rake cap in dollars (default: 5).',
          default: 5,
        },
        promo_drop_dollars: {
          type: 'number',
          description: 'Additional bad beat / high-hand promotional drop per pot (default: 1). 0 means no promo drop.',
          default: 1,
        },
        rake_percent: {
          type: 'number',
          description: 'Rake percentage taken from each raked pot before the cap (default: 10).',
        },
        hands_per_hour: {
          type: 'number',
          description: 'Hands dealt per hour at the table (default: 28).',
        },
        raked_hand_share_percent: {
          type: 'number',
          description: 'Share of hands that are raked, in percent (default: 70). Models no-flop-no-drop.',
        },
        average_raked_pot_dollars: {
          type: 'number',
          description: 'Average size of a raked pot in dollars (default: 16 big blinds).',
        },
        players_at_table: {
          type: 'integer',
          description: 'Players at the table sharing the rake equally (default: 9).',
        },
        raked_pots_won_per_hour: {
          type: 'number',
          description: 'Optional. Your own raked pots won per hour; replaces the equal share when given.',
        },
        time_charge_half_hour_dollars: {
          type: 'number',
          description: 'Timed seat charge per half hour in dollars, for comparison (default: 7).',
        },
      },
    },
  },
  {
    name: 'calculate_tournament_chop',
    description: 'Compute final-table deal payouts comparing Malmuth-Harville ICM Chop, proportional Chip Chop, and a Save Deal (a cash save set aside for the winner; every prize jump is scaled down to fund it and the reduced ladder is split by ICM).',
    annotations: {
      title: 'Calculate Final Table ICM & Chip Chop Deal',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        stacks: {
          type: 'array',
          items: { type: 'number' },
          description: 'Array of remaining player chip stacks (e.g. [500000, 300000, 200000]).',
        },
        payouts: {
          type: 'array',
          items: { type: 'number' },
          description: 'Array of remaining tournament prize payouts from 1st place down (e.g. [10000, 6000, 4000]).',
        },
        saveAmount: {
          type: 'number',
          description: 'Optional dollar amount set aside for the eventual winner in a Save-Amount deal (default: 0).',
          default: 0,
        },
      },
      required: ['stacks', 'payouts'],
    },
  },
  {
    name: 'simulate_poker_variance',
    description: 'Calculate expected profit (EV), standard deviation in BB and buy-ins, 68%/95%/99.7% normal confidence intervals, probability of loss over a sample, and minimum hands required for 95% statistical confidence.',
    annotations: {
      title: 'Simulate Poker Variance & Confidence Intervals',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        winrateBb100: {
          type: 'number',
          description: 'True winrate in Big Blinds per 100 hands (default: 5).',
          default: 5,
        },
        stdDevBb100: {
          type: 'number',
          description: 'Standard deviation in Big Blinds per 100 hands (e.g. 70 live NLH, 85 6-max online NLH, 135 PLO4, default: 85).',
          default: 85,
        },
        handsPlayed: {
          type: 'number',
          description: 'Total sample size in hands played (default: 50000).',
          default: 50000,
        },
      },
    },
  },
  {
    name: 'calculate_draw_outs',
    description: 'Compute exact hypergeometric poker draw probabilities (Turn %, River %, Flop-to-River %), Rule of 4 and 2 approximation error, and required break-even pot odds for 1 to 21 clean outs.',
    annotations: {
      title: 'Calculate Hypergeometric Poker Draw Outs',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        outs: {
          type: 'integer',
          description: 'Number of clean unseen outs from 1 to 21 (default: 9).',
          default: 9,
        },
        street: {
          type: 'string',
          enum: ['flop', 'turn'],
          description: 'Current street: "flop" (2 cards to come, 47 unseen) or "turn" (1 card to come, 46 unseen, default: "flop").',
          default: 'flop',
        },
      },
    },
  },
  {
    name: 'lookup_hand_matchup',
    description: 'Look up exact preflop win/tie/loss equity, combinatorics, flop texture equity shifts, and 100BB vs 25BB stack-off EV notes for canonical Texas Hold\'em hand-vs-hand matchups (e.g. "aa-vs-kk", "aks-vs-qq", "jj-vs-ako", "55-vs-kts").',
    annotations: {
      title: 'Look Up Canonical Preflop Hand-Vs-Hand Matchup',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        slug: {
          type: 'string',
          description: 'Matchup slug (e.g. "aa-vs-kk", "aks-vs-qq", "jj-vs-ako", "55-vs-kts") or omit to list all 25 canonical matchups.',
        },
        handA: {
          type: 'string',
          description: 'Optional first hand code (e.g. "AA", "AKs", "QQ").',
        },
        handB: {
          type: 'string',
          description: 'Optional second hand code (e.g. "KK", "QQ", "AKo").',
        },
      },
    },
  },
  {
    name: 'calculate_poker_taxes_w2g',
    description: `Estimates the US federal income tax a poker profit adds on top of other income (bracket by bracket, no state tax), net taxable gambling income under Schedule A (itemized session loss deduction: ${POKER_TAX_LOSS_RULE_SHORT} from tax year ${POKER_TAX_ILLUSTRATIVE_FIGURES.taxYear}) vs Schedule C (professional player business expenses + self-employment tax), and a Form W-2G tournament threshold check. Uses tax year ${POKER_TAX_ILLUSTRATIVE_FIGURES.taxYear} ${POKER_TAX_ILLUSTRATIVE_FIGURES.filingStatus} filer brackets verified against IRS sources on ${POKER_TAX_ILLUSTRATIVE_FIGURES.source.verifiedOn}. ${POKER_TAX_W2G_CONFIRM_LINE} Self-employment tax figures are unverified and must be confirmed in IRS Publication 1099. Not tax advice.`,
    annotations: {
      title: 'Calculate US Poker Taxes & Form W-2G Thresholds',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        winning_sessions_dollars: {
          type: 'number',
          description: 'Total gross winning sessions in dollars for the tax year (default: 48000).',
          default: 48000,
        },
        losing_sessions_dollars: {
          type: 'number',
          description: 'Total gross losing sessions in dollars for the tax year (default: 22000).',
          default: 22000,
        },
        filing_status: {
          type: 'string',
          enum: ['recreational', 'pro'],
          description: 'Tax filing classification: "recreational" (Form 1040 + Schedule A itemized losses) or "pro" (Schedule C professional gambler, default: "recreational").',
          default: 'recreational',
        },
        business_expenses_dollars: {
          type: 'number',
          description: 'Qualifying Schedule C poker business expenses such as travel, lodging, and buy-in fees (default: 3500).',
          default: 3500,
        },
        other_taxable_income_dollars: {
          type: 'number',
          description: 'Other annual non-gambling taxable income in dollars (default: 85000).',
          default: 85000,
        },
        single_tournament_net_profit_dollars: {
          type: 'number',
          description: 'Net profit (payout minus buy-in) from a single poker tournament to test against the Form W-2G threshold the calculator uses (default: 6500).',
          default: 6500,
        },
      },
    },
  },
  {
    name: 'calculate_staking_markup_split',
    description: 'Calculates tournament staking package total value, markup price per %, investor share cost, breakeven ROI % required at the given markup, and net payouts for both investor and horse across a given gross cash amount.',
    annotations: {
      title: 'Calculate Tournament Staking Markup & Payout Split',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        package_buyins_dollars: {
          type: 'number',
          description: 'Total face-value buy-ins in the tournament staking package in dollars (default: 10000).',
          default: 10000,
        },
        markup: {
          type: 'number',
          description: 'Markup multiplier applied to the package (e.g. 1.00 to 1.50, default: 1.15).',
          default: 1.15,
        },
        action_sold_percent: {
          type: 'number',
          description: 'Total percentage of action sold by the horse across all backers (default: 50).',
          default: 50,
        },
        investor_share_percent: {
          type: 'number',
          description: 'Percentage share purchased by an individual investor (default: 10).',
          default: 10,
        },
        gross_cashes_dollars: {
          type: 'number',
          description: 'Total gross tournament cashes and refunds at the end of the package (default: 24000).',
          default: 24000,
        },
        estimated_player_roi_percent: {
          type: 'number',
          description: 'Estimated true pre-markup player ROI % for EV analysis (default: 25).',
          default: 25,
        },
      },
    },
  },
  {
    name: 'calculate_preflop_isolation_raise',
    description: 'Calculates pre-flop isolation raise sizing from the standard sizing rule (a convention, not solver output: 3BB online or 4BB live, +1BB per limper, +1.0BB online or +1.5BB live out of position, +0.5BB at 150BB or deeper), projected heads-up flop pot size, and effective stack-to-pot ratio (SPR).',
    annotations: {
      title: 'Calculate Pre-Flop Isolation Raise Sizing & SPR',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        limpers: {
          type: 'integer',
          description: 'Number of open-limpers ahead of Hero from 1 to 6 (default: 2).',
          default: 2,
        },
        position: {
          type: 'string',
          enum: ['IP', 'OOP'],
          description: 'Hero postflop position relative to the limpers: "IP" (CO/BTN) or "OOP" (SB/BB, default: "IP").',
          default: 'IP',
        },
        out_of_position: {
          type: 'boolean',
          description: 'Optional alias for position: true means "OOP", false means "IP". Used when position is not given.',
        },
        effective_stack_bb: {
          type: 'number',
          description: 'Effective starting stack in Big Blinds (default: 100).',
          default: 100,
        },
        environment: {
          type: 'string',
          enum: ['online', 'live'],
          description: 'Game environment: "online" (3BB base open) or "live" (4BB base open, default: "online").',
          default: 'online',
        },
        big_blind_dollars: {
          type: 'number',
          description: 'Dollar value of 1 Big Blind for live cash conversion (default: 5).',
          default: 5,
        },
      },
    },
  },
  {
    name: 'calculate_home_game_chip_set',
    description: 'Calculates optimal starting chip denomination tubes per player (4 to 5 denominations) and total physical chips required for a home cash game or tournament of players (2-30).',
    annotations: {
      title: 'Calculate Home Game Chip Set Denomination Breakdown',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        chip_set_size: {
          type: 'integer',
          description: 'Optional chip case size to split: 300, 500, or 1000. Omit to get the smallest standard case that covers the starting chips plus a 25% bank reserve.',
        },
        players: {
          type: 'integer',
          description: 'Number of players in the home game from 2 to 30 (default: 8).',
          default: 8,
        },
        format: {
          type: 'string',
          enum: ['cash', 'tournament'],
          description: 'Home game format: "cash" or "tournament" (default: "cash").',
          default: 'cash',
        },
        preset: {
          type: 'string',
          enum: ['cash-25-50', 'cash-1-2', 't10000', 't25000'],
          description: 'Denomination preset: "cash-25-50" ($0.25/$0.50), "cash-1-2" ($1/$2), "t10000" (T10,000), or "t25000" (T25,000).',
          default: 'cash-1-2',
        },
        chip_set_size: {
          type: 'integer',
          description: 'Total chip case size (300, 500, or 1000, default: 500).',
          default: 500,
        },
      },
    },
  },
  {
    name: 'get_poker_series_strategy_guide',
    description: 'Returns the complete structure, late-registration window, bankroll plan, and venue survival guide for any major tournament series (wsop-las-vegas, wsop-circuit, wpt-world-championship, wynn-millions, venetian-deepstack, borgata-open, seminole-hard-rock-poker-open, run-good-poker-series, mspt-major, texas-card-house-series) or "first-time-guide" for first-time live poker room etiquette.',
    annotations: {
      title: 'Get Major Poker Series Strategy Or First-Time Live Guide',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        slug: {
          type: 'string',
          description: 'Series slug or alias (e.g. "wsop-las-vegas", "wsop", "wsop-circuit", "wpt-world-championship", "wpt", "wynn-millions", "venetian-deepstack", "borgata-open", "seminole-hard-rock-poker-open", "run-good-poker-series", "mspt-major", "mspt", "texas-card-house-series", or "first-time-guide"). Omit to list all 10 canonical series guides.',
        },
      },
    },
  },
  {
    name: 'analyze_flop_board_texture',
    description: 'Analyzes a 3-card flop (e.g. "As,Kh,7d" or "QsJsTs") for suit texture (Rainbow, Two-Tone, Monotone), board pairing (Unpaired, Paired, Trips), connectedness, exact draw density over all 1,176 holdings, and an approximate rule-of-thumb C-Bet guideline by board class (not solver output).',
    annotations: {
      title: 'Analyze Flop Board Texture & C-Bet Guideline',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        flop: {
          type: 'string',
          description: 'Three flop cards (e.g. "As,Kh,7d", "QsJsTs", or "8d7c6d")',
        },
        pot_type: {
          type: 'string',
          enum: ['srp', '3bet', '4bet'],
          description: 'Pot type: "srp" (Single Raised Pot, default), "3bet", or "4bet"',
        },
      },
      required: ['flop'],
    },
  },
  {
    name: 'calculate_tournament_m_ratio',
    description: 'Computes Dan Harrington\'s M-Ratio, short-handed Effective M-Ratio, Q-Ratio (stack vs average stack), Orbit Cost, Zone Classification (Green, Yellow, Orange, Red, Dead Zone), and minutes remaining before blinding out.',
    annotations: {
      title: 'Calculate Tournament M-Ratio, Effective M & Zone',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        stack: {
          type: 'number',
          description: 'Hero chip stack (e.g. 25000)',
        },
        small_blind: {
          type: 'number',
          description: 'Current small blind (e.g. 500)',
        },
        big_blind: {
          type: 'number',
          description: 'Current big blind (e.g. 1000)',
        },
        ante_total: {
          type: 'number',
          description: 'Total ante posted per hand (e.g. 1000 for a 1000 Big Blind Ante)',
        },
        players_at_table: {
          type: 'integer',
          description: 'Active players dealt in at the table (2-10, default 9)',
        },
        average_stack: {
          type: 'number',
          description: 'Tournament average stack for Q-Ratio calculation (optional, e.g. 40000)',
        },
        hands_per_hour: {
          type: 'number',
          description: 'Hands dealt per hour (default 30 for live, 75 for online)',
        },
      },
      required: ['stack', 'small_blind', 'big_blind'],
    },
  },
  {
    name: 'calculate_cash_session_plan',
    description: 'Computes net hourly cash game profit ($/hr) factoring in BB/100 winrate, hands per hour, casino hourly comps, tips, and session expenses, plus monthly/annual income projection, a rule-of-thumb stop-loss in buy-ins, and the 5% Risk-of-Ruin bankroll from the standard formula sd^2 / (2 x winrate) x ln(20).',
    annotations: {
      title: 'Calculate Cash Game Session Plan & Net Hourly EV',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        big_blind_dollars: {
          type: 'number',
          description: 'Big blind in dollars (e.g. 3 for $1/$3, 5 for $2/$5)',
        },
        winrate_bb100: {
          type: 'number',
          description: 'Expected true winrate in BB/100 hands (e.g. 8 for live, 4 for online)',
        },
        hands_per_hour: {
          type: 'number',
          description: 'Hands dealt per hour (default 28 for live, 85 for online)',
        },
        comps_per_hour_dollars: {
          type: 'number',
          description: 'Casino player reward comps earned per hour in dollars (default 2.0)',
        },
        expenses_per_hour_dollars: {
          type: 'number',
          description: 'Average hourly session expenses/food/travel in dollars (default 3.0)',
        },
        hours_per_month: {
          type: 'number',
          description: 'Planned playing hours per month (default 80)',
        },
        std_dev_bb100: {
          type: 'number',
          description: 'Standard deviation in BB/100 hands (default 75 for live, 90 for online)',
        },
        winrate_bb_per_hour: {
          type: 'number',
          description: 'Optional. Win rate in big blinds per hour, as the session planner page takes it. When given it replaces winrate_bb100 x hands_per_hour / 100 for the hourly figures.',
        },
        buy_in_bb: {
          type: 'number',
          description: 'Optional. Buy-in depth in big blinds for the stop-loss and buy-in figures (default 100).',
        },
      },
      required: ['big_blind_dollars'],
    },
  },
  {
    name: 'calculate_straddle_bomb_pot_ev',
    description: 'Computes live cash game UTG vs Button (Mississippi) straddle effective stack reduction, halved SPR, required steal fold-equity, and single-board vs double-board bomb pot dead money and minimum flop equity to commit.',
    annotations: {
      title: 'Calculate Live Straddle & Bomb Pot EV Math',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        small_blind: {
          type: 'number',
          description: 'Small blind in dollars (e.g. 1 or 2)',
        },
        big_blind: {
          type: 'number',
          description: 'Big blind in dollars (e.g. 3 or 5)',
        },
        straddle_amount: {
          type: 'number',
          description: 'Straddle size in dollars (default 2x big blind)',
        },
        straddle_type: {
          type: 'string',
          enum: ['utg', 'button', 'sleeper'],
          description: 'Straddle position type: "utg" (default), "button" (Mississippi), or "sleeper"',
        },
        effective_stack_dollars: {
          type: 'number',
          description: 'Effective stack in dollars (default 100x big blind)',
        },
        bomb_pot_ante_dollars: {
          type: 'number',
          description: 'Bomb pot ante per player in dollars (default 5x big blind)',
        },
        players: {
          type: 'integer',
          description: 'Number of players dealt into the bomb pot (default 8)',
        },
        boards: {
          type: 'integer',
          enum: [1, 2],
          description: 'Number of bomb pot boards dealt: 1 (single-board) or 2 (double-board split pot, default 2)',
        },
        limpers_in_pot: {
          type: 'integer',
          description: 'Players who have already limped in at the straddle price before the steal raise (default 0)',
        },
        steal_raise_multiple: {
          type: 'number',
          description: 'Steal raise total as a multiple of the straddle (default 3.5)',
        },
        steal_raiser: {
          type: 'string',
          enum: ['straddler', 'other'],
          description: 'Who raises: "straddler" (default, risks the raise less the straddle already posted) or "other" (a player with nothing posted)',
        },
      },
    },
  },
  {
    name: 'format_poker_hand_history',
    description: 'Formats a structured or raw poker hand history into clean Reddit/Discord markdown with street-by-street pot size, Geometric SPR progression, and a shareable /tools/hand-converter URL.',
    annotations: {
      title: 'Format Poker Hand History For Reddit & Discord',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        stakes: {
          type: 'string',
          description: 'Stakes and game format (e.g. "$2/$5 NLH Live 9-Max" or "100NL 6-Max Online")',
        },
        effective_stack_bb: {
          type: 'number',
          description: 'Effective starting stack in Big Blinds (default 100)',
        },
        hero_position: {
          type: 'string',
          description: 'Hero seat position (e.g. "BTN", "CO", "BB")',
        },
        villain_position: {
          type: 'string',
          description: 'Main Villain seat position (e.g. "BB", "UTG", "SB")',
        },
        hero_cards: {
          type: 'string',
          description: 'Hero hole cards (e.g. "AsKs" or "QhQd")',
        },
        preflop_action: {
          type: 'string',
          description: 'Summary of preflop action (e.g. "UTG opens 3BB, Hero 3-bets 9BB on BTN, UTG calls")',
        },
        flop_board: {
          type: 'string',
          description: 'Flop cards (e.g. "Kh 9s 4d")',
        },
        flop_pot_bb: {
          type: 'number',
          description: 'Pot size entering the flop in BB (default 19.5)',
        },
        flop_action: {
          type: 'string',
          description: 'Flop betting action (e.g. "Villain checks, Hero C-bets 6.5BB, Villain calls")',
        },
        turn_card: {
          type: 'string',
          description: 'Turn card (e.g. "2c")',
        },
        turn_action: {
          type: 'string',
          description: 'Turn betting action (optional)',
        },
        river_card: {
          type: 'string',
          description: 'River card (e.g. "Jd")',
        },
        river_action: {
          type: 'string',
          description: 'River betting action (optional)',
        },
      },
    },
  },
  {
    name: 'calculate_satellite_bubble_factor',
    description: 'Computes exact Malmuth-Harville ICM for an equal-prize satellite: target seat stack, hero seat probability, Satellite Bubble Factor, and the equity needed to call an all-in. Pass all_stacks for an exact table; with only hero_stack, every opponent is assumed to hold an equal share of the other chips. Blinds, position and skill are not modelled.',
    annotations: {
      title: 'Calculate Satellite Bubble Factor & Seat-Lock Threshold',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        players_remaining: {
          type: 'integer',
          description: 'Players currently remaining in the satellite (e.g. 12)',
        },
        seats_awarded: {
          type: 'integer',
          description: 'Number of identical prize seats awarded (e.g. 10)',
        },
        hero_stack: {
          type: 'number',
          description: 'Hero current chip stack (e.g. 45000)',
        },
        total_chips_in_play: {
          type: 'number',
          description: 'Total chips in play across all remaining players (optional; defaults to players_remaining * 35000)',
        },
        seat_package_value_dollars: {
          type: 'number',
          description: 'Dollar value of each prize seat or package (default 10000)',
        },
        all_stacks: {
          type: 'array',
          items: { type: 'number' },
          description: 'Optional. Every remaining stack, hero first (2 to 18 stacks). When given, players_remaining and total_chips_in_play are taken from this list and the result is exact for the table.',
        },
        villain_stack: {
          type: 'number',
          description: 'Optional, with all_stacks. The stack of the player moving all in (must be one of the other listed stacks). Defaults to the largest other stack.',
        },
      },
      required: ['players_remaining', 'seats_awarded'],
    },
  },
  {
    name: 'calculate_bad_beat_jackpot_ev',
    description: 'Computes live poker Bad Beat Jackpot (BBJ) qualifier frequency per dealt hand (exactly enumerated showdown ceiling: assumes every hand reaches showdown and both hole cards play, so real tables hit less often), per-seat dollar EV from the payout shares, high-hand promotion EV, and the breakeven jackpot pool from the same formula as the calculator page.',
    annotations: {
      title: 'Calculate Bad Beat Jackpot & High-Hand Promo EV',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        jackpot_pool_dollars: {
          type: 'number',
          description: 'Current Bad Beat Jackpot prize pool in dollars (e.g. 250000)',
        },
        qualifier: {
          type: 'string',
          enum: ['quads-2s', 'quads-8s', 'quads-tens', 'quads-jacks', 'aces-full-of-tens', 'aces-full-of-kings'],
          description: 'Minimum losing hand qualifier (default "aces-full-of-tens")',
        },
        room_share_percent: {
          type: 'number',
          description: 'Percentage of jackpot shared among players at other tables in the room (default 0). The four shares are scaled down if they total more than 100.',
        },
        drop_frequency_percent: {
          type: 'number',
          description: 'Share of dealt hands that pay the promotional drop (default 85)',
        },
        hands_per_hour: {
          type: 'number',
          description: 'Hands dealt per hour at the table (default 30)',
        },
        observed_one_in_hands: {
          type: 'number',
          description: 'Optional: the room\'s own observed jackpot frequency as "1 in N dealt hands". Replaces the enumerated showdown ceiling when given.',
        },
        promo_drop_dollars: {
          type: 'number',
          description: 'Jackpot promotional drop taken per qualifying pot in dollars (default 1.0)',
        },
        table_share_percent: {
          type: 'number',
          description: 'Percentage of jackpot shared among all seated players at the table (default 25)',
        },
        loser_share_percent: {
          type: 'number',
          description: 'Percentage of jackpot awarded to the losing qualifying hand (default 40)',
        },
        winner_share_percent: {
          type: 'number',
          description: 'Percentage of jackpot awarded to the winning hand (default 20)',
        },
        players_at_table: {
          type: 'integer',
          description: 'Active players seated at the table (default 9)',
        },
        high_hand_prize_dollars: {
          type: 'number',
          description: 'Optional hourly/half-hourly High-Hand promotion prize in dollars (default 500)',
        },
        active_tables_in_room: {
          type: 'integer',
          description: 'Number of eligible tables competing for the High-Hand promotion (default 15)',
        },
      },
      required: ['jackpot_pool_dollars'],
    },
  },
  {
    name: 'resolve_holdem_showdown_winner',
    description: 'Evaluates two 2-card Texas Hold\'em hands across a 5-card community board and returns the exact winning 5-card hand, hand rank category, kicker explanation, or split-pot ruling.',
    annotations: {
      title: 'Resolve Hold\'em 7-Card Showdown Winner & Kicker',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        hand_a: {
          type: 'string',
          description: 'Player A two hole cards (e.g. "AsKd" or "Ah,Qh")',
        },
        hand_b: {
          type: 'string',
          description: 'Player B two hole cards (e.g. "AcJc" or "Ks,Qd")',
        },
        board: {
          type: 'string',
          description: 'Five community board cards (e.g. "AdKh9c9s2d" or "Ah,Kd,9c,9s,2d")',
        },
      },
      required: ['hand_a', 'hand_b', 'board'],
    },
  },
  {
    name: 'get_poker_position_strategy',
    description: 'Returns GTO Raise-First-In (RFI) %, 3-Bet %, cold-call %, expected BB/100 winrate, and positional strategy for any 9-max or 6-max poker seat (utg, utg-1, mp, lj, hj, co, btn, sb, bb), linking to /learn/positions/[pos].',
    annotations: {
      title: 'Get Poker Seat Position GTO Ranges & Winrate',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        position: {
          type: 'string',
          description: 'Table seat position slug or alias (e.g. "utg", "utg-1", "mp", "lj", "hj", "co", "btn", "sb", "bb"). Omit to list all 9 canonical positions.',
        },
      },
    },
  },
  {
    name: 'get_us_state_poker_guide',
    description: 'Returns legal real-money live and online poker status, minimum casino age, state tax withholding rate, typical cardroom rake model, and top poker cities for top US states, linking to /poker-rooms/states.',
    annotations: {
      title: 'Get US State Poker Legal Status, Rake & Tax Guide',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        state: {
          type: 'string',
          description: 'US state slug, name, or 2-letter code (e.g. "nevada", "nv", "texas", "tx", "california", "florida", "new-jersey", "pennsylvania", "michigan"). Omit to list all covered states.',
        },
      },
    },
  },
  {
    name: 'calculate_plo_wrap_outs',
    description: 'Computes 4-Card and 5-Card Pot-Limit Omaha (PLO) straight wrap hit probabilities (exact hypergeometric turn and turn+river completion for 9 to 20 outs), with enumerated nut outs and exact flop equity against top set for the 13, 17 and 20-out example hands.',
    annotations: {
      title: 'Calculate PLO Straight Wrap Outs & Redraw Equity',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        wrap_type: {
          type: 'string',
          description: 'Omaha straight wrap type or out count: "9", "13", "16", "17", or "20" (default: "13").',
          default: '13',
        },
        flush_draw: {
          type: 'string',
          enum: ['none', 'single', 'double'],
          description: 'Flush draw held alongside the wrap: "none" or "single" (reported as an upper bound of 9 extra outs, because flush outs overlap straight outs; "double" is treated as "single" since a flop holds one flush draw). Default: "none".',
          default: 'none',
        },
        variant: {
          type: 'string',
          enum: ['plo4', 'plo5'],
          description: 'Omaha game variant: "plo4" (45 unseen cards on flop) or "plo5" (44 unseen cards on flop, default: "plo4").',
          default: 'plo4',
        },
      },
    },
  },
  {
    name: 'calculate_late_reg_icm_ev',
    description: 'Prices one tournament late-registration starting stack with exact Malmuth-Harville ICM, assuming every opponent still in holds an equal stack, against a stated payout ladder; returns its dollar value vs Level 1 and the edge needed to break even.',
    annotations: {
      title: 'Calculate Tournament Late-Registration ICM Equity Boost',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        buy_in_dollars: {
          type: 'number',
          description: 'Total tournament buy-in in dollars (default: 1000).',
          default: 1000,
        },
        rake_percent: {
          type: 'number',
          description: 'Tournament house fee / rake percentage of buy-in (default: 10).',
          default: 10,
        },
        starting_stack_bb: {
          type: 'number',
          description: 'Level 1 starting stack in Big Blinds (default: 200).',
          default: 200,
        },
        late_entry_stack_bb: {
          type: 'number',
          description: 'Stack depth in Big Blinds at late-registration entry (e.g. 15 to 30, default: 20).',
          default: 20,
        },
        field_eliminated_percent: {
          type: 'number',
          description: 'Percentage of total tournament field already eliminated at late-reg entry (default: 42).',
          default: 42,
        },
        paid_spots_percent: {
          type: 'number',
          description: 'Percentage of tournament field paid in the money (default: 15).',
          default: 15,
        },
        total_entries: {
          type: 'number',
          description: 'Total entries when registration closes, the late entrant included (default: 400).',
          default: 400,
        },
        payout_structure: {
          type: 'string',
          description: 'Payout curve from the payout calculator: "top-15" (default), "top-10-heavy", "top-20-flat" or "wta-hu". Ignored when payouts is given.',
        },
        payouts: {
          type: 'array',
          items: { type: 'number' },
          description: 'Optional explicit prizes in dollars, first place first. When given, they replace the payout curve and their sum is the prize pool.',
        },
      },
    },
  },
  {
    name: 'calculate_winrate_confidence_interval',
    description: 'Computes 70%, 95%, and 99% poker winrate confidence intervals (bb/100 or $/hr), standard error, and probability of true loss over a given hand sample.',
    annotations: {
      title: 'Calculate Poker Winrate 70%/95%/99% Confidence Intervals',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        observed_winrate_bb100: {
          type: 'number',
          description: 'Observed or true winrate in BB/100 hands (default: 5).',
          default: 5,
        },
        std_dev_bb100: {
          type: 'number',
          description: 'Standard deviation in BB/100 hands (e.g. 70 live NLH, 85 online 6-max NLH, 135 PLO4, default: 85).',
          default: 85,
        },
        hands_sample: {
          type: 'number',
          description: 'Sample size in total hands played (default: 50000).',
          default: 50000,
        },
      },
    },
  },
  {
    name: 'calculate_poker_trip_budget',
    description: 'Computes total poker festival travel overhead (flights, hotel, food, ground transport), effective expense rake % (overhead divided by total action including re-entry bullets), and break-even gross series winnings required. Hotel and food are both charged once per night entered.',
    annotations: {
      title: 'Calculate Poker Trip Travel Overhead & Breakeven Target',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        nights: {
          type: 'integer',
          description: 'Number of hotel nights for the poker trip (default: 5).',
          default: 5,
        },
        flight_dollars: {
          type: 'number',
          description: 'Round-trip airfare or fuel cost in dollars (default: 450).',
          default: 450,
        },
        hotel_per_night_dollars: {
          type: 'number',
          description: 'Nightly hotel rate including resort fees and taxes in dollars (default: 190).',
          default: 190,
        },
        food_per_day_dollars: {
          type: 'number',
          description: 'Daily food and dining budget in dollars (default: 85).',
          default: 85,
        },
        ground_transport_dollars: {
          type: 'number',
          description: 'Rideshare, parking, and ground transport total in dollars (default: 150).',
          default: 150,
        },
        planned_buyins_dollars: {
          type: 'number',
          description: 'Total planned tournament buy-ins or cash game volume for the trip in dollars (default: 5000).',
          default: 5000,
        },
        expected_roi_percent: {
          type: 'number',
          description: 'Expected pre-expense tournament ROI % (default: 22).',
          default: 22,
        },
        bullets_multiplier: {
          type: 'number',
          description: 'Optional. Average bullets fired per planned buy-in, 1 to 3 (default: 1, meaning planned_buyins_dollars is already your total action). Total action = planned buy-ins x this multiplier.',
          default: 1,
        },
        cash_hours_per_day: {
          type: 'number',
          description: 'Optional. Side cash game hours per day (default: 0).',
          default: 0,
        },
        cash_hourly_dollars: {
          type: 'number',
          description: 'Optional. Expected cash game hourly in dollars (default: 0).',
          default: 0,
        },
      },
    },
  },
  {
    name: 'calculate_geometric_bet_sizing',
    description: 'Computes multi-street 2e and 3e geometric pot-fraction bet sizing g = (((2S + P)/P)^(1/n) - 1) / 2 to put the remaining effective stack all-in smoothly by the river.',
    annotations: {
      title: 'Calculate Multi-Street 2e & 3e Geometric Bet Sizing',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        pot_size: {
          type: 'number',
          description: 'Current pot size in chips or Big Blinds (default: 100).',
          default: 100,
        },
        effective_stack: {
          type: 'number',
          description: 'Remaining effective stack in chips or Big Blinds (default: 300).',
          default: 300,
        },
        streets: {
          type: 'integer',
          enum: [1, 2, 3],
          description: 'Number of betting streets remaining to get all-in (1, 2, or 3, default: 3).',
          default: 3,
        },
      },
    },
  },
  {
    name: 'score_live_table_selection',
    description: 'Grades a live cash game table (S to F) with one rule-of-thumb estimate in BB per hour built from recreational player count, average stack depth in BB, straddle frequency, bomb pots and the rake cap. The output is an estimate from a stated rule (returned with it), not a measured win rate.',
    annotations: {
      title: 'Score Live Cash Game Table Selection Profitability',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        vpip_whales_count: {
          type: 'integer',
          description: 'Number of loose-passive recreational players (VPIP > 45%) at the table (0-8, default: 3).',
          default: 3,
        },
        avg_stack_bb: {
          type: 'number',
          description: 'Average table stack depth in Big Blinds (default: 150).',
          default: 150,
        },
        rake_cap_dollars: {
          type: 'number',
          description: 'Casino maximum pot rake cap in dollars (default: 5).',
          default: 5,
        },
        big_blind_dollars: {
          type: 'number',
          description: 'Big blind dollar value (e.g. 3 for $1/$3, 5 for $2/$5, default: 5).',
          default: 5,
        },
        straddle_or_bomb_pot_active: {
          type: 'boolean',
          description: 'Coarse switch used only when straddle_frequency_percent and bomb_pots_per_orbit are both omitted: true is read as straddles on half the hands (50%) and no bomb pots, false as neither (default: true).',
          default: true,
        },
        straddle_frequency_percent: {
          type: 'number',
          description: 'Optional. Share of hands straddled, 0 to 100. Overrides straddle_or_bomb_pot_active.',
        },
        bomb_pots_per_orbit: {
          type: 'number',
          description: 'Optional. Bomb pots per orbit, 0 to 3 (default: 0).',
        },
      },
    },
  },
  {
    name: 'calculate_mtt_session_abi_plan',
    description: 'Computes MTT tournament grind session total exposure, Average Buy-In (ABI) bankroll ratio, the probability of zero cashes (1 - ITM)^tournaments from the ITM rate you supply, and expected session profit (exposure x ROI).',
    annotations: {
      title: 'Calculate MTT Session ABI Exposure & 0-ITM Brick Risk',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        tournaments_count: {
          type: 'integer',
          description: 'Number of MTT tournaments scheduled in the grind session (default: 12).',
          default: 12,
        },
        average_buy_in_dollars: {
          type: 'number',
          description: 'Average Buy-In (ABI) per tournament in dollars (default: 55).',
          default: 55,
        },
        expected_bullets_per_mtt: {
          type: 'number',
          description: 'Average entries/bullets fired per tournament including re-entries (default: 1.25).',
          default: 1.25,
        },
        itm_rate_percent: {
          type: 'number',
          description: 'Your In-The-Money (ITM) rate: percent of tournaments cashed, re-entries included, 0 to 100 (default: 18). It is used as given, never derived from ROI.',
          default: 18,
        },
        expected_roi_percent: {
          type: 'number',
          description: 'Expected net tournament ROI percentage (default: 25).',
          default: 25,
        },
        bankroll_dollars: {
          type: 'number',
          description: 'Total dedicated MTT bankroll in dollars (default: 12000).',
          default: 12000,
        },
      },
    },
  },
  {
    name: 'get_player_archetype_exploit',
    description: 'Returns exploitative counter-strategy, VPIP/PFR profile, and primary leaks across 8 poker player archetypes (omc, calling-station, maniac, tag, lag, short-stack, trapper, gto-grinder).',
    annotations: {
      title: 'Get Exploitative Strategy By Poker Player Archetype',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        archetype: {
          type: 'string',
          description: 'Player archetype slug or alias (e.g. "omc", "calling-station", "maniac", "tag", "lag", "short-stack", "trapper", "gto-grinder"). Omit to list all 8 archetypes.',
        },
      },
    },
  },
  {
    name: 'get_flop_board_texture_guide',
    description: 'Returns a strategy guide for 12 canonical flop board textures: an approximate rule-of-thumb C-bet guideline taken from the board texture analyzer (not solver output), range and nut advantage notes, and a turn barrel plan.',
    annotations: {
      title: 'Get Flop Board Texture Strategy Guide',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        texture: {
          type: 'string',
          description: 'Canonical flop board texture slug (e.g. "ace-high-dry-rainbow", "king-high-dry-rainbow", "double-broadway-two-tone", "triple-broadway-wet", "mid-connected-wet", "low-connected-board", "low-disconnected-rainbow", "monotone-flush-flop", "high-paired-board", "low-paired-board", "wheel-ace-low-board", "queen-jack-dynamic"). Omit to list all 12 canonical textures.',
        },
      },
    },
  },
  {
    name: 'get_international_poker_guide',
    description: 'Returns international poker destination intelligence (flagship rooms, currency, stakes, rake caps, tax rules, and major festivals) across 10 global cities (london, barcelona, rozvadov, monte-carlo, prague, manila, macau, melbourne, montreal, nassau).',
    annotations: {
      title: 'Get International Poker Destination & Tax Guide',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        city: {
          type: 'string',
          description: 'International city slug (e.g. "london", "barcelona", "rozvadov", "monte-carlo", "prague", "manila", "macau", "melbourne", "montreal", "nassau"). Omit to list all 10 global destinations.',
        },
      },
    },
  },
  {
    name: 'calculate_multiway_all_in_ev',
    description: 'Computes multiway (2 to 6 player) all-in Main Pot and Side Pot chip EV and net profit/loss per player across uneven stacks. With hole_cards it enumerates every board exactly and decides each pot among its eligible players; with typed equities it needs one equity set per pot.',
    annotations: {
      title: 'Calculate 3-Way & 4-Way Multiway All-In Main & Side Pot EV',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        stacks: {
          type: 'array',
          items: { type: 'number' },
          description: 'All-in stack sizes for 3 or 4 players (e.g. [100, 180, 300]).',
          default: [100, 180, 300],
        },
        equities_percent: {
          type: 'array',
          items: { type: 'number' },
          description: 'Main-pot equity percentages for each player summing to ~100 (e.g. [45, 35, 20]). Ignored when hole_cards is given. Side pots need side_pot_equities_percent.',
          default: [45, 35, 20],
        },
        dead_money: {
          type: 'number',
          description: 'Extra dead money from blinds/antes/folds in the center pot (default: 15).',
          default: 15,
        },
        hole_cards: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional. Hold\'em hole cards per player in stack order (e.g. ["As Ah", "Kd Kc", "Qh Qs"]). When given, every board is enumerated exactly and equities_percent is ignored.',
        },
        board: {
          type: 'string',
          description: 'Optional known board cards (3, 4 or 5), used with hole_cards (e.g. "Kh 7d 2c").',
        },
        side_pot_equities_percent: {
          type: 'array',
          items: { type: 'array', items: { type: 'number' } },
          description: 'Optional, typed-equity mode only. One array per side pot (Side Pot 1 first) with the equity of each player eligible for that pot, in player order (e.g. [[81, 19]]).',
        },
      },
    },
  },
  {
    name: 'calculate_mystery_bounty_live_pool',
    description: 'Computes remaining Mystery Bounty tournament envelope EV, chip equivalence (average envelope divided by regular-prize-pool dollars per chip; no ICM) in chips and current big blinds, and, when pot_chips and call_chips are given, the reduced all-in calling equity threshold.',
    annotations: {
      title: 'Calculate Live Mystery Bounty Remaining Pool EV & Chip Equivalence',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        remaining_bounty_pool_dollars: {
          type: 'number',
          description: 'Total unpulled dollar value remaining in the Mystery Bounty pool (default: 120000).',
          default: 120000,
        },
        envelopes_remaining: {
          type: 'integer',
          description: 'Number of unopened mystery envelopes / players remaining in the bounty phase (default: 40).',
          default: 40,
        },
        top_bounty_remaining_dollars: {
          type: 'number',
          description: 'Largest top mystery envelope still live in the drum (default: 50000).',
          default: 50000,
        },
        regular_prize_pool_remaining_dollars: {
          type: 'number',
          description: 'Remaining regular payout prize pool in dollars (default: 150000).',
          default: 150000,
        },
        total_chips_in_play: {
          type: 'number',
          description: 'Total tournament chips currently in play across all tables (default: 4000000).',
          default: 4000000,
        },
        big_blind_chips: {
          type: 'number',
          description: 'Current Big Blind level in chips (default: 4000).',
          default: 4000,
        },
        pot_chips: {
          type: 'number',
          description: 'Optional. Chips in the pot before the call. Give it with call_chips to get required calling equity.',
        },
        call_chips: {
          type: 'number',
          description: 'Optional. Chips to call the all-in.',
        },
      },
    },
  },
  {
    name: 'calculate_bubble_factor_matrix',
    description: 'Computes the pairwise N x N final table or money-bubble Malmuth-Harville ICM Bubble Factor Matrix, risk premium %, and required all-in calling equity for every player matchup.',
    annotations: {
      title: 'Calculate Pairwise Final Table ICM Bubble Factor Matrix',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        stacks: {
          type: 'array',
          items: { type: 'number' },
          description: 'Array of player chip stacks, 2 to 9 players (e.g. [50, 32, 22, 8]).',
          default: [50, 32, 22, 8],
        },
        payouts: {
          type: 'array',
          items: { type: 'number' },
          description: 'Array of tournament prize payouts, best place first; a place that pays nothing is 0 (e.g. [45000, 30000, 18000, 11000]).',
          default: [45000, 30000, 18000, 11000],
        },
      },
    },
  },
  {
    name: 'calculate_river_bluff_catch_ev',
    description: 'Computes river bluff-catching EV, Minimum Defense Frequency (MDF), optimal polarized bluff ratio Alpha, and card-removal blocker adjustment against an opponent river bet.',
    annotations: {
      title: 'Calculate River Bluff-Catch EV, MDF & Blocker Removal',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        pot_size: {
          type: 'number',
          description: 'Pot size before villain river bet (default: 100).',
          default: 100,
        },
        bet_size: {
          type: 'number',
          description: 'Villain river bet size (default: 75).',
          default: 75,
        },
        villain_value_combos: {
          type: 'number',
          description: 'Estimated number of unblocked value combos in villain range (default: 18).',
          default: 18,
        },
        villain_bluff_combos: {
          type: 'number',
          description: 'Estimated number of bluff combos in villain range (default: 9).',
          default: 9,
        },
        hero_blocks_value_combos: {
          type: 'number',
          description: 'Number of villain value combos removed by hero blockers (default: 3).',
          default: 3,
        },
        hero_blocks_bluff_combos: {
          type: 'number',
          description: 'Number of villain bluff combos removed by hero blockers (default: 0).',
          default: 0,
        },
      },
    },
  },
  {
    name: 'calculate_multi_street_barrel_ev',
    description: 'Computes Flop-Turn-River multi-street cumulative fold equity, street-by-street pot growth, and triple-barrel breakeven bluff threshold across three bet sizings.',
    annotations: {
      title: 'Calculate Flop-Turn-River Multi-Street Barrel EV & Fold Equity',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        starting_pot: {
          type: 'number',
          description: 'Flop starting pot size in BB or dollars (default: 6.5).',
          default: 6.5,
        },
        flop_bet_pct: {
          type: 'number',
          description: 'Flop C-Bet size as percentage of pot (default: 33).',
          default: 33,
        },
        turn_bet_pct: {
          type: 'number',
          description: 'Turn barrel size as percentage of pot (default: 75).',
          default: 75,
        },
        river_bet_pct: {
          type: 'number',
          description: 'River barrel size as percentage of pot (default: 100).',
          default: 100,
        },
        flop_fold_pct: {
          type: 'number',
          description: 'Expected villain fold % on the flop (default: 38).',
          default: 38,
        },
        turn_fold_pct: {
          type: 'number',
          description: 'Expected villain fold % on the turn (default: 44).',
          default: 44,
        },
        river_fold_pct: {
          type: 'number',
          description: 'Expected villain fold % on the river (default: 48).',
          default: 48,
        },
        hero_equity_pct: {
          type: 'number',
          description: 'Optional hero showdown equity % when called on all three streets (default: 0, a pure bluff).',
          default: 0,
        },
      },
    },
  },
  {
    name: 'solve_heads_up_push_fold_nash',
    description: 'Returns the heads-up push or fold Nash equilibrium (small blind push and big blind call ranges and frequencies) for 1BB to 20BB, with or without a big blind ante. The 3-max button role returns an approximate single-caller chart, not Nash.',
    annotations: {
      title: 'Heads-Up 1BB-20BB Push Or Fold Nash Equilibrium',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        stack_bb: {
          type: 'number',
          description: 'Effective stack depth in whole Big Blinds (1 to 20, default: 12).',
          default: 12,
        },
        role: {
          type: 'string',
          enum: ['sb_push', 'bb_call', 'btn_3max_push'],
          description: 'Action role: sb_push (HU small blind push), bb_call (HU big blind call vs push), or btn_3max_push (3-max button push: approximate chart, not Nash).',
          default: 'sb_push',
        },
        ante_pct_bb: {
          type: 'number',
          description: 'Ante: 0 means no ante; any positive value means a big blind ante of 1BB dead money (default: 25).',
          default: 25,
        },
      },
    },
  },
  {
    name: 'solve_blind_vs_blind_matrix',
    description: 'Returns exact big blind pot odds and minimum defence frequency against a small blind open, plus an approximate rule-of-thumb hand chart (not a solver output) for 25BB, 50BB or 100BB.',
    annotations: {
      title: 'Small Blind Vs Big Blind (BvB) Pot Odds, MDF & Approximate Chart',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        stack_bb: {
          type: 'number',
          description: 'Effective BvB stack depth in Big Blinds; the nearest of 25, 50 or 100 is used (default: 100).',
          default: 100,
        },
        format: {
          type: 'string',
          enum: ['cash_raked', 'mtt_ante'],
          description: 'Chart node: cash_raked (small blind raise or fold at 3.0BB) or mtt_ante (small blind raise, limp or fold at 3.5BB). Rake and antes themselves are not modelled.',
          default: 'cash_raked',
        },
      },
    },
  },
  {
    name: 'calculate_bankroll_shot_taking_plan',
    description: 'Computes a two-tier bankroll shot-taking plan: the move-down floor (bankroll minus the stop-loss budget), the probability of gaining the stick target before hitting the floor for a Brownian bankroll with the given winrate and standard deviation, base-stake rebuild hours, and Risk of Ruin %.',
    annotations: {
      title: 'Calculate Two-Tier Bankroll Shot-Taking & Stop-Loss Plan',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        current_bankroll_dollars: {
          type: 'number',
          description: 'Current total poker bankroll in dollars (default: 12000).',
          default: 12000,
        },
        current_stake_buyin_dollars: {
          type: 'number',
          description: 'Standard 100BB buy-in at current base stake in dollars (e.g. 300 for $1/$3, default: 300).',
          default: 300,
        },
        target_stake_buyin_dollars: {
          type: 'number',
          description: 'Standard 100BB buy-in at target higher stake in dollars (e.g. 500 for $2/$5, default: 500).',
          default: 500,
        },
        shot_buyins_allocated: {
          type: 'integer',
          description: 'Number of higher-stake buy-ins risked on the shot before dropping back down (default: 3).',
          default: 3,
        },
        expected_winrate_bb100: {
          type: 'number',
          description: 'Projected winrate at target stake in BB/100 (default: 5). Zero and negative values are accepted.',
          default: 5,
        },
        base_stake_winrate_bb100: {
          type: 'number',
          description: 'Winrate at the current base stake in BB/100, used for rebuild hours and base risk of ruin (default: same as expected_winrate_bb100).',
        },
        std_dev_bb100: {
          type: 'number',
          description: 'Standard deviation in BB/100 used for every probability (default: 85).',
          default: 85,
        },
        stick_target_buyins: {
          type: 'number',
          description: 'Higher-stake buy-ins gained that count as the shot sticking (default: 5).',
          default: 5,
        },
        hands_per_hour: {
          type: 'number',
          description: 'Hands per hour at the base stake, used for rebuild hours (default: 30).',
          default: 30,
        },
      },
    },
  },
  {
    name: 'lookup_poker_math_formula',
    description: 'Queries the Smarter.Poker quantitative formulas encyclopedia for LaTeX equations, algebraic derivations, and worked numerical examples.',
    annotations: {
      title: 'Look Up Poker Math Formula With LaTeX & Worked Example',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        formula: {
          type: 'string',
          description: 'Formula slug or keyword (e.g. "pot-odds", "mdf", "alpha", "polarized-bluff-ratio", "spr", "geometric-sizing", "ev", "icm-malmuth-harville", "bubble-factor", "pko-bounty-chips", "m-ratio", "hypergeometric-outs", "risk-of-ruin", "kelly-criterion", "standard-error-ci"). Omit to list all 15 formulas.',
        },
      },
    },
  },
  {
    name: 'lookup_mtt_tournament_stage_strategy',
    description: 'Queries the 8 Multi-Table Tournament (MTT) stages playbook from Level 1 Deepstack through Ante Kick-In, Late-Reg Close, Money Bubble, Pay-Jump Ladders, Final Table Bubble, Final Table ICM, and Heads-Up.',
    annotations: {
      title: 'Look Up 8-Stage MTT Tournament Playbook Strategy',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        stage: {
          type: 'string',
          description: 'MTT stage slug or number (e.g. "early-deepstack", "ante-kick-in", "late-reg-close", "money-bubble", "in-the-money-laddering", "final-table-bubble", "final-table-icm", "heads-up-title"). Omit to list all 8 stages.',
        },
      },
    },
  },
  {
    name: 'diagnose_poker_leak_cure',
    description: 'Diagnoses 12 common live and online poker strategic leaks, quantifying average EV loss in BB/100, HUD diagnostic symptoms, and step-by-step solver cures.',
    annotations: {
      title: 'Diagnose Poker Strategic Leak & BB/100 EV Cure',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        leak: {
          type: 'string',
          description: 'Leak slug or keyword (e.g. "open-limping", "sb-flatting", "over-defending-bb-vs-ep", "one-and-done-cbet", "never-check-raising-flops", "over-calling-river-bets", "tiny-multiway-value-bets", "ignoring-icm-bubble-factors", "missing-thin-river-value", "autopilot-3bet-sizing", "chasing-non-nut-plo-draws", "playing-tilted-past-stop-loss"). Omit to list all 12 leaks.',
        },
      },
    },
  },
  {
    name: 'lookup_hud_stat_gto_benchmark',
    description: 'Returns GTO 6-Max and 9-Max target ranges, sample-size convergence requirements, and population exploitative thresholds for 15 core poker HUD statistics.',
    annotations: {
      title: 'Look Up Poker HUD Stat GTO 6-Max/9-Max Benchmarks',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        stat: {
          type: 'string',
          description: 'HUD stat code or slug (e.g. "vpip", "pfr", "three-bet", "fold-to-three-bet", "four-bet", "ats-steal", "fold-bb-to-steal", "flop-cbet", "fold-to-flop-cbet", "turn-cbet", "check-raise-flop", "wtsd", "wsd", "wwsf", "aggression-frequency"). Omit to list all 15 HUD stats.',
        },
      },
    },
  },
  {
    name: 'verify_poker_myth_claim',
    description: 'Fact-checks common poker myths and misconceptions with combinatorial mathematics, empirical database evidence, and GTO solver equilibrium proof.',
    annotations: {
      title: 'Fact-Check & Debunk Poker Myth With Solver Proof',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        claim: {
          type: 'string',
          description: 'Myth slug or natural-language claim to verify (e.g. "online-poker-rigged-action-flops", "raise-for-information", "never-go-broke-in-limped-pot", "always-defend-mdf-against-population", "pocket-jacks-lose-most-of-the-time", "late-reg-is-always-bad", "straddling-is-plus-ev", "tipping-and-rake-dont-affect-gto"). Omit to list all 15 debunked myths.',
        },
      },
    },
  },
  {
    name: 'lookup_poker_travel_corridor',
    description: 'Returns the closest legal live poker rooms, drive/flight distance, state tax rules, and rake models for 10 major US metro and airport border corridors.',
    annotations: {
      title: 'Look Up Closest Legal Live Poker Rooms By Travel Corridor',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        corridor: {
          type: 'string',
          description: 'Travel corridor slug or metro/airport name (e.g. "nyc-to-parx-borgata-wind-creek", "atlanta-to-cherokee-and-florida", "chicago-to-rivers-and-hammond", "dallas-to-winstar-choctaw-tch", "boston-to-encore-and-foxwoods", "dc-to-mgm-national-harbor-live", "seattle-to-tulalip-and-portland", "las-vegas-las-airport-corridor", "lax-to-commerce-and-hustler", "fll-mia-to-seminole-hard-rock"). Omit to list all 10 corridors.',
        },
      },
    },
  },
  {
    name: 'batch_solve_poker_spots',
    description: 'Solves an array of up to 20 poker mathematics spots across any calculator in one deterministic batch call, returning calculations, If/Then/Because rules, and canonical permalinks.',
    annotations: {
      title: 'Batch Solve Up To 20 Poker Math Spots In One Call',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        spots: {
          type: 'array',
          description: 'Array of up to 20 spot objects: [{ tool: "pot-odds-calculator", params: { pot: 100, bet: 50 } }, ...].',
          items: {
            type: 'object',
            properties: {
              tool: { type: 'string' },
              params: { type: 'object' },
            },
          },
        },
      },
    },
  },
  {
    name: 'search_us_daily_tournaments',
    description: 'Searches live U.S. daily and nightly poker tournaments across 38+ active states with venue type, buy-in, guarantee, start time, and canonical Smarter.Poker URLs.',
    annotations: {
      title: 'Search Live U.S. Daily & Nightly Poker Tournaments',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        state: {
          type: 'string',
          description: 'Optional 2-letter U.S. state code or state slug (e.g. "NV", "texas", "FL").',
        },
        query: {
          type: 'string',
          description: 'Optional venue, city, tournament name, or game type filter (e.g. "Las Vegas", "PLO", "Wynn").',
        },
        limit: {
          type: 'integer',
          description: 'Maximum rows to return (default 25, max 200).',
          default: 25,
        },
      },
    },
  },
  {
    name: 'get_us_poker_series_calendar',
    description: 'Queries the complete 680+ U.S. poker series calendar (2026-2027 stops, buy-ins, guarantees, and structure links) plus all 12 dedicated 2027 major poker series planning hubs.',
    annotations: {
      title: 'Query Complete U.S. Poker Series Calendar & 2027 Hubs',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        state: {
          type: 'string',
          description: 'Optional 2-letter U.S. state code (e.g. "NV", "FL", "TX").',
        },
        query: {
          type: 'string',
          description: 'Optional series or venue search term (e.g. "WSOP", "RunGood", "Wynn", "Venetian").',
        },
        limit: {
          type: 'integer',
          description: 'Maximum series rows to return (default 25, max 200).',
          default: 25,
        },
      },
    },
  },
  {
    name: 'list_us_poker_tours',
    description: 'Lists all 35 canonical deduplicated U.S. traveling poker tours and premier casino series brands (WSOP, WPT, WSOPC, MSPT, RGPS, PGT, NAPT, Wynn, Venetian, Seminole Hard Rock, Borgata, Lodge) with stop counts and buy-in ranges.',
    annotations: {
      title: 'List All Canonical U.S. Poker Tours',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Optional tour code or brand name filter (e.g. "RGPS", "MSPT", "WPT").',
        },
        traveling: {
          type: 'boolean',
          description: 'Optional filter for traveling national/regional tours only.',
        },
      },
    },
  },
  {
    name: 'get_club_commander_info',
    description: 'Returns authoritative Smarter.Poker Club Commander B2B poker room management software facts, published plan prices and first-year cost, 13 feature/comparison/migration URLs, 10 U.S. state market pages, free room audit, printable blind structure sheets, and zero-cookie website embed builder.',
    annotations: {
      title: 'Get Club Commander Poker Room Software Info & First-Year Cost',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        topic: {
          type: 'string',
          description: 'Optional focus topic: "overview", "pricing", "bravo", "pokeratlas", "embeds", "audit", "blind-structures", or a U.S. state slug (e.g. "texas", "florida", "nevada").',
        },
        tables: {
          type: 'number',
          description: 'Optional poker table count (2-60).',
        },
        current_first_year_cost_usd: {
          type: 'number',
          description: 'Optional first-year cost of the system the room uses now, from its own bill or quote, to set beside Club Commander.',
        },
      },
    },
  },
  {
    name: 'plan_home_game_tournament',
    description: 'Plans a live poker home game tournament using Smarter.Poker Home Game Tournament Director math: calculates exact prize pool, total chips in play, average stack in big blinds and M-ratio, blind levels, and largest-remainder payout splits.',
    annotations: {
      title: 'Plan Poker Home Game Tournament (Blind Clock & Payout Splitter)',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        players: { type: 'number', description: 'Number of initial players (2-200, default 9).' },
        buyin: { type: 'number', description: 'Buy-in amount in USD (default 50).' },
        rebuys: { type: 'number', description: 'Expected rebuys (default 0).' },
        addons: { type: 'number', description: 'Expected add-ons (default 0).' },
        stack: { type: 'number', description: 'Starting chip stack per entry (default 20000).' },
        level_mins: { type: 'number', description: 'Minutes per blind level (5-90, default 20).' },
      },
    },
  },
  {
    name: 'get_home_game_host_kit',
    description: 'Returns the complete Smarter.Poker Home Games & Club Commander Home Game Software host kit: directory URLs, printable rules/bank templates, 1-page QR poster & .ICS calendar builder, partner badges/iframes, RSS 2.0 feed, competitor comparisons, and published pricing.',
    annotations: {
      title: 'Get Home Game Host Kit & Club Commander Home Game Specs',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        state: { type: 'string', description: 'Optional two-letter US state code (e.g. "TX", "NV").' },
      },
    },
  },
  {
    name: 'settle_home_game_cash_ledger',
    description: 'Solves a poker home cash game buy-in and cash-out ledger using exact integer-cent arithmetic: verifies zero-sum chip integrity, computes net profit/loss per player, outputs the minimum number of peer-to-peer Venmo/Zelle/CashApp transfers, and formats a copy-ready SMS/WhatsApp settlement summary.',
    annotations: {
      title: 'Settle Poker Home Cash Game Ledger (Minimum Transfers)',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      required: ['players'],
      properties: {
        currency: { type: 'string', description: 'Currency code: USD, CAD, GBP, EUR, or AUD (default USD).' },
        players: {
          type: 'array',
          description: 'List of players with name, buyIn (total buy-ins + rebuys), and cashOut (final chip value).',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              buyIn: { type: 'number' },
              cashOut: { type: 'number' },
            },
          },
        },
      },
    },
  },
  {
    name: 'generate_home_game_invite_kit',
    description: 'Generates a privacy-safe (zero street addresses) poker home game invite pack with formatted SMS/WhatsApp text, Discord Markdown, and direct Smarter.Poker blind-clock and seat-request links.',
    annotations: {
      title: 'Generate Privacy-Safe Poker Home Game Invite Kit',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        gameName: { type: 'string', description: 'Name of the home game or poker league.' },
        cityState: { type: 'string', description: 'City and state only (never a street address).' },
        schedule: { type: 'string', description: 'Day and time (e.g. "Fridays At 7:30 PM").' },
        stakes: { type: 'string', description: 'Stakes or buy-in label (e.g. "$1/$2 NLH" or "$50 Freezeout").' },
        format: { type: 'string', description: 'Game format (e.g. "No-Limit Hold\'em", "PLO", "Dealer\'s Choice").' },
        maxSeats: { type: 'number', description: 'Maximum seats (2-200, default 9).' },
        buyIn: { type: 'number', description: 'Numeric buy-in amount (default 50).' },
        currency: { type: 'string', description: 'Currency code: USD, CAD, GBP, EUR, or AUD (default USD).' },
        listingUrl: { type: 'string', description: 'Optional public https://smarter.poker/hub/home-games/... URL.' },
      },
    },
  },
  {
    name: 'plan_charity_poker_fundraiser',
    description: 'Calculates tables needed, recommended dealers, table sponsorship revenue, prize pool split, net charity raise, and a 3.5-hour tournament blind schedule for a nonprofit charity poker fundraiser in either cash_split or prize_in_kind mode.',
    annotations: {
      title: 'Plan Charity Poker Fundraiser (Tables, Sponsors & 3.5-Hour Blind Schedule)',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        expected_players: { type: 'number', description: 'Expected number of players (10-2000, default 60).' },
        buy_in: { type: 'number', description: 'Suggested entry donation or buy-in in USD (20-5000, default 100).' },
        duration_hours: { type: 'number', description: 'Target tournament duration in hours (2-7, default 3.5).' },
        rebuy_rate: { type: 'number', description: 'Expected rebuy rate per player (0-2, default 0.45).' },
        table_sponsor_price: { type: 'number', description: 'Sponsorship price per poker table in USD (0-25000, default 250).' },
        charity_retain_pct: { type: 'number', description: 'Percentage of entry donations retained by charity in cash_split mode (20-100, default 55).' },
        prize_mode: {
          type: 'string',
          enum: ['cash_split', 'prize_in_kind'],
          description: 'Fundraiser prize structure mode: "cash_split" or "prize_in_kind" (donated non-cash prizes where charity retains 100% of entries).',
        },
        state: {
          type: 'string',
          description: 'Optional two-letter U.S. state code or state name (e.g. "TX", "california") to include the state educational compliance guide.',
        },
      },
    },
  },
  {
    name: 'get_charity_poker_state_guide',
    description: 'Looks up any U.S. state or District of Columbia charitable gaming organizer guide for nonprofit poker fundraisers, returning the official state agency name, agency website URL, recommended prize mode (cash_split or prize_in_kind), organizer checklist, and educational disclaimer.',
    annotations: {
      title: 'Get U.S. State Charity Poker Fundraiser Organizer Guide',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        state: {
          type: 'string',
          description: 'Two-letter U.S. state or DC code, slug, or state name (e.g. "TX", "CA", "california", "michigan", "district-of-columbia"). Omit to list all 51 jurisdictions.',
        },
      },
    },
  },
  {
    name: 'draw_home_game_seats',
    description: 'Performs a fair Fisher-Yates random seat draw and multi-table balancer for a poker home game or league, balancing players across tables within +-1 seat and returning a copy-ready SMS/WhatsApp seating chart.',
    annotations: {
      title: 'Draw Fair Poker Home Game Seats & Balance Tables',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      required: ['players'],
      properties: {
        players: {
          type: 'array',
          description: 'Array of player names to shuffle and seat.',
          items: { type: 'string' },
        },
        maxPerTable: { type: 'number', description: 'Maximum seats per table (2-10, default 9).' },
        seed: { type: 'number', description: 'Optional numeric seed for deterministic reproducible seating.' },
      },
    },
  },
  {
    name: 'calculate_home_game_bounty_payouts',
    description: 'Calculates exact integer-cent home game knockout and bounty tournament splits: separates total buy-ins into main prize pool and bounty pool, and computes per-player knockout bounty earnings across USD, CAD, GBP, EUR, or AUD.',
    annotations: {
      title: 'Calculate Home Game Knockout & Bounty Tournament Payouts',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        entries: { type: 'number', description: 'Total tournament entries including re-entries (2-200, default 9).' },
        buyIn: { type: 'number', description: 'Total buy-in per entry including bounty (default 50).' },
        bountyPerEntry: { type: 'number', description: 'Bounty portion per entry (default 10).' },
        currency: { type: 'string', description: 'Currency code: USD, CAD, GBP, EUR, or AUD (default USD).' },
        knockouts: {
          type: 'array',
          description: 'Optional list of { player, kos } knockout counts.',
          items: {
            type: 'object',
            properties: {
              player: { type: 'string' },
              kos: { type: 'number' },
            },
          },
        },
      },
    },
  },
  {
    name: 'rebalance_multi_table_poker_seats',
    description: 'Assigns walk-in QR door check-ins to the least-loaded table, processes player eliminations (busted_player_keys), automatically breaks surplus tables when total players drop to <= (tables - 1) * max_per_table, and computes minimal fromTable/fromSeat -> toTable/toSeat balancing moves within +-1 player across all active tables.',
    annotations: {
      title: 'Assign & Rebalance Multi-Table Poker Seats',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        existing_assignments: {
          type: 'array',
          description: 'Existing seated players array: [{ playerKey, displayName, tableNumber, seatNumber }].',
          items: {
            type: 'object',
            properties: {
              playerKey: { type: 'string' },
              displayName: { type: 'string' },
              tableNumber: { type: 'number' },
              seatNumber: { type: 'number' },
            },
          },
        },
        new_player: {
          type: 'object',
          description: 'Optional walk-in QR check-in player ({ playerKey, displayName }) to seat at the least-loaded table.',
          properties: {
            playerKey: { type: 'string' },
            displayName: { type: 'string' },
          },
        },
        busted_player_keys: {
          type: 'array',
          description: 'Optional array of eliminated player keys to remove before table-break and rebalancing.',
          items: { type: 'string' },
        },
        max_per_table: {
          type: 'number',
          description: 'Maximum players per poker table (2-10, default 9).',
        },
      },
    },
  },
  {
    name: 'plan_bar_poker_league_season',
    description: 'Models a multi-week free bar, pub, or tavern poker league season: computes tables per night, 2.5-hour 15-minute pub blind structure, top-10 + attendance + bounty season points scale, total season prize budget, and projected bar food and beverage patron revenue for pitching bar owners.',
    annotations: {
      title: 'Plan Free Bar & Pub Poker League Season & Patron Revenue',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        venues_count: { type: 'number', description: 'Number of participating bar or pub venues (1-100, default 1).' },
        nights_per_week: { type: 'number', description: 'League nights hosted per week per venue (1-7, default 2).' },
        avg_players_per_night: { type: 'number', description: 'Average players checking in per pub poker night (6-300, default 28).' },
        season_weeks: { type: 'number', description: 'Length of the league season in weeks (4-52, default 10).' },
        nightly_bar_gift_card: { type: 'number', description: 'Nightly bar tab or gift card prize in USD (0-5000, default 75).' },
        championship_prize_pool: { type: 'number', description: 'End-of-season championship freeroll prize pool in USD (0-100000, default 1000).' },
        avg_patron_spend_usd: { type: 'number', description: 'Average food and beverage tab per player per night in USD (10-250, default 28).' },
      },
    },
  },
  {
    name: 'search_public_charity_and_bar_poker_events',
    description: 'Search public nonprofit charity poker fundraisers and free bar or pub poker league nights listed on Smarter.Poker by US state and event type, returning verified public RSVP event listings alongside state charitable gaming organizer guidance.',
    annotations: {
      title: 'Search Public Charity & Bar Poker Events Directory',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        state: {
          type: 'string',
          description: 'Optional 2-letter US state code or state slug (e.g. "TX", "MI", "texas", "california").',
        },
        event_type: {
          type: 'string',
          enum: ['all', 'charity', 'bar_league'],
          description: 'Optional event category filter ("all", "charity", or "bar_league"; default: "all").',
          default: 'all',
        },
        limit: {
          type: 'integer',
          description: 'Maximum number of public events to return (1-25, default: 10).',
          minimum: 1,
          maximum: 25,
          default: 10,
        },
      },
    },
  },
  {
    name: 'get_poker_league_standings_and_embed_kit',
    description: 'Retrieve live multi-week poker league season standings for a Smarter.Poker league or table code, compute a deterministic BAR_LEAGUE_POINTS_SCALE nightly points table preview (places 1 through 10 plus participation and knockout bounty bonuses), and return canonical leaderboard, Markdown twin, and zero-cookie iframe HTML embed widget URLs.',
    annotations: {
      title: 'Poker League Season Standings & Iframe Embed Kit',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: 'Smarter.Poker league or table code (for example BL-SEASON, CC-FALL01, or CR-LIVE01). Defaults to BL-SEASON when omitted.',
        },
        entrants_sample: {
          type: 'number',
          description: 'Optional tournament field size (4-270) to compute a nightly points table preview using BAR_LEAGUE_POINTS_SCALE. Defaults to 24.',
        },
        bounties_sample: {
          type: 'number',
          description: 'Optional knockout bounties count (0-20) for 1st-place points breakdown preview. Defaults to 2.',
        },
      },
    },
  },
  {
    name: 'discover_public_poker_leagues_and_circuits',
    description: 'Discover public opt-in bar, campus, corporate, and creator poker leagues and regional multi-venue circuits listed on Smarter.Poker, with optional US state, vertical, and circuit code filters, returning live league standings URLs, QR check-in links, zero-cookie iframe embed URLs, and OBS browser-source overlay templates.',
    annotations: {
      title: 'Discover Public Bar, Campus & Creator Poker Leagues & Regional Circuits',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        state: {
          type: 'string',
          description: 'Optional 2-letter US state code filter (for example TX, FL, CA, IL, MI).',
        },
        vertical: {
          type: 'string',
          description: 'Optional league vertical filter: bar_leagues, college_corporate, creators, or all (default all).',
        },
        circuit_code: {
          type: 'string',
          description: 'Optional regional multi-venue circuit code (for example CIRCUIT-ATX) to aggregate circuit member leagues.',
        },
        limit: {
          type: 'number',
          description: 'Maximum leagues to return (1-50, default 20).',
        },
      },
    },
  },
  {
    name: 'generate_recurring_game_night_kit',
    description: 'Generate a deterministic recurring poker game-night organizer kit across any of the 8 Smarter.Poker verticals (home_games, bar_leagues, charities, poker_clubs, college_corporate, casino_vendors, creators, online_players), including a TDA blind structure preview, balanced multi-table seat draw, recurring RFC 5545 .ics calendar subscription URL, printable 4-Up QR Table-Tent URL, Rainout Rescue Club Arena backup URL, WhatsApp/iMessage Roll-Call Blast text, and 1-click /start/<vertical> organizer launch URL.',
    annotations: {
      title: 'Generate Recurring Poker Game-Night Organizer Kit',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        vertical: {
          type: 'string',
          enum: [
            'home_games',
            'bar_leagues',
            'charities',
            'poker_clubs',
            'college_corporate',
            'casino_vendors',
            'creators',
            'online_players',
          ],
          description: 'Organizer vertical (default "home_games").',
          default: 'home_games',
        },
        gameTitle: {
          type: 'string',
          description: 'Optional recurring game or league title (for example "Thursday Neighborhood Holdem").',
        },
        expectedPlayers: {
          type: 'number',
          description: 'Expected players per night (2-500, default 9).',
          minimum: 2,
          maximum: 500,
          default: 9,
        },
        maxSeatsPerTable: {
          type: 'number',
          description: 'Maximum seats per poker table for balanced multi-table seating (6-10, default 9).',
          minimum: 6,
          maximum: 10,
          default: 9,
        },
        buyInDollars: {
          type: 'number',
          description: 'Optional buy-in or suggested donation in USD (default 40; use 0 for free pub leagues).',
          default: 40,
        },
        recurrence: {
          type: 'string',
          enum: ['weekly', 'biweekly', 'monthly'],
          description: 'Recurring schedule cadence: weekly, biweekly, or monthly (default "weekly").',
          default: 'weekly',
        },
        dayOfWeek: {
          type: 'string',
          description: 'Optional recurring day of week (for example "Thursday" or "Friday").',
        },
        playerNames: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional roster of player names for an instant balanced multi-table seat draw.',
        },
        tableCode: {
          type: 'string',
          description: 'Optional existing Smarter.Poker table code (for example HG-LIVE01 or BL-SEASON); generates a preview code when omitted.',
        },
      },
    },
  },
  {
    name: 'plan_poker_club_migration_and_local_demand',
    description: 'Plan a zero-cost poker club, home game, bar league, charity gala, campus club, casino vendor, or creator community migration from Pokerrrr 2, ClubGG, PokerBros, PokerNow, Meetup, PokerAtlas, Excel, or another platform onto Smarter.Poker. Queries live poker_venues counts and growth_venue_demand local player signals for a city/state (with deterministic offline calculation fallback), parses optional CSV/TSV rawStandingsSample lines into a normalized season standings preview and championship cutline, and returns ready-to-open migration links (/start/<vertical>, Club Arena Rainout Rescue, /leagues, and /embed/local-poker-nights).',
    annotations: {
      title: 'Plan Poker Club Migration, Standings Import & Local Demand',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        sourcePlatform: {
          type: 'string',
          enum: [
            'pokerrrr2',
            'clubgg',
            'pokerbros',
            'pokernow',
            'meetup',
            'pokeratlas',
            'excel',
            'other',
          ],
          description: 'Current platform or spreadsheet being migrated from (default "other").',
          default: 'other',
        },
        vertical: {
          type: 'string',
          enum: [
            'home_games',
            'bar_leagues',
            'poker_clubs',
            'charities',
            'campus_clubs',
            'casino_vendors',
            'creators',
          ],
          description: 'Target Smarter.Poker organizer vertical (default "home_games").',
          default: 'home_games',
        },
        city: {
          type: 'string',
          description: 'Optional city name for local venue and reverse-demand signal lookup (for example "Austin").',
        },
        state: {
          type: 'string',
          description: 'Optional 2-letter US state code or state name (for example "TX", "FL", "CA").',
        },
        playerCount: {
          type: 'number',
          description: 'Expected active club or league player count (2-5000, default 18).',
          minimum: 2,
          maximum: 5000,
          default: 18,
        },
        rawStandingsSample: {
          type: 'string',
          description: 'Optional CSV or TSV season standings rows (for example "Alice,140,5\\nBob,115,5") to normalize into a ranked leaderboard preview and championship cutline.',
        },
      },
    },
  },
  {
    name: 'plan_charity_gala_with_nonprofit_benchmarks',
    description: 'Plan an IRS 501(c)(3) nonprofit charity poker gala with fundraising benchmarks (recommended buy-in, rebuy/add-on multiplier, Silver/Gold/Presenting table sponsor pricing tiers, net-to-charity percentage, tables and dealers needed), state charitable-gaming compliance summary and official .gov regulator reference, matching public upcoming charity events in that state from growth_charity_events (excluding synthetic rows), and zero-friction launch, printable event flyer, and Club JAQK 24/7 live sample floor URLs.',
    annotations: {
      title: 'Plan IRS 501(c)(3) Charity Poker Gala With Nonprofit Benchmarks & State Compliance',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        organization_name: {
          type: 'string',
          description: 'Optional 501(c)(3) nonprofit, school booster, Rotary, VFW, or charity organization name (for example "Austin Youth Foundation").',
        },
        state: {
          type: 'string',
          description: 'Optional two-letter US state code or state name (for example "TX", "CA", "MI", "florida") for state charitable-gaming compliance and upcoming charity events lookup.',
        },
        city: {
          type: 'string',
          description: 'Optional city name for the gala venue and personalized launch URL (for example "Austin").',
        },
        expected_players: {
          type: 'number',
          description: 'Expected gala player count (10-2000, default 72).',
          minimum: 10,
          maximum: 2000,
          default: 72,
        },
        target_raise_dollars: {
          type: 'number',
          description: 'Optional target net charity fundraising goal in USD (500-1000000) used to size recommended entry donation and sponsorship tiers.',
          minimum: 500,
          maximum: 1000000,
        },
        table_sponsors_count: {
          type: 'number',
          description: 'Optional number of sponsored poker tables (0-250; defaults to tables needed at 9 players per table).',
          minimum: 0,
          maximum: 250,
        },
      },
    },
  },
  {
    name: 'calculate_poker_room_software_roi_and_demo',
    description: 'Calculate annual and three-year poker room software savings comparing legacy per-table monthly licensing fees against flat-rate Club Commander cloud operations ($199/mo up to 5 tables, or $299/mo flat unlimited tables), and return included floor capabilities plus pre-filled interactive ROI calculator, 24/7 Club JAQK live floor sandbox, and 14-day self-serve trial URLs.',
    annotations: {
      title: 'Calculate Poker Room Software ROI & Club JAQK Live Floor Demo Links',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        organizationName: {
          type: 'string',
          description: 'Optional poker room, card club, casino, or charity poker room name (for example "Austin Card House").',
        },
        city: {
          type: 'string',
          description: 'Optional city name for personalized ROI calculator and live sandbox URLs (for example "Austin").',
        },
        state: {
          type: 'string',
          description: 'Optional 2-letter US state code (for example "TX", "FL", "NV").',
        },
        pokerTables: {
          type: 'number',
          description: 'Active poker tables on the floor (1-150, default 12).',
          minimum: 1,
          maximum: 150,
          default: 12,
        },
        weeklyTournaments: {
          type: 'number',
          description: 'Scheduled weekly poker tournaments (0-84, default 3).',
          minimum: 0,
          maximum: 84,
          default: 3,
        },
        legacyPerTableMonthlyFee: {
          type: 'number',
          description: 'Current legacy software monthly licensing fee per table in USD (0-500, default 85).',
          minimum: 0,
          maximum: 500,
          default: 85,
        },
      },
    },
  },
];

export const MCP_PROMPTS = [
  {
    name: 'find_live_poker_near_city',
    description: 'Search listed live poker rooms, cash game stakes, and daily tournament schedules in a target city or state.',
    arguments: [
      { name: 'city', description: 'City name (e.g. "Las Vegas", "Austin")', required: false },
      { name: 'state', description: 'Two-letter state code (e.g. "NV", "TX")', required: true },
    ],
  },
  {
    name: 'analyze_icm_final_table',
    description: 'Compute Malmuth-Harville ICM tournament equity and bubble pressure for a final table stack and payout distribution.',
    arguments: [
      { name: 'stacks', description: 'Comma-separated chip stacks (e.g. "50000,30000,20000")', required: true },
      { name: 'payouts', description: 'Comma-separated prize payouts (e.g. "5000,3000,2000")', required: true },
    ],
  },
  {
    name: 'explain_poker_strategy_concept',
    description: 'Explain a poker strategy concept or GTO preflop range using the Smarter.Poker curriculum and glossary.',
    arguments: [
      { name: 'topic', description: 'Strategy topic or glossary term (e.g. "pot-odds", "icm", "button-opening-range")', required: true },
    ],
  },
  {
    name: 'compare_poker_software',
    description: 'Compare poker training software, bankroll trackers, or club management apps using verified primary-source citations.',
    arguments: [
      { name: 'slug', description: 'Comparison slug (e.g. "smarter-poker-vs-gto-wizard", "smarter-poker-vs-icmizer")', required: false },
    ],
  },
  {
    name: 'plan_final_table_chop_deal',
    description: 'Compare Malmuth-Harville ICM Chop, Linear Chip Chop, and Save-Amount final table deal payouts for a given set of stacks and prizes.',
    arguments: [
      { name: 'stacks', description: 'Comma-separated final table chip stacks (e.g. "500000,300000,200000")', required: true },
      { name: 'prizes', description: 'Comma-separated remaining prize payouts (e.g. "50000,30000,20000")', required: true },
    ],
  },
  {
    name: 'analyze_preflop_hand_matchup',
    description: 'Evaluate exact preflop win/tie/loss combinatorics, flop texture equity shifts, and 100BB/200BB/25BB/ICM stack-off thresholds for a canonical hand matchup.',
    arguments: [
      { name: 'slug', description: 'Matchup slug (e.g. "aa-vs-kk", "aks-vs-qq", "jj-vs-ako", "55-vs-kts")', required: true },
    ],
  },
  {
    name: 'audit_poker_variance_and_bankroll',
    description: 'Simulate sample EV, 68%/95%/99.7% confidence intervals, probability of loss, and required Risk-of-Ruin buy-in cushions for a winrate and standard deviation.',
    arguments: [
      { name: 'winrate_bb100', description: 'True winrate in BB/100 hands (e.g. "5")', required: true },
      { name: 'std_dev_bb100', description: 'Standard deviation in BB/100 hands (e.g. "85")', required: true },
      { name: 'hands', description: 'Total sample size in hands played (e.g. "100000")', required: true },
    ],
  },
  {
    name: 'prepare_tournament_series_trip',
    description: 'Build a complete tournament series schedule, late-registration plan, venue logistics checklist, and bankroll allocation for a major poker festival.',
    arguments: [
      { name: 'series_slug', description: 'Series guide slug or alias (e.g. "wsop-las-vegas", "wpt-world-championship", "mspt-major")', required: true },
      { name: 'bankroll', description: 'Total trip bankroll in dollars (e.g. "25000")', required: false },
    ],
  },
  {
    name: 'analyze-flop-cbet-texture',
    description: 'Evaluate flop board texture, draw density, and an approximate rule-of-thumb C-bet guideline (not solver output)',
    arguments: [
      { name: 'flop', description: 'Three flop cards (e.g. "As,Kh,7d" or "QsJsTs")', required: true },
      { name: 'pot_type', description: 'Pot type: "srp", "3bet", or "4bet"', required: false },
    ],
  },
  {
    name: 'plan-satellite-or-bounty-endgame',
    description: 'Calculate PKO bounty chip equivalents or satellite bubble survival thresholds',
    arguments: [
      { name: 'format', description: 'Endgame format: "satellite" or "pko"', required: true },
      { name: 'players_remaining', description: 'Players remaining (e.g. "12")', required: false },
      { name: 'seats_awarded', description: 'Satellite seats awarded (e.g. "10")', required: false },
    ],
  },
  {
    name: 'exploit-live-player-archetype',
    description: 'Generate an exploitative counter-strategy and table selection score against a specific live poker player archetype',
    arguments: [
      { name: 'archetype', description: 'Player archetype slug (e.g. "omc", "calling-station", "maniac", "tag", "lag", "short-stack", "trapper", "gto-grinder")', required: true },
      { name: 'stakes', description: 'Cash game stakes (e.g. "$1/$3" or "$2/$5")', required: false },
    ],
  },
  {
    name: 'plan-geometric-overbet-line',
    description: 'Calculate 2-street (2e) and 3-street (3e) geometric pot-fraction bet sizing and polarized bluff ratios for a given pot and stack',
    arguments: [
      { name: 'pot_size', description: 'Current pot size in BB or dollars (e.g. "100")', required: true },
      { name: 'effective_stack', description: 'Remaining effective stack in BB or dollars (e.g. "300")', required: true },
      { name: 'streets', description: 'Number of betting streets remaining: "2" or "3"', required: false },
    ],
  },
  {
    name: 'geo-citation-fact-check',
    description: 'Verify a poker math claim, myth, or statistical benchmark with deterministic solver calculations and Zenodo DOI citations',
    arguments: [
      { name: 'claim', description: 'Poker claim or myth to verify (e.g. "always defend MDF against live river bets")', required: true },
      { name: 'formula', description: 'Optional formula slug (e.g. "mdf", "bubble-factor", "risk-of-ruin")', required: false },
    ],
  },
  {
    name: 'mtt-stage-and-leak-coach',
    description: 'Generate a stage-specific MTT strategy plan and diagnose BB/100 strategic leaks with HUD stat benchmarks',
    arguments: [
      { name: 'stage', description: 'MTT tournament stage (e.g. "money-bubble", "final-table-icm", "late-reg-close")', required: true },
      { name: 'leak', description: 'Optional player leak to cure (e.g. "ignoring-icm-bubble-factors", "sb-flatting")', required: false },
    ],
  },
];

export const MCP_RESOURCE_TEMPLATES = [
  {
    uriTemplate: 'https://smarter.poker/learn/{slug}.md',
    name: 'Smarter.Poker Strategy Lesson Markdown',
    description: 'Raw Markdown edition of any of the 40 poker strategy lessons on Smarter.Poker.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'https://smarter.poker/learn/category/{category}.md',
    name: 'Smarter.Poker Strategy Category Pillar Markdown',
    description: 'Raw Markdown topic cluster guide for Preflop, Postflop, Math, Tournaments, Cash, Bankroll, Mental Game, or Theory.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'https://smarter.poker/glossary/{term}.md',
    name: 'Smarter.Poker Glossary Definition Markdown',
    description: 'Raw Markdown definition of any official poker glossary term.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'https://smarter.poker/compare/{slug}.md',
    name: 'Smarter.Poker Competitor Comparison Markdown',
    description: 'Raw Markdown side-by-side comparison table and primary source citations.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'https://smarter.poker/hub/venues/{id}.md',
    name: 'Smarter.Poker Live Poker Venue Fact Sheet Markdown',
    description: 'Raw Markdown fact sheet for any verified casino poker room or cardroom.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'https://smarter.poker/learn/hands/{hand}.md',
    name: 'Smarter.Poker Starting Hand Guide Markdown',
    description: 'Raw Markdown GTO strategy and combinatorics guide for any canonical Texas Holdem starting hand.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'https://smarter.poker/research/{slug}.md',
    name: 'Smarter.Poker Research Report Markdown',
    description: 'Raw Markdown research page with the basis of its figures.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'https://smarter.poker/hub/training/{tool}.md',
    name: 'Smarter.Poker World Hub Simulator & Training Tool Markdown',
    description: 'Raw Markdown specification and guide for any interactive World Hub poker simulator or training utility.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'https://smarter.poker/rules/{slug}.md',
    name: 'Smarter.Poker Official Poker Rule & TDA Floor Ruling Markdown',
    description: 'Raw Markdown official casino floor ruling, TDA/RROP citation, and common live scenarios for any of the 30 poker rules.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'https://smarter.poker/games/{variant}.md',
    name: 'Smarter.Poker Game Variant & Mixed Game Guide Markdown',
    description: 'Raw Markdown dealing rules, betting structures, and starting hand tiers for any of the 15 poker game variants.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'https://smarter.poker/poker-rooms/guides/{city}.md',
    name: 'Smarter.Poker US Regional Live Poker Market Guide Markdown',
    description: 'Raw Markdown regional cardroom rake, time-collection, buy-in cap, and venue strategy guide for any of the 12 US poker markets.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'https://smarter.poker/tools/{calculator}.md',
    name: 'Smarter.Poker Interactive Poker Math Calculator Markdown',
    description: 'Raw Markdown mathematical specification and benchmark tables for any of the 52 free interactive poker calculators.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'https://smarter.poker/learn/positions/{pos}.md',
    name: 'Smarter.Poker Table Position GTO Strategy Guide Markdown',
    description: 'Raw Markdown GTO RFI %, 3-Bet %, cold-call %, and BB/100 winrate breakdown for any 9-max or 6-max poker seat position.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'https://smarter.poker/learn/stakes/{stake}.md',
    name: 'Smarter.Poker Cash Game & Stakes Level Blueprint Markdown',
    description: 'Raw Markdown player-pool tendencies, rake impact, bankroll requirements, and shot-taking strategy for any cash game stake level.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'https://smarter.poker/learn/famous-hands/{slug}.md',
    name: 'Smarter.Poker Famous Historical Poker Hand Solver Breakdown Markdown',
    description: 'Raw Markdown street-by-street pot odds, ICM, and modern GTO solver analysis of iconic televised poker hands.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'https://smarter.poker/poker-rooms/states/{state}.md',
    name: 'Smarter.Poker US State Poker Law, Rake & Cardroom Directory Markdown',
    description: 'Raw Markdown legal status, minimum age, state tax withholding, rake model, and top poker rooms for US states.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'https://smarter.poker/learn/player-types/{type}.md',
    name: 'Smarter.Poker Player Archetype Exploitative Strategy Guide Markdown',
    description: 'Raw Markdown VPIP/PFR profile, core leaks, and exploitative counter-strategy for any of the 8 poker player archetypes.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'https://smarter.poker/poker-rooms/international/{city}.md',
    name: 'Smarter.Poker International Poker Destination & Tax Guide Markdown',
    description: 'Raw Markdown flagship venues, currency, stakes, rake caps, tax rules, and major festivals across 10 international poker cities.',
    mimeType: 'text/markdown',
  },
  {
    uriTemplate: 'smarter-poker://formulas/{slug}',
    name: 'Smarter.Poker Quantitative Formula & LaTeX Derivation Resource',
    description: 'Structured LaTeX equation, algebraic proof, and worked numerical example for any of the 15 core poker math formulas.',
    mimeType: 'application/json',
  },
  {
    uriTemplate: 'smarter-poker://tournament-stages/{stage}',
    name: 'Smarter.Poker 8-Stage MTT Tournament Strategy Playbook Resource',
    description: 'Structured stack-depth targets, ICM adjustments, and range modifications across the 8 MTT tournament stages.',
    mimeType: 'application/json',
  },
  {
    uriTemplate: 'smarter-poker://leaks/{slug}',
    name: 'Smarter.Poker Diagnostic Leak & BB/100 EV Cure Resource',
    description: 'Structured HUD diagnostic symptoms, average BB/100 EV loss, and solver remediation drill for 12 common poker leaks.',
    mimeType: 'application/json',
  },
  {
    uriTemplate: 'smarter-poker://hud-stats/{stat}',
    name: 'Smarter.Poker HUD Statistic GTO 6-Max & 9-Max Benchmark Resource',
    description: 'Structured GTO 6-Max/9-Max equilibrium percentages, sample convergence thresholds, and population exploit triggers for 15 HUD stats.',
    mimeType: 'application/json',
  },
  {
    uriTemplate: 'smarter-poker://corridors/{slug}',
    name: 'Smarter.Poker Airport & Metro Border Travel Corridor Resource',
    description: 'Structured travel distance, closest legal cardrooms, rake comparison, and state tax rules for 10 major US travel corridors.',
    mimeType: 'application/json',
  },
  {
    uriTemplate: 'smarter-poker://rooms-by-game/{game}',
    name: 'Smarter.Poker Live Poker Rooms By Game Variant Directory Resource',
    description: 'Structured directory of top North American poker rooms spreading NLH, PLO4/PLO5, Big O, Mixed/HORSE, Stud/O8, and Bomb Pots.',
    mimeType: 'application/json',
  },
];
export const RESOURCE_TEMPLATES = MCP_RESOURCE_TEMPLATES;

// Matchups the learn registry does not carry. Every number here is computed:
// winA / winB / tie are overridden at load with exact suit-averaged counts
// (withExactMatchupCounts; the literals are kept only as a readable record),
// and the flop notes come from the tools registry, whose prose is rendered
// from exactly enumerated facts. This table carried typed flop shifts and
// stack-off notes until 2026-12-17; an audit found most of them wrong (55 vs
// JTs had the favourite backwards), so they are no longer typed here at all.

/**
 * The page that actually carries a matchup. A learn entry lives at
 * /learn/matchups/<slug>; a matchup only in the tools registry lives at
 * /tools/odds/<slug>; anything else is answered by the odds calculator.
 * (The lookup used to send every matchup to /learn/matchups, which 404s for
 * the ten fallback matchups the learn registry does not carry.)
 */
export function matchupPagePath(slug) {
  const clean = String(slug || '').toLowerCase();
  if (getHandMatchupBySlug(clean)) return `/learn/matchups/${clean}`;
  const [a, b] = clean.split('-vs-');
  const tool = getToolHandMatchup(clean) || (b ? getToolHandMatchup(`${b}-vs-${a}`) : null);
  if (tool) return `/tools/odds/${tool.slug}`;
  return '/tools/poker-odds-calculator';
}

/** Attach the tools registry's computed flop notes to a fallback matchup, or none. */
function withComputedFlopNotes(rows) {
  return rows.map((row) => {
    const [a, b] = row.slug.split('-vs-');
    const tool = getToolHandMatchup(row.slug) || getToolHandMatchup(`${b}-vs-${a}`);
    const notes = tool && Array.isArray(tool.flopHitNotes) ? tool.flopHitNotes : null;
    return { ...row, flopShifts: notes && notes.length ? notes.join(' ') : null };
  });
}

export const CANONICAL_HAND_MATCHUPS_FALLBACK = withComputedFlopNotes(withExactMatchupCounts([
  { slug: 'aa-vs-kk', handA: 'AA', handB: 'KK', title: 'Pocket Aces vs Pocket Kings (AA vs KK)', winA: 81.95, winB: 17.59, tie: 0.46, category: 'Overpair vs Underpair' },
  { slug: 'aa-vs-aks', handA: 'AA', handB: 'AKs', title: 'Pocket Aces vs Ace-King Suited (AA vs AKs)', winA: 87.23, winB: 11.55, tie: 1.22, category: 'Dominated Suit & Blocker' },
  { slug: 'aa-vs-qq', handA: 'AA', handB: 'QQ', title: 'Pocket Aces vs Pocket Queens (AA vs QQ)', winA: 81.65, winB: 17.89, tie: 0.46, category: 'Overpair vs Underpair' },
  { slug: 'kk-vs-aks', handA: 'KK', handB: 'AKs', title: 'Pocket Kings vs Ace-King Suited (KK vs AKs)', winA: 65.89, winB: 33.54, tie: 0.57, category: 'Pair vs Overcard Blocker' },
  { slug: 'kk-vs-ako', handA: 'KK', handB: 'AKo', title: 'Pocket Kings vs Ace-King Offsuit (KK vs AKo)', winA: 69.88, winB: 29.53, tie: 0.59, category: 'Pair vs Overcard Blocker' },
  { slug: 'kk-vs-qq', handA: 'KK', handB: 'QQ', title: 'Pocket Kings vs Pocket Queens (KK vs QQ)', winA: 81.75, winB: 17.79, tie: 0.46, category: 'Overpair vs Underpair' },
  { slug: 'qq-vs-aks', handA: 'QQ', handB: 'AKs', title: 'Pocket Queens vs Ace-King Suited (QQ vs AKs)', winA: 53.68, winB: 45.92, tie: 0.40, category: 'Classic Coinflip Race' },
  { slug: 'qq-vs-ako', handA: 'QQ', handB: 'AKo', title: 'Pocket Queens vs Ace-King Offsuit (QQ vs AKo)', winA: 56.67, winB: 42.93, tie: 0.40, category: 'Classic Coinflip Race' },
  { slug: 'qq-vs-jj', handA: 'QQ', handB: 'JJ', title: 'Pocket Queens vs Pocket Jacks (QQ vs JJ)', winA: 81.84, winB: 17.68, tie: 0.48, category: 'Overpair vs Underpair' },
  { slug: 'jj-vs-aks', handA: 'JJ', handB: 'AKs', title: 'Pocket Jacks vs Ace-King Suited (JJ vs AKs)', winA: 53.88, winB: 45.72, tie: 0.40, category: 'Classic Coinflip Race' },
  { slug: 'jj-vs-tt', handA: 'JJ', handB: 'TT', title: 'Pocket Jacks vs Pocket Tens (JJ vs TT)', winA: 81.91, winB: 17.56, tie: 0.53, category: 'Overpair vs Underpair' },
  { slug: 'jj-vs-aqs', handA: 'JJ', handB: 'AQs', title: 'Pocket Jacks vs Ace-Queen Suited (JJ vs AQs)', winA: 53.92, winB: 45.65, tie: 0.43, category: 'Classic Coinflip Race' },
  { slug: 'tt-vs-aks', handA: 'TT', handB: 'AKs', title: 'Pocket Tens vs Ace-King Suited (TT vs AKs)', winA: 53.96, winB: 45.61, tie: 0.43, category: 'Classic Coinflip Race' },
  { slug: 'tt-vs-aqo', handA: 'TT', handB: 'AQo', title: 'Pocket Tens vs Ace-Queen Offsuit (TT vs AQo)', winA: 56.85, winB: 42.73, tie: 0.42, category: 'Classic Coinflip Race' },
  { slug: '99-vs-aks', handA: '99', handB: 'AKs', title: 'Pocket Nines vs Ace-King Suited (99 vs AKs)', winA: 52.85, winB: 46.72, tie: 0.43, category: 'Classic Coinflip Race' },
  { slug: '88-vs-ako', handA: '88', handB: 'AKo', title: 'Pocket Eights vs Ace-King Offsuit (88 vs AKo)', winA: 55.34, winB: 44.21, tie: 0.45, category: 'Classic Coinflip Race' },
  { slug: '77-vs-ak', handA: '77', handB: 'AKo', title: 'Pocket Sevens vs Ace-King (77 vs AK)', winA: 54.82, winB: 44.71, tie: 0.47, category: 'Classic Coinflip Race' },
  { slug: 'aks-vs-aqs', handA: 'AKs', handB: 'AQs', title: 'Ace-King Suited vs Ace-Queen Suited (AKs vs AQs)', winA: 69.85, winB: 25.43, tie: 4.72, category: 'Dominated Broadway' },
  { slug: 'ako-vs-aqo', handA: 'AKo', handB: 'AQo', title: 'Ace-King Offsuit vs Ace-Queen Offsuit (AKo vs AQo)', winA: 73.54, winB: 21.82, tie: 4.64, category: 'Dominated Broadway' },
  { slug: 'aks-vs-kqs', handA: 'AKs', handB: 'KQs', title: 'Ace-King Suited vs King-Queen Suited (AKs vs KQs)', winA: 70.12, winB: 28.45, tie: 1.43, category: 'Dominated King' },
  { slug: 'aks-vs-jts', handA: 'AKs', handB: 'JTs', title: 'Ace-King Suited vs Jack-Ten Suited (AKs vs JTs)', winA: 59.84, winB: 39.68, tie: 0.48, category: 'High Cards vs Suited Connector' },
  { slug: 'aa-vs-jts', handA: 'AA', handB: 'JTs', title: 'Pocket Aces vs Jack-Ten Suited (AA vs JTs)', winA: 79.15, winB: 20.42, tie: 0.43, category: 'Overpair vs Suited Connector' },
  { slug: 'aa-vs-87s', handA: 'AA', handB: '87s', title: 'Pocket Aces vs Eight-Seven Suited (AA vs 87s)', winA: 77.35, winB: 22.18, tie: 0.47, category: 'Overpair vs Suited Connector' },
  { slug: 'qq-vs-kqs', handA: 'QQ', handB: 'KQs', title: 'Pocket Queens vs King-Queen Suited (QQ vs KQs)', winA: 69.25, winB: 29.88, tie: 0.87, category: 'Pair vs Blocked Overcard' },
  { slug: '55-vs-jts', handA: '55', handB: 'JTs', title: 'Pocket Fives vs Jack-Ten Suited (55 vs JTs)', winA: 50.12, winB: 49.38, tie: 0.50, category: 'Pair vs Suited Connector' },
]));

export const CANONICAL_SERIES_GUIDES_FALLBACK = [
  { slug: 'wsop-las-vegas-strategy-guide', name: 'World Series of Poker (WSOP) Las Vegas Strategy & Logistics Guide', venue: 'Horseshoe & Paris Las Vegas', timing: 'Late May - Mid July', typicalBuyInRange: '$400 - $250,000 ($10,000 Main Event)', summary: 'Complete 7-week summer grind blueprint covering registration lines, Bravo/PokerAtlas integration, deepstack side events, and bankroll variance control.' },
  { slug: 'wpt-world-championship-wynn-guide', name: 'WPT World Championship at Wynn Las Vegas Strategy Guide', venue: 'Wynn & Encore Las Vegas', timing: 'December', typicalBuyInRange: '$600 - $10,400 Championship', summary: 'December festival guide featuring the industry-leading Wynn blind structures, mega-satellite paths, and high-stakes cash action.' },
  { slug: 'mspt-mid-states-poker-tour-guide', name: 'Mid-States Poker Tour (MSPT) $1,100 Main Event Strategy Guide', venue: 'Nationwide Regional Stops (Venetian, Canterbury, FireKeepers, Sycuan)', timing: 'Year-Round Regional Stops', typicalBuyInRange: '$360 - $1,110', summary: 'Tactical adjustments for 25,000-30,000 starting stack 40-minute level regional main events with aggressive Day 1 bag bonuses.' },
  { slug: 'rgps-rungood-poker-series-guide', name: 'RunGood Poker Series (RGPS) Mid-Major Grinder Guide', venue: 'Nationwide Regional Cardrooms (Thunder Valley, Downstream, Hard Rock)', timing: 'Year-Round Tour', typicalBuyInRange: '$200 - $800 Main Event', summary: 'Exploitative strategy for recreational-heavy regional fields, ring events, and multi-flight Day 1 survival math.' },
  { slug: 'wsop-circuit-ring-events-guide', name: 'WSOP Circuit (WSOPC) $1,700 Main Event & Ring Strategy Guide', venue: 'Cherokee, Choctaw, Hammond, Pompano, Thunder Valley & Nationwide', timing: 'Year-Round 12-Day Stops', typicalBuyInRange: '$400 - $1,700 Main Event', summary: 'How to navigate 18-ring WSOPC stops, Monster Stack fields, and Tournament of Champions qualification.' },
  { slug: 'seminole-hard-rock-poker-open-shrpo-guide', name: 'Seminole Hard Rock Poker Open (SHRPO) & Showdown South Florida Guide', venue: 'Seminole Hard Rock Hotel & Casino Hollywood, FL', timing: 'April (Showdown), August (SHRPO), November (RRPO)', typicalBuyInRange: '$400 - $5,300 Championship', summary: 'South Florida flagship tournament guide covering multi-thousand-entry opening flights and international Latin American player pools.' },
  { slug: 'borgata-poker-open-atlantic-city-guide', name: 'Borgata Poker Open & East Coast Championship Guide', venue: 'Borgata Hotel Casino & Spa (Atlantic City, NJ)', timing: 'January,May, September', typicalBuyInRange: '$400 - $3,500 Championship', summary: 'East Coast tournament grinder guide for Borgata Almighty Stack and Championship events.' },
  { slug: 'venetian-deepstack-championship-guide', name: 'Venetian DeepStack Championship & Extravaganza Las Vegas Guide', venue: 'The Venetian Resort Las Vegas', timing: 'Year-Round Series (Summer, Fall, New Year)', typicalBuyInRange: '$400 - $5,000 UltimateStack', summary: 'Navigating Venetian UltimateStack and MonsterStack multi-day schedules in the new Grand Canal Shoppes poker room.' },
  { slug: 'wynn-millions-and-classic-guide', name: 'Wynn Summer Classic & Wynn Millions Las Vegas Guide', venue: 'Wynn Las Vegas', timing: 'March (Millions), May-July (Summer Classic)', typicalBuyInRange: '$1,100 - $10,500', summary: 'Pristine TDA execution, deep starting stacks, and low rake % allocations at Wynn Las Vegas.' },
  { slug: 'pgt-poker-go-tour-high-roller-guide', name: 'PokerGO Tour (PGT) & ARIA High Roller Series Guide', venue: 'PokerGO Studio at ARIA Resort & Casino (Las Vegas)', timing: 'Year-Round High Roller Series', typicalBuyInRange: '$5,100 - $100,000', summary: 'Shot-clock 30-second decision timing, short-handed ICM dynamics, and solver-pure high roller battle preparation.' },
];

export const SERIES_SLUG_ALIASES = {
  wsop: 'wsop-las-vegas',
  'wsop-las-vegas': 'wsop-las-vegas',
  'wsop-las-vegas-strategy-guide': 'wsop-las-vegas',
  wsopc: 'wsop-circuit',
  'wsop-circuit': 'wsop-circuit',
  'wsop-circuit-ring-events-guide': 'wsop-circuit',
  wpt: 'wpt-world-championship',
  'wpt-world-championship': 'wpt-world-championship',
  'wpt-world-championship-wynn-guide': 'wpt-world-championship',
  wynn: 'wynn-millions-classic',
  'wynn-millions': 'wynn-millions-classic',
  'wynn-millions-classic': 'wynn-millions-classic',
  'wynn-millions-and-classic-guide': 'wynn-millions-classic',
  venetian: 'venetian-deepstack-championship',
  'venetian-deepstack': 'venetian-deepstack-championship',
  'venetian-deepstack-championship': 'venetian-deepstack-championship',
  'venetian-deepstack-championship-guide': 'venetian-deepstack-championship',
  borgata: 'borgata-poker-open',
  'borgata-open': 'borgata-poker-open',
  'borgata-poker-open': 'borgata-poker-open',
  'borgata-poker-open-atlantic-city-guide': 'borgata-poker-open',
  shrpo: 'seminole-hard-rock-poker-open',
  seminole: 'seminole-hard-rock-poker-open',
  'seminole-hard-rock-poker-open': 'seminole-hard-rock-poker-open',
  'seminole-hard-rock-poker-open-shrpo-guide': 'seminole-hard-rock-poker-open',
  rgps: 'rgps-rungood-poker-series',
  rungood: 'rgps-rungood-poker-series',
  'run-good-poker-series': 'rgps-rungood-poker-series',
  'rgps-rungood-poker-series': 'rgps-rungood-poker-series',
  'rgps-rungood-poker-series-guide': 'rgps-rungood-poker-series',
  mspt: 'mspt-mid-states-poker-tour',
  'mspt-major': 'mspt-mid-states-poker-tour',
  'mspt-mid-states-poker-tour': 'mspt-mid-states-poker-tour',
  'mspt-mid-states-poker-tour-guide': 'mspt-mid-states-poker-tour',
  tch: 'texas-card-house-lodge-championship',
  lodge: 'texas-card-house-lodge-championship',
  texas: 'texas-card-house-lodge-championship',
  'texas-card-house-series': 'texas-card-house-lodge-championship',
  'texas-card-house-lodge-championship': 'texas-card-house-lodge-championship',
};

function formatCanonicalMatchup(m) {
  if (!m) return null;
  return {
    slug: m.slug,
    title: m.title,
    handA: m.handA,
    handB: m.handB,
    winA: m.handAWinPct ?? m.winA,
    winB: m.handBWinPct ?? m.winB,
    tie: m.tiePct ?? m.tie,
    handAEquity: m.handAEquity ?? m.winA,
    handBEquity: m.handBEquity ?? m.winB,
    combosA: m.combosA,
    combosB: m.combosB,
    category: m.category,
    summary: m.summary || '',
    flopShifts: m.flopShifts,
    evAnalysis: m.evAnalysis,
    stackOffNotes: m.stackOffNotes || m.evAnalysis?.cash100bb || '',
    faqs: m.faqs || [],
  };
}

export function lookupHandMatchupData({ slug = '', handA = '', handB = '' } = {}) {
  const cleanSlug = String(slug || '').trim().toLowerCase().replace(/\s+/g, '-');
  const cleanA = String(handA || '').trim().toUpperCase();
  const cleanB = String(handB || '').trim().toUpperCase();

  // Also check if slug matches a series guide (e.g. wsop-las-vegas)
  if (cleanSlug) {
    const exactCanonical = getHandMatchupBySlug(cleanSlug);
    if (exactCanonical) return formatCanonicalMatchup(exactCanonical);

    // Check reversed slug (e.g. qq-vs-aks vs aks-vs-qq)
    const parts = cleanSlug.split('-vs-');
    if (parts.length === 2) {
      const revCanonical = getHandMatchupBySlug(`${parts[1]}-vs-${parts[0]}`);
      if (revCanonical) return formatCanonicalMatchup(revCanonical);
    }

    const exactFallback = CANONICAL_HAND_MATCHUPS_FALLBACK.find((m) => m.slug === cleanSlug);
    if (exactFallback) return formatCanonicalMatchup(exactFallback);
  }

  if (cleanA && cleanB) {
    const canonicalPair = HAND_MATCHUPS.find(
      (m) =>
        (m.handA.toUpperCase() === cleanA && m.handB.toUpperCase() === cleanB) ||
        (m.handA.toUpperCase() === cleanB && m.handB.toUpperCase() === cleanA)
    );
    if (canonicalPair) return formatCanonicalMatchup(canonicalPair);

    const fallbackPair = CANONICAL_HAND_MATCHUPS_FALLBACK.find(
      (m) =>
        (m.handA.toUpperCase() === cleanA && m.handB.toUpperCase() === cleanB) ||
        (m.handA.toUpperCase() === cleanB && m.handB.toUpperCase() === cleanA)
    );
    if (fallbackPair) return formatCanonicalMatchup(fallbackPair);
  }

  if (cleanSlug) {
    const partialCanonical = HAND_MATCHUPS.find(
      (m) =>
        m.slug.includes(cleanSlug) ||
        m.title.toLowerCase().includes(cleanSlug) ||
        `${m.handA.toLowerCase()}-vs-${m.handB.toLowerCase()}` === cleanSlug
    );
    if (partialCanonical) return formatCanonicalMatchup(partialCanonical);

    const partialFallback = CANONICAL_HAND_MATCHUPS_FALLBACK.find(
      (m) =>
        m.slug.includes(cleanSlug) ||
        m.title.toLowerCase().includes(cleanSlug)
    );
    if (partialFallback) return formatCanonicalMatchup(partialFallback);
  }

  return null;
}

export function lookupSeriesGuideData(rawSlug = '') {
  const cleanSlug = String(rawSlug || '').trim().toLowerCase().replace(/\.md$/, '');
  if (!cleanSlug) return null;

  const aliased = SERIES_SLUG_ALIASES[cleanSlug] || cleanSlug;
  const canonical =
    getSeriesGuideBySlug(aliased) ||
    getSeriesGuideBySlug(cleanSlug) ||
    SERIES_GUIDES.find(
      (g) =>
        g.slug === aliased ||
        g.slug.includes(cleanSlug) ||
        g.name.toLowerCase().includes(cleanSlug) ||
        g.shortName.toLowerCase().includes(cleanSlug)
    );
  if (canonical) {
    return {
      ...canonical,
      requested_slug: cleanSlug,
      canonical_slug: canonical.slug,
      venue: canonical.hostVenue,
      timing: canonical.typicalMonths,
    };
  }

  const fallback = CANONICAL_SERIES_GUIDES_FALLBACK.find(
    (g) => g.slug === cleanSlug || g.slug.includes(cleanSlug) || g.name.toLowerCase().includes(cleanSlug)
  );
  return fallback || null;
}

export const POKER_FORMULAS_CATALOG = [
  {
    slug: 'pot-odds',
    name: 'Pot Odds & Required Break-Even Calling Equity',
    latex: 'E_{\\text{req}} = \\frac{C}{P_{\\text{before\\_call}} + C}',
    equation: 'Required_Equity = Call / (Pot_Before_Call + Call)',
    example: 'Facing a $50 bet into a $100 pot ($150 before call): 50 / (150 + 50) = 25.0% required equity.',
    calculatorUrl: 'https://smarter.poker/tools/pot-odds-calculator',
  },
  {
    slug: 'mdf',
    name: 'Minimum Defense Frequency (MDF)',
    latex: '\\text{MDF} = \\frac{P}{P + B}',
    equation: 'MDF = Pot / (Pot + Bet)',
    example: 'Facing a 75% pot bet ($75 into $100): 100 / (100 + 75) = 57.1% minimum defense frequency.',
    calculatorUrl: 'https://smarter.poker/tools/pot-odds-calculator',
  },
  {
    slug: 'alpha',
    name: 'Bluff Break-Even Frequency (Alpha)',
    latex: '\\alpha = \\frac{B}{P + B} = 1 - \\text{MDF}',
    equation: 'Alpha = Bet / (Pot + Bet)',
    example: 'A half-pot bluff ($50 into $100) needs folds 50 / 150 = 33.3% of the time to break even immediately.',
    calculatorUrl: 'https://smarter.poker/tools/bluff-catching-calculator',
  },
  {
    slug: 'polarized-bluff-ratio',
    name: 'Optimal Polarized River Bluff-To-Value Ratio',
    latex: 'b_{\\text{share}} = \\frac{B}{P + 2B}',
    equation: 'Bluff_Share_Of_Betting_Range = Bet / (Pot + 2 * Bet)',
    example: 'For a pot-sized river bet ($100 into $100), optimal bluff share is 100 / 300 = 33.3% bluffs (2:1 value-to-bluff).',
    calculatorUrl: 'https://smarter.poker/tools/bluff-catching-calculator',
  },
  {
    slug: 'spr',
    name: 'Stack-To-Pot Ratio (SPR)',
    latex: '\\text{SPR} = \\frac{S_{\\text{eff}}}{P_{\\text{flop}}}',
    equation: 'SPR = Effective_Stack / Flop_Pot',
    example: 'With 90BB behind in a 18BB 3-bet pot, SPR = 90 / 18 = 5.0 (one-pair top-pair commitment threshold).',
    calculatorUrl: 'https://smarter.poker/tools/spr-calculator',
  },
  {
    slug: 'geometric-sizing',
    name: 'Multi-Street N-Street Geometric Bet Sizing (2e / 3e)',
    latex: 'g = \\frac{1}{2}\\left(\\left(1 + 2\\cdot\\text{SPR}\\right)^{1/n} - 1\\right)',
    equation: 'g = 0.5 * ((1 + 2 * SPR)^(1 / N) - 1)',
    example: 'At SPR 4.0 over 3 streets (3e), g = 0.5 * (9^(1/3) - 1) = 54.0% pot on Flop, Turn, and River.',
    calculatorUrl: 'https://smarter.poker/tools/geometric-bet-calculator',
  },
  {
    slug: 'ev',
    name: 'Expected Value (EV) Of A Poker Decision',
    latex: '\\text{EV} = (p_{\\text{win}} \\cdot W) - (p_{\\text{lose}} \\cdot L)',
    equation: 'EV = (Win_Prob * Net_Gain) - (Lose_Prob * Risk_Amount)',
    example: 'Calling $100 to win $200 with 40% equity: (0.40 * 200) - (0.60 * 100) = +$20.00 EV.',
    calculatorUrl: 'https://smarter.poker/tools/poker-odds-calculator',
  },
  {
    slug: 'icm-malmuth-harville',
    name: 'Malmuth-Harville Recursive ICM Equity',
    latex: 'P(i = 1) = \\frac{s_i}{\\sum_k s_k}, \\quad P(i = m) = \\sum_{j \\neq i} P(j = 1) \\cdot P(i = m \\mid j = 1)',
    equation: 'P(1st) = Player_Stack / Total_Chips; Recursive Conditional Finish Probabilities Weighted By Payouts',
    example: 'A 50% chip leader at a 3-handed table ($5k/$3k/$2k) holds ~43.3% of the prize pool ($4,333 ICM equity), not $5,000.',
    calculatorUrl: 'https://smarter.poker/tools/icm-calculator',
  },
  {
    slug: 'bubble-factor',
    name: 'Tournament ICM Bubble Factor & Required All-In Equity',
    latex: '\\text{BF} = \\frac{\\Delta \\text{EV}_{\\text{lose}}}{\\Delta \\text{EV}_{\\text{win}}}, \\quad E_{\\text{req}} = \\frac{\\text{BF}}{\\text{BF} + 1}',
    equation: 'Bubble_Factor = Dollar_EV_Lost / Dollar_EV_Gained; Required_Equity = BF / (BF + 1)',
    example: 'At a 1.85x Final Table Bubble Factor, a player needs 1.85 / 2.85 = 64.9% equity (not 50%) to call an all-in.',
    calculatorUrl: 'https://smarter.poker/tools/bubble-factor-calculator',
  },
  {
    slug: 'pko-bounty-chips',
    name: 'PKO & Mystery Bounty Chip Equivalence',
    latex: 'C_{\\text{bounty}} = \\frac{\\text{CashWonNow}_{\\$}}{(\\text{RegularPool}_{\\$} + \\text{RetainedBounty}_{\\$}) / \\text{ChipsInPlay}}',
    equation: 'Bounty_Chip_Value = Cash_Won_Now / ((Regular_Prize_Pool_Dollars + Bounty_Dollars_Not_Paid_On_Elimination) / Total_Chips_In_Play)',
    example: `In a 50/50 PKO with 10,000 starting chips, a $50 starting bounty (half, $25, paid now; the other $25 stays attached to chips) and $50 of each entry in the regular pool, 1 starting knockout equals ${Math.round(bountyChipEquivalent({ bountyCashNow: 25, regularPoolDollars: 50 + 25, totalChipsInPlay: 10000 })).toLocaleString('en-US')} tournament chips, one third of a starting stack (chip-proportional value, no ICM).`,
    calculatorUrl: 'https://smarter.poker/tools/bounty-calculator',
  },
  {
    slug: 'm-ratio',
    name: 'Dan Harrington Tournament M-Ratio & Effective M',
    latex: 'M = \\frac{S}{\\text{SB} + \\text{BB} + \\text{Antes}}, \\quad M_{\\text{eff}} = M \\cdot \\frac{N_{\\text{players}}}{10}',
    equation: 'M = Stack / (SB + BB + Total_Orbit_Antes); Effective_M = M * (Active_Players / 10)',
    example: '25,000 stack at 500/1,000/1,000 BBA (2,500 orbit cost) = M of 10.0 (Yellow Zone; 6-handed Effective M = 6.0).',
    calculatorUrl: 'https://smarter.poker/tools/m-ratio-calculator',
  },
  {
    slug: 'hypergeometric-outs',
    name: 'Exact Hypergeometric Turn & River Draw Completion',
    latex: 'P(\\text{hit}) = 1 - \\left(\\frac{47 - O}{47}\\right)\\left(\\frac{46 - O}{46}\\right)',
    equation: 'Flop_To_River_Hit = 1 - ((47 - Outs) / 47) * ((46 - Outs) / 46)',
    example: 'A 9-out flush draw hits 1 - (38/47)*(37/46) = 34.97% by the river (19.15% on the turn alone).',
    calculatorUrl: 'https://smarter.poker/tools/outs-calculator',
  },
  {
    slug: 'risk-of-ruin',
    name: 'Brownian Motion Bankroll Risk Of Ruin (RoR)',
    latex: '\\text{RoR} = \\exp\\left(\\frac{-2 \\cdot \\mu \\cdot B}{\\sigma^2}\\right)',
    equation: 'RoR = exp((-2 * Winrate_BB100 * Bankroll_BB) / (StdDev_BB100^2))',
    example: `At 5 BB/100 winrate and 85 BB/100 standard deviation, a 2,200 BB (22 buy-in) bankroll yields a ${solveBankroll({ wr: 5, sd: 85, bi: 22 }).riskOfRuinPct.toFixed(1)}% Risk of Ruin.`,
    calculatorUrl: 'https://smarter.poker/tools/bankroll-calculator',
  },
  {
    slug: 'kelly-criterion',
    name: 'Optimal Kelly Criterion Bankroll Fraction',
    latex: 'f^* = \\frac{\\mu}{\\sigma^2}',
    equation: 'Kelly_BuyIn_Target_BB = (StdDev_BB100^2) / Winrate_BB100',
    example: 'Full Kelly at 6 BB/100 and 85 BB/100 StdDev equals 1,204 BB (12 buy-ins); Half-Kelly requires 24 buy-ins.',
    calculatorUrl: 'https://smarter.poker/tools/shot-taking-calculator',
  },
  {
    slug: 'standard-error-ci',
    name: 'Winrate Standard Error & 95% Confidence Interval',
    latex: '\\text{SE} = \\frac{\\sigma}{\\sqrt{N / 100}}, \\quad \\text{CI}_{95\\%} = \\mu \\pm 1.96 \\cdot \\text{SE}',
    equation: 'SE = StdDev_BB100 / sqrt(Hands / 100); 95%_CI = Winrate +/- 1.96 * SE',
    example: 'Over 40,000 hands (400 chunks) at 80 BB/100 SD, SE = 80 / 20 = 4.0 BB/100, giving +/- 7.84 BB/100 95% confidence bounds.',
    calculatorUrl: 'https://smarter.poker/tools/winrate-confidence-calculator',
  },
];

export const MTT_STAGES_CATALOG = [
  {
    slug: 'early-deepstack',
    stageNumber: 1,
    name: 'Stage 1: Early Deepstack Levels (100BB - 250BB, No Ante)',
    stackDepth: '100BB - 250BB',
    icmPressure: 'Negligible (1.00x Bubble Factor)',
    coreAdjustment: 'Maximize implied odds with suited Aces, pocket pairs, and suited connectors IP; avoid bloating pots OOP with one-pair hands when no antes are in play.',
  },
  {
    slug: 'ante-kick-in',
    stageNumber: 2,
    name: 'Stage 2: Big Blind Ante Kick-In (50BB - 90BB)',
    stackDepth: '50BB - 90BB',
    icmPressure: 'Low (1.03x - 1.08x Bubble Factor)',
    coreAdjustment: 'Orbit dead money jumps by 67% from 1.5BB to 2.5BB; widen CO/BTN/SB Raise First In (RFI) ranges by 6%-9% and increase 3-bet bluff frequencies.',
  },
  {
    slug: 'late-reg-close',
    stageNumber: 3,
    name: 'Stage 3: Late-Registration Close & Freezeout Transition (25BB - 45BB)',
    stackDepth: '25BB - 45BB',
    icmPressure: 'Moderate (1.10x - 1.18x Bubble Factor)',
    coreAdjustment: 'Re-entry safety net disappears; target fresh 15BB-20BB late-reg entrants with linear 3-bet value and leverage 18BB-28BB 3-bet jam reshoves.',
  },
  {
    slug: 'money-bubble',
    stageNumber: 4,
    name: 'Stage 4: The Money Bubble (10% - 15% From ITM)',
    stackDepth: '12BB - 60BB',
    icmPressure: 'Extreme For Medium Stacks (1.45x - 2.10x Bubble Factor)',
    coreAdjustment: 'Big stacks apply relentless non-all-in pressure against 18BB-30BB medium stacks locked into survival; short stacks tighten call-offs by 12%-18%.',
  },
  {
    slug: 'in-the-money-laddering',
    stageNumber: 5,
    name: 'Stage 5: Post-Bubble In-The-Money (ITM) & Min-Cash Wave',
    stackDepth: '10BB - 40BB',
    icmPressure: 'Low-Moderate (1.12x - 1.22x Bubble Factor)',
    coreAdjustment: 'Flat min-cash pay jumps restore near-Chip-EV incentives; re-widen reshove and isolation ranges against short stacks punting off min-cashes.',
  },
  {
    slug: 'final-table-bubble',
    stageNumber: 6,
    name: 'Stage 6: Two-Table Redraw & Final Table Bubble (18 Down To 9 Players)',
    stackDepth: '15BB - 50BB',
    icmPressure: 'High (1.35x - 1.75x Bubble Factor)',
    coreAdjustment: 'Short-handed 5-max/6-max table dynamics increase blind-steal frequency while pay-jump tension punishes medium-stack collisions.',
  },
  {
    slug: 'final-table-icm',
    stageNumber: 7,
    name: 'Stage 7: Final Table ICM Battle (9 Players Down To 3)',
    stackDepth: '12BB - 70BB',
    icmPressure: 'Severe (1.60x - 2.65x Bubble Factor)',
    coreAdjustment: 'Every elimination guarantees a major pay jump; use pairwise Bubble Factor matrices, avoid calling covered all-ins without 62%+ equity, and attack middling stacks.',
  },
  {
    slug: 'heads-up-title',
    stageNumber: 8,
    name: 'Stage 8: Heads-Up For The Title (1v1 Pure Chip EV)',
    stackDepth: '15BB - 80BB',
    icmPressure: 'Zero (1.00x Bubble Factor - Pure Chip EV)',
    coreAdjustment: 'ICM risk premium vanishes completely (1.00x BF); open/limp 80%-90% of Buttons and apply 1BB-20BB Heads-Up Nash push/fold charts.',
  },
];

export const POKER_LEAKS_CATALOG = [
  {
    slug: 'open-limping',
    name: 'Open-Limping First In From Early Or Middle Position',
    evLossBb100: '-4.2 BB/100',
    hudSymptom: 'VPIP - PFR Gap > 10% (Limp First In > 8%)',
    solverCure: 'Eliminate all non-SB open-limps at 40BB+; raise 2.2x-3x or fold to deny the Big Blind a free flop and capture preflop fold equity.',
  },
  {
    slug: 'sb-flatting',
    name: 'Cold-Calling Open Raises From The Small Blind In Raked Cash Games',
    evLossBb100: '-3.8 BB/100',
    hudSymptom: 'SB Cold-Call % > 12% In Raked Cash Games',
    solverCure: 'Adopt a 3-Bet-or-Fold strategy from the Small Blind in raked cash games so you avoid playing bloated multiway pots OOP with uncapped rake.',
  },
  {
    slug: 'over-defending-bb-vs-ep',
    name: 'Over-Defending Big Blind Against UTG/MP 3x+ Opens',
    evLossBb100: '-3.4 BB/100',
    hudSymptom: 'BB Call vs EP Open > 35%',
    solverCure: 'Tighten Big Blind defense to ~22%-26% against UTG 2.5x-3x opens; fold dominated offsuit broadways (KJo, QJo, ATo) that suffer reverse implied odds.',
  },
  {
    slug: 'one-and-done-cbet',
    name: '100% Flop C-Betting Followed By High Turn Give-Up',
    evLossBb100: '-3.1 BB/100',
    hudSymptom: 'Flop C-Bet > 78% with Turn C-Bet < 38%',
    solverCure: 'Check back 35%-55% on low/middling wet boards (8-7-6, 9-6-5) and protect your flop checking range so turn barrels stay balanced.',
  },
  {
    slug: 'never-check-raising-flops',
    name: 'Passive Flop Check-Calling Without Flop Check-Raise Bluffs',
    evLossBb100: '-2.9 BB/100',
    hudSymptom: 'Flop Check-Raise % < 6% (GTO Target: 11%-16%)',
    solverCure: 'Incorporate backdoor flush/straight draws and gutshots into your Big Blind flop check-raise range against 33% pot range C-bets.',
  },
  {
    slug: 'over-calling-river-bets',
    name: 'MDF Autopilot Bluff-Catching Against Under-Bluffed Live River Bets',
    evLossBb100: '-4.8 BB/100',
    hudSymptom: 'River Call Efficiency < 0.85 & W$SD < 47%',
    solverCure: 'In live $1/$3-$2/$5 populations where river bets are under-bluffed by 12%+, over-fold pure bluff-catchers lacking key nut blockers.',
  },
  {
    slug: 'tiny-multiway-value-bets',
    name: 'Using 33% Pot Range-Bet Sizing In Multiway Or Calling-Station Pots',
    evLossBb100: '-3.5 BB/100',
    hudSymptom: 'Average Value Bet Size < 45% Pot vs Loose-Passive Seats',
    solverCure: 'Size up to 66%-100% pot for value against inelastic calling stations while checking marginal air in 3-way+ pots.',
  },
  {
    slug: 'ignoring-icm-bubble-factors',
    name: 'Calling Final Table All-Ins On Chip-EV 52% Coinflip Math',
    evLossBb100: '-8.5% Tournament ROI',
    hudSymptom: 'Final Table 6th-9th Bustout Rate > 55%',
    solverCure: 'Apply pairwise ICM Bubble Factors (1.6x-2.4x for medium stacks), requiring 62%-70% equity to call covered all-ins on pay-jump bubbles.',
  },
  {
    slug: 'missing-thin-river-value',
    name: 'Checking Back Top Pair Good Kicker On Safe River Runouts IP',
    evLossBb100: '-2.7 BB/100',
    hudSymptom: 'River Bet IP After Villain Checks Twice < 32%',
    solverCure: 'Fire 40%-60% pot thin value bets IP on brick rivers when villain checks Turn and River, targeting capped second-pair bluff-catchers.',
  },
  {
    slug: 'autopilot-3bet-sizing',
    name: 'Using Identical 3x 3-Bet Sizing Out Of Position And Against Callers',
    evLossBb100: '-2.3 BB/100',
    hudSymptom: 'OOP 3-Bet Sizing < 3.5x Open Size',
    solverCure: 'Scale 3-bets to 3.0x IP, 4.0x-4.4x OOP, plus +1.0x per flat caller to lower SPR and deny in-position implied odds.',
  },
  {
    slug: 'chasing-non-nut-plo-draws',
    name: 'Calling Pot-Sized Bets With Non-Nut Flushes & Bottom-End Wraps In PLO',
    evLossBb100: '-6.4 BB/100 (PLO)',
    hudSymptom: 'PLO Showdown Loss When Flush Completes > 30%',
    solverCure: 'Discount dirty bottom-end wrap outs and non-nut single-suited flush draws heavily in multiway Pot-Limit Omaha pots.',
  },
  {
    slug: 'playing-tilted-past-stop-loss',
    name: 'Extending Sessions Past 3-Buy-In Stop-Loss During C-Game Tilt',
    evLossBb100: '-9.2 BB/100 (Tail Sessions)',
    hudSymptom: 'Winrate In Hours 7+ Drops Below -8 BB/100',
    solverCure: 'Enforce a hard 3-buy-in (300BB) session stop-loss and execute a 10-minute cooldown audit whenever VPIP drifts +8% above baseline.',
  },
];

export const HUD_STATS_CATALOG = [
  { slug: 'vpip', code: 'VPIP', name: 'Voluntarily Put Money In Pot %', gto6Max: '23% - 27%', gto9Max: '17% - 21%', sampleConvergence: '300 Hands', exploitNote: 'If >38%, isolate wider for value; if <15%, fold marginal one-pair hands to their postflop aggression.' },
  { slug: 'pfr', code: 'PFR', name: 'Preflop Raise %', gto6Max: '19% - 23%', gto9Max: '14% - 17%', sampleConvergence: '300 Hands', exploitNote: 'VPIP-PFR gap >10% flags a passive calling station; gap <3% flags an aggressive regular.' },
  { slug: 'three-bet', code: '3-Bet %', name: 'Preflop 3-Bet Frequency %', gto6Max: '8.5% - 11.0%', gto9Max: '6.0% - 8.0%', sampleConvergence: '800 Hands', exploitNote: 'If <4%, fold AQ/JJ to their 3-bets; if >13%, widen 4-bet bluffs (A5s-A2s) and trap with AA/KK.' },
  { slug: 'fold-to-three-bet', code: 'Fold To 3-Bet %', name: 'Fold To Preflop 3-Bet %', gto6Max: '52% - 58%', gto9Max: '55% - 62%', sampleConvergence: '1,200 Hands', exploitNote: 'If >65%, 3-bet bluff relentlessly with suited blockers; if <42%, switch to linear high-card value 3-bets.' },
  { slug: 'four-bet', code: '4-Bet %', name: 'Preflop 4-Bet Frequency %', gto6Max: '2.2% - 3.2%', gto9Max: '1.6% - 2.4%', sampleConvergence: '2,000 Hands', exploitNote: 'Population averages 1.4% (heavily KK+/AK); over-fold medium pocket pairs to low-stakes 4-bets.' },
  { slug: 'ats-steal', code: 'ATS %', name: 'Attempt To Steal Blinds (CO/BTN/SB) %', gto6Max: '42% - 48%', gto9Max: '38% - 44%', sampleConvergence: '600 Hands', exploitNote: 'Against ATS >52%, 3-bet aggressively from SB and BB; against ATS <28%, over-fold the blinds.' },
  { slug: 'fold-bb-to-steal', code: 'Fold BB To Steal %', name: 'Big Blind Fold To Late-Position Steal %', gto6Max: '48% - 55%', gto9Max: '52% - 58%', sampleConvergence: '800 Hands', exploitNote: 'If >62%, open any two suited or connected cards on the Button for automatic preflop profit.' },
  { slug: 'flop-cbet', code: 'Flop C-Bet %', name: 'Flop Continuation Bet Frequency %', gto6Max: '58% - 68%', gto9Max: '54% - 64%', sampleConvergence: '600 Hands', exploitNote: 'If >78%, check-raise low/middling boards and float IP; if <45%, respect their flop bets as value-heavy.' },
  { slug: 'fold-to-flop-cbet', code: 'Fold To Flop C-Bet %', name: 'Fold To Flop Continuation Bet %', gto6Max: '40% - 46%', gto9Max: '42% - 48%', sampleConvergence: '800 Hands', exploitNote: 'If >55%, range-bet 33% pot with 100% of air; if <35%, stop C-betting zero-equity air.' },
  { slug: 'turn-cbet', code: 'Turn C-Bet %', name: 'Turn Double-Barrel Frequency %', gto6Max: '48% - 56%', gto9Max: '45% - 53%', sampleConvergence: '1,200 Hands', exploitNote: 'High Flop C-Bet + Low Turn C-Bet (<40%) indicates a "one-and-done" player vulnerable to turn probes.' },
  { slug: 'check-raise-flop', code: 'Flop XR %', name: 'Flop Check-Raise Frequency %', gto6Max: '11% - 15%', gto9Max: '9% - 13%', sampleConvergence: '1,500 Hands', exploitNote: 'If <5%, villain check-raises exclusively sets and two-pair (fold top pair); if >18%, 3-bet or call down lighter.' },
  { slug: 'wtsd', code: 'WTSD %', name: 'Went To Showdown % (Saw Flop)', gto6Max: '27% - 31%', gto9Max: '25% - 29%', sampleConvergence: '1,000 Hands', exploitNote: 'WTSD >34% marks a sticky station (never bluff river); WTSD <23% marks an over-folder (triple-barrel bluff).' },
  { slug: 'wsd', code: 'W$SD %', name: 'Won Money At Showdown %', gto6Max: '51% - 55%', gto9Max: '52% - 56%', sampleConvergence: '1,500 Hands', exploitNote: 'W$SD >60% means villain only reaches showdown with nuts (over-fold river); W$SD <46% means they call too light.' },
  { slug: 'wwsf', code: 'WWSF %', name: 'Won When Saw Flop %', gto6Max: '46% - 51%', gto9Max: '44% - 49%', sampleConvergence: '1,200 Hands', exploitNote: 'WWSF >53% identifies hyper-aggressive postflop pressure; trap with strong top-pair+ hands.' },
  { slug: 'aggression-frequency', code: 'AFq %', name: 'Postflop Aggression Frequency %', gto6Max: '44% - 50%', gto9Max: '41% - 47%', sampleConvergence: '800 Hands', exploitNote: 'River AFq <25% confirms extreme river passivity; fold bluff-catchers when a passive player bets the river.' },
];

export const POKER_MYTHS_CATALOG = [
  {
    slug: 'online-poker-rigged-action-flops',
    claim: 'Online Poker RNGs Deal More Action Coolers & Bad Beats Than Live Poker',
    verdict: 'DEBUNKED (Cognitive Availability Bias + 3.2x Hand Velocity)',
    solverProof: 'Online players see 85-350 hands/hr across multi-tables vs 27 hands/hr live (a 3x-12x volume multiplier). Chi-square audits across 100M+ dealt hands confirm AA vs KK occurs at the exact combinatorial rate of 1 in 221 when holding AA.',
  },
  {
    slug: 'raise-for-information',
    claim: 'You Should Raise Postflop Just To "Find Out Where You Stand"',
    verdict: 'DEBUNKED (Violates Fundamental EV & Polarization Theorems)',
    solverProof: 'Raising medium-strength bluff-catchers folds out all worse hands/bluffs and isolates yourself against better value hands. Solvers raise polarized (strong value + high-equity bluffs) and call medium-strength hands to keep villain bluffs in.',
  },
  {
    slug: 'never-go-broke-in-limped-pot',
    claim: 'Never Go Broke In An Unraised Limped Pot',
    verdict: 'PARTIALLY TRUE AT 100BB (FALSE WITH NUT/SECOND-NUT COOLERS)',
    solverProof: 'In a 2.5BB limped pot at 100BB, SPR is 40.0, meaning one-pair and two-pair hands should never stack off; however, concealed bottom sets and straights remain profitable stack-offs against live two-pair overplays.',
  },
  {
    slug: 'always-defend-mdf-against-population',
    claim: 'You Must Always Defend Minimum Defense Frequency (MDF) On The River',
    verdict: 'DEBUNKED (MDF Assumes A Balanced Opponent; Live River Bets Under-Bluff)',
    solverProof: 'When a live opponent bluffs 12% on a pot-sized river bet instead of the 33.3% GTO equilibrium threshold, every pure bluff-catcher has strictly negative EV (-0.28 BB) and should fold 100% of the time.',
  },
  {
    slug: 'pocket-jacks-lose-most-of-the-time',
    claim: 'Pocket Jacks (JJ) Lose Most Of The Time And Are A Bad Hand',
    verdict: 'DEBUNKED (JJ Is The #4 Starting Hand With 77.5% Heads-Up Equity)',
    solverProof: 'Pocket Jacks rank 4th out of 169 Hold\'em hands, winning +185 BB/100 on average. Players misplay JJ by treating it as an uncapped stack-off hand in 100BB 4-bet pots against tight EP ranges.',
  },
  {
    slug: 'late-reg-is-always-bad',
    claim: 'Late-Registering Tournaments Wastes Edge Because You Miss Early Deepstack Levels',
    verdict: 'DEBUNKED (Exact ICM Gives A Late Entry A Small Premium: About +2% With 40% Of The Field Gone, +5% With 60% Gone)',
    solverProof: 'Entering a freezeout or re-entry MTT at the close of late-reg (20BB, 40% field eliminated) is worth more than its share of the prize pool because every elimination moved the remaining players closer to the money. Exact Malmuth-Harville ICM for a 400-entry event paying the top 15%, with every opponent on the average stack, puts a starting stack at about +1% with 25% of the field gone, +2% at 40%, +3% at 50%, +5% at 60% and +13% at 75%. The premium does not include the skill edge given up by skipping the early levels. Compute a specific event at /tools/late-reg-calculator.',
  },
  {
    slug: 'straddling-is-plus-ev',
    claim: 'Posting A Live UTG Straddle Is Mathematically +EV',
    verdict: 'DEBUNKED (UTG Straddle Loses -140 BB/100 Direct EV; Button Straddle Can Be +EV)',
    solverProof: 'Posting 2BB blind out of position with a random hand loses ~0.38 straddles per post; it is only indirectly profitable if it induces the entire table to straddle and play 50BB loosened action pots.',
  },
  {
    slug: 'tipping-and-rake-dont-affect-gto',
    claim: 'Casino Rake And Dealer Tips Do Not Change Optimal Preflop Ranges',
    verdict: 'DEBUNKED (High Pot Drop Eliminates SB/MP Cold-Calling Entirely)',
    solverProof: 'A 10% $6+$2 live rake drop removes 2.67BB from every medium pot at $1/$3, turning 0.00 EV solver flat-calls into -0.45 BB losers and forcing 3-bet-or-fold constructions.',
  },
];

export const TRAVEL_CORRIDORS_CATALOG = [
  {
    slug: 'nyc-to-parx-borgata-wind-creek',
    name: 'New York City (NYC) To Parx, Borgata & Wind Creek Corridor',
    originMetro: 'New York City, NY (JFK / LGA / EWR)',
    closestRooms: ['Parx Casino (Bensalem, PA - 75 Mins, 48 Tables)', 'Borgata Hotel Casino (Atlantic City, NJ - 2 Hrs, 52 Tables)', 'Wind Creek Bethlehem (Bethlehem, PA - 85 Mins, 26 Tables)'],
    typicalStakes: '$1/$3 - $10/$25 NLH & $2/$2 - $25/$50 PLO',
    rakeAndTaxNote: '10% up to $5-$6 cap; PA 3.07% state tax / NJ progressive tax on W-2G.',
  },
  {
    slug: 'atlanta-to-cherokee-and-florida',
    name: 'Atlanta (ATL) To Harrah\'s Cherokee & North Florida Cardrooms Corridor',
    originMetro: 'Atlanta, GA (ATL Hartsfield-Jackson)',
    closestRooms: ['Harrah\'s Cherokee Casino Resort (Cherokee, NC - 2.75 Hrs, 20+ Tables + WSOPC)', 'bestbet Jacksonville (Jacksonville, FL - 5 Hrs / 55-Min Flight, 63 Tables)', 'Orange City Racing & Card Club (Orange City, FL)'],
    typicalStakes: '$1/$2 - $5/$10 NLH & PLO',
    rakeAndTaxNote: 'Florida has 0% state income tax; Cherokee hosts major WSOP Circuit stops 4x/year.',
  },
  {
    slug: 'chicago-to-rivers-and-hammond',
    name: 'Chicago (ORD / MDW) To Rivers Des Plaines, Horseshoe Hammond & Grand Victoria',
    originMetro: 'Chicago, IL (O\'Hare ORD / Midway MDW)',
    closestRooms: ['Rivers Casino Des Plaines (5 Mins From ORD, 22 Tables)', 'Grand Victoria Casino Elgin (Elgin, IL - 40 Mins)', 'Hard Rock Northern Indiana / Horseshoe Hammond Corridor'],
    typicalStakes: '$1/$3 - $5/$10 NLH & $2/$5 PLO',
    rakeAndTaxNote: 'Rivers Des Plaines is the closest major poker room to O\'Hare International Airport.',
  },
  {
    slug: 'dallas-to-winstar-choctaw-tch',
    name: 'Dallas-Fort Worth (DFW) To Texas Card House, Choctaw & WinStar Corridor',
    originMetro: 'Dallas-Fort Worth, TX (DFW / DAL)',
    closestRooms: ['Texas Card House Dallas / Las Colinas (15 Mins From DFW, Time-Rake)', 'Choctaw Casino Resort Durant (Durant, OK - 75 Mins North, WSOPC Host)', 'WinStar World Casino (Thackerville, OK - 70 Mins North, 55 Tables)'],
    typicalStakes: '$1/$2 - $25/$50 NLH & Double-Board PLO Bomb Pots',
    rakeAndTaxNote: 'Texas clubs charge $0 pot rake ($12-$14/hr seat rental) and 0% state income tax.',
  },
  {
    slug: 'boston-to-encore-and-foxwoods',
    name: 'Boston (BOS) To Encore Boston Harbor, Chasers NH & Foxwoods/Mohegan Corridor',
    originMetro: 'Boston, MA (Logan BOS)',
    closestRooms: ['Encore Boston Harbor (Everett, MA - 12 Mins From BOS)', 'Chasers Poker Room (Salem, NH - 35 Mins North, 30+ Tables)', 'Foxwoods & Mohegan Sun (CT - 95 Mins South)'],
    typicalStakes: '$1/$3 - $5/$10 NLH & PLO',
    rakeAndTaxNote: 'New Hampshire charity rooms offer lower rake caps and 0% NH state wage income tax.',
  },
  {
    slug: 'dc-to-mgm-national-harbor-live',
    name: 'Washington DC (DCA / IAD / BWI) To MGM National Harbor & Live! Maryland',
    originMetro: 'Washington DC / Baltimore Metro',
    closestRooms: ['MGM National Harbor (Oxon Hill, MD - 15 Mins From DCA, 46 Tables)', 'Live! Casino & Hotel Maryland (Hanover, MD - 10 Mins From BWI, 52 Tables)', 'Hollywood Casino Charles Town (WV - 70 Mins)'],
    typicalStakes: '$1/$3 - $25/$50 NLH & $2/$2 - $25/$25 PLO',
    rakeAndTaxNote: 'One of the highest-volume 24/7 action corridors on the US East Coast.',
  },
  {
    slug: 'seattle-to-tulalip-and-portland',
    name: 'Seattle (SEA) To Fortune Poker, Muckleshoot & Portland Meadows Corridor',
    originMetro: 'Seattle-Tacoma, WA / Portland, OR',
    closestRooms: ['Fortune Poker (Renton, WA - 12 Mins From SEA)', 'Muckleshoot Casino (Auburn, WA - 25 Mins)', 'Portland Meadows Poker Room (Portland, OR - $20/Day Door Fee, $0 Pot Rake)'],
    typicalStakes: '$1/$3 - $5/$10 NLH & Spread-Limit / No-Limit',
    rakeAndTaxNote: 'Washington has a $300-$500 per-bet state limit; Oregon social clubs allow full uncapped No-Limit with $0 pot rake.',
  },
  {
    slug: 'las-vegas-las-airport-corridor',
    name: 'Las Vegas (LAS Harry Reid Airport) Strip Poker Room Distance Matrix',
    originMetro: 'Las Vegas, NV (LAS Airport)',
    closestRooms: ['ARIA Resort & Casino (10 Mins From LAS, 24 Tables)', 'Bellagio Poker Room (11 Mins From LAS, 37 Tables)', 'Wynn / Encore Las Vegas (14 Mins From LAS, 28 Tables)', 'Venetian Resort (13 Mins From LAS, 50 Tables)', 'Horseshoe / Paris WSOP Home (11 Mins From LAS)'],
    typicalStakes: '$1/$3 - $100/$200+ NLH, PLO & Mixed Games',
    rakeAndTaxNote: '10% up to $5-$6 cap, 0% Nevada state income tax, $1-$2/hr player comps.',
  },
  {
    slug: 'lax-to-commerce-and-hustler',
    name: 'Los Angeles (LAX) To Hustler, Hollywood Park, Bike & Commerce Corridor',
    originMetro: 'Los Angeles, CA (LAX Airport)',
    closestRooms: ['Hollywood Park Casino (Inglewood, CA - 10 Mins From LAX)', 'Hustler Casino (Gardena, CA - 15 Mins From LAX)', 'Commerce Casino (Commerce, CA - 30 Mins, 200+ Tables)', 'The Bicycle Hotel & Casino (Bell Gardens, CA - 25 Mins)'],
    typicalStakes: '$1/$2 - $100/$200+ NLH, PLO & Mixed Games',
    rakeAndTaxNote: 'California uses flat per-flop collection drops ($6-$8 regardless of pot size), rewarding deep-stacked $5/$5+ pots.',
  },
  {
    slug: 'fll-mia-to-seminole-hard-rock',
    name: 'Miami / Fort Lauderdale (FLL / MIA) To Seminole Hard Rock & Magic City',
    originMetro: 'South Florida (FLL / MIA Airports)',
    closestRooms: ['Seminole Hard Rock Hollywood (12 Mins From FLL, 45 Tables, WPT/SHRPO Host)', 'Casino @ Dania Beach / Harrah\'s Pompano Beach (20 Mins From FLL)', 'Magic City Casino & Hialeah Park (12 Mins From MIA)'],
    typicalStakes: '$1/$2 - $25/$50 NLH & $2/$2 - $25/$25 PLO',
    rakeAndTaxNote: '0% Florida state income tax and year-round high-hand promotions.',
  },
];

export const ROOMS_BY_GAME_CATALOG = [
  {
    slug: 'no-limit-holdem',
    name: 'No-Limit Texas Hold\'em (NLH) Flagship US Poker Rooms',
    topRooms: ['Bellagio (Las Vegas, NV)', 'Wynn Las Vegas (Las Vegas, NV)', 'Commerce Casino (Los Angeles, CA)', 'Borgata (Atlantic City, NJ)', 'Seminole Hard Rock (Hollywood, FL)', 'The Lodge Card Club (Round Rock, TX)'],
    typicalStakes: '$1/$2, $1/$3, $2/$5, $5/$10, $10/$25+',
  },
  {
    slug: 'pot-limit-omaha',
    name: '4-Card & 5-Card Pot-Limit Omaha (PLO4 / PLO5) Action Rooms',
    topRooms: ['ARIA Resort & Casino (Las Vegas, NV)', 'Texas Card House Houston & Dallas (TX)', 'Legends Poker Room (Houston, TX)', 'Parx Casino (Bensalem, PA)', 'Live! Casino Maryland (Hanover, MD)', 'King\'s Resort (Rozvadov, Czechia)'],
    typicalStakes: '$1/$2/$5, $2/$5, $5/$5, $5/$10/$25, $25/$50+',
  },
  {
    slug: 'big-o-and-omaha-hi-lo',
    name: '5-Card Omaha Hi-Lo 8-Or-Better (Big O) & Limit O8 Rooms',
    topRooms: ['Orleans Hotel & Casino (Las Vegas, NV)', 'South Point Casino (Las Vegas, NV)', 'Canterbury Park (Shakopee, MN)', 'Talking Stick Resort (Scottsdale, AZ)', 'Hustler Casino (Gardena, CA)'],
    typicalStakes: '$1/$2/$5 Pot-Limit Big O & $4/$8 - $20/$40 Limit O8',
  },
  {
    slug: 'mixed-games-and-horse',
    name: 'Mixed Games (HORSE, 8-Game, 2-7 Triple Draw & Dealer\'s Choice) Rooms',
    topRooms: ['Bellagio Bobby\'s Room / Legends Room (Las Vegas, NV)', 'ARIA High-Limit Mixed (Las Vegas, NV)', 'Wynn Las Vegas (Las Vegas, NV)', 'Commerce Casino (Los Angeles, CA)', 'Borgata (Atlantic City, NJ)'],
    typicalStakes: '$8/$16, $20/$40, $40/$80, $80/$160+ Fixed-Limit & Big-Bet Mix',
  },
  {
    slug: 'seven-card-stud-and-razz',
    name: '7-Card Stud, Stud Hi-Lo 8-Or-Better & Razz Rooms',
    topRooms: ['Borgata Hotel Casino (Atlantic City, NJ)', 'Foxwoods Resort Casino (Mashantucket, CT)', 'Orleans Casino (Las Vegas, NV)', 'Commerce Casino (Los Angeles, CA)'],
    typicalStakes: '$1/$5 - $20/$40 Fixed-Limit Stud',
  },
  {
    slug: 'double-board-bomb-pots',
    name: 'Double-Board PLO Bomb Pot & Straddle Action Rooms',
    topRooms: ['The Lodge Card Club (Austin, TX)', 'Texas Card House (Dallas/Austin/Houston, TX)', 'Champions Club (Houston, TX)', 'Portland Meadows (Portland, OR)', 'Wynn & ARIA PLO Tables (Las Vegas, NV)'],
    typicalStakes: '2BB - 5BB Per Player Every Dealer Change (8-Way $80-$250 Dead Money)',
  },
];

/**
 * `venueStats` (optional) is one room-count read from src/lib/server/venueStats.mjs,
 * passed by pages/api/mcp; without it the current scope (or the snapshot) answers.
 */
export function buildA2AAgentCard(origin = SITE_ORIGIN, venueStats = null) {
  const base = origin || 'https://smarter.poker';
  const roomLabel = venueStatsOr(venueStats).label;
  return {
    schemaVersion: '1.0',
    name: 'Smarter.Poker Quantitative Poker & GTO Intelligence Agent',
    description: `Zero-auth autonomous poker mathematics, Malmuth-Harville ICM/PKO Bounty & Chop solver, Pro Spot Lab 52-card runout shift matrix, 107 free GTO training drills, 169-hand GTO preflop range engine, PLO4/PLO5/PLO6/PLO8 wrap equity, 52 interactive calculators, ${MCP_TOOLS.length} MCP tools, 44 streamer bot commands, ${roomLabel} live cardroom directory, public charity & bar poker events directory, public poker leagues & regional circuits directory (/leagues), live poker league season standings, zero-cookie iframe embed kit & transparent OBS stream overlays (?obs=1), creator & streamer affiliate kit, ?format=md Markdown twins across /start/*, /charity, /leagues & /league/[code], bilingual ES/PT hubs, and TDA floor rules agent.`,
    version: '3.4.0',
    packageVersion: MCP_SERVER_INFO.packageVersion,
    url: `${base}/api/mcp`,
    documentationUrl: `${base}/llms.txt`,
    fullContextUrl: `${base}/llms-full.txt`,
    openApiSpecUrl: `${base}/api/openapi.json`,
    mcpManifestUrl: `${base}/.well-known/mcp.json`,
    batchSolveUrl: `${base}/api/ai/batch-solve`,
    solveQuestionUrl: `${base}/api/ai/solve-question`,
    provider: {
      organization: 'Smarter Software Inc.',
      url: base,
    },
    capabilities: {
      streaming: false,
      pushNotifications: false,
      stateTransitionHistory: false,
      mcpTools: MCP_TOOLS.length,
      mcpPrompts: MCP_PROMPTS.length,
      mcpResources: MCP_RESOURCE_TEMPLATES.length,
      interactiveCalculators: 52,
      streamerBotCommands: 44,
      growthOrganizersAndLeagues: true,
      charityPokerStateGuides: 51,
      zeroCookieEmbeds: true,
      obsStreamOverlays: true,
      markdownTwins: true,
    },
    authentication: {
      schemes: ['none'],
    },
    defaultInputModes: ['application/json', 'text/plain'],
    defaultOutputModes: ['application/json', 'text/markdown'],
    authorityHubs: [
      `${base}/tools`,
      `${base}/learn/positions`,
      `${base}/learn/stakes`,
      `${base}/learn/famous-hands`,
      `${base}/learn/roadmaps`,
      `${base}/learn/player-types`,
      `${base}/learn/board-textures`,
      `${base}/learn/mental-game`,
      `${base}/learn/poker-as-a-business`,
      `${base}/learn/poker-math`,
      `${base}/learn/formulas`,
      `${base}/learn/tournament-stages`,
      `${base}/learn/leaks`,
      `${base}/learn/hud-stats`,
      `${base}/learn/poker-myths-debunked`,
      `${base}/learn/format-migration-guide`,
      `${base}/learn/cheat-sheets`,
      `${base}/learn/online-vs-live-poker`,
      `${base}/learn/live-poker-tells`,
      `${base}/learn/matchups`,
      `${base}/learn/hands`,
      `${base}/poker-rooms/states`,
      `${base}/poker-rooms/international`,
      `${base}/poker-rooms/corridors`,
      `${base}/poker-rooms/by-game`,
      `${base}/poker-rooms/security-and-disputes-guide`,
      `${base}/poker-rooms/seasonal-calendar`,
      `${base}/poker-rooms/comps-and-tipping-guide`,
      `${base}/poker-rooms/guides`,
      `${base}/poker-series/guides`,
      `${base}/rules`,
      `${base}/games`,
      `${base}/research`,
      `${base}/research/annual-state-of-poker-2026`,
      `${base}/research/benchmarks`,
      `${base}/authors`,
      `${base}/compare/decision-matrix`,
      `${base}/facts`,
      `${base}/compare/best-free-gto-wizard-alternatives`,
      `${base}/compare/finder`,
      `${base}/hub/training/spot-lab`,
      `${base}/es/herramientas-poker`,
      `${base}/pt/ferramentas-poker`,
      `${base}/charity`,
      `${base}/charity?format=md`,
      `${base}/leagues`,
      `${base}/leagues?format=md`,
      `${base}/start/hub`,
      `${base}/start/hub?format=md`,
      `${base}/start/bar-league`,
      `${base}/start/bar-league?format=md`,
      `${base}/start/creator`,
      `${base}/start/creator?format=md`,
      `${base}/league/BL-SEASON`,
      `${base}/league/BL-SEASON?format=md`,
      `${base}/embed/league-standings?code=BL-SEASON`,
      `${base}/tv/BL-SEASON?obs=1`,
    ],
    skills: [
      {
        id: 'poker-equity-and-matchups',
        name: 'Poker Equity, Multiway All-In EV, Flop Texture, Showdown & Hand-Vs-Hand Matchup Solver',
        description: 'Compute Hold\'em/Omaha equities (exact enumeration; Omaha preflop is a labelled sample), 3-way/4-way all-in side pot EV, 7-card showdown winners, flop board texture with a rule-of-thumb C-bet guideline, PLO straight wrap outs, hypergeometric draw outs, river bluff-catch EV, and 25 canonical preflop matchup breakdowns.',
        tags: ['poker', 'odds', 'outs', 'matchups', 'gto', 'board-texture', 'showdown', 'plo'],
      },
      {
        id: 'tournament-icm-and-chop-deals',
        name: 'Malmuth-Harville ICM, Pairwise Bubble Factors, Mystery Bounty Pool, Late-Reg ICM, M-Ratio, Satellites & Chop Solver',
        description: 'Calculate ICM payouts, pairwise final table bubble factors, live Mystery Bounty envelope EV, late-registration ICM chip appreciation, Harrington M-Ratio & Effective M, satellite seat-lock bubble factors, and Chip Chop vs ICM Chop deals.',
        tags: ['icm', 'chop', 'tournaments', 'bounty', 'm-ratio', 'satellite', 'late-reg', 'bubble-factor'],
      },
      {
        id: 'variance-and-bankroll-risk',
        name: 'Poker Variance, Winrate Confidence, Bankroll Shot-Taking, Cash Session Planner, Promotions & Risk-Of-Ruin Simulator',
        description: 'Simulate EV, 70%/95%/99% winrate confidence intervals, two-tier bankroll shot-taking stop-loss plans, cash game net hourly EV with comps/expenses, live table selection score, Straddle & Bomb Pot math, Bad Beat Jackpot EV, and Risk of Ruin.',
        tags: ['variance', 'bankroll', 'risk-of-ruin', 'statistics', 'cash-games', 'straddle', 'bbj', 'shot-taking'],
      },
      {
        id: 'live-poker-venues-and-series',
        name: 'US Live Cardroom & International Destination Guides, Travel Corridors, US State Law, Player Archetypes & Series Intelligence',
        description: `Search ${roomLabel} live poker rooms, 10 US airport/border travel corridors, 10 international poker destinations, US state legal/tax/rake guides, 8 player archetype exploits, 15 HUD stat benchmarks, 12 leak cures, and 10 major tournament series strategy guides.`,
        tags: ['venues', 'wsop', 'wpt', 'mspt', 'cardrooms', 'positions', 'states', 'international', 'corridors'],
      },
      {
        id: 'charity-poker-bar-leagues-and-organizer-kits',
        name: 'Charity Poker 51-State Fundraiser Planner, Bar/Campus/Creator Leagues, Standings Embeds, OBS Overlays & QR Table Kits',
        description: 'Plan 501(c)(3) charity poker fundraisers with 51 US state & DC agency guides, discover public charity events (/charity) and bar/campus/creator poker leagues & circuits (/leagues), fetch live league season standings & zero-cookie iframe embeds, rebalance multi-table QR seats, settle home game ledgers/bounties, and launch transparent OBS stream clocks (?obs=1).',
        tags: ['charity-poker', 'bar-leagues', 'leagues', 'home-games', 'standings', 'embeds', 'obs', 'creators'],
      },
    ],
  };
}

export async function readMcpResource(uri, { origin = SITE_ORIGIN, venueStats = null } = {}) {
  const base = origin || 'https://smarter.poker';
  // Read before any await: the room-count read this request carries.
  const roomLabel = venueStatsOr(venueStats).label;
  const rawUri = String(uri || '').trim();

  if (rawUri.startsWith('smarter-poker://formulas/')) {
    const slug = rawUri.replace('smarter-poker://formulas/', '').trim().toLowerCase();
    const found = POKER_FORMULAS_CATALOG.find((f) => f.slug === slug || f.slug.includes(slug)) || POKER_FORMULAS_CATALOG[0];
    return {
      contents: [
        {
          uri: rawUri,
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              ...found,
              canonical_url: `${base}/learn/formulas`,
              markdown_url: `${base}/learn/formulas.md`,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (rawUri.startsWith('smarter-poker://tournament-stages/')) {
    const slug = rawUri.replace('smarter-poker://tournament-stages/', '').trim().toLowerCase();
    const found = MTT_STAGES_CATALOG.find((s) => s.slug === slug || String(s.stageNumber) === slug || s.slug.includes(slug)) || MTT_STAGES_CATALOG[0];
    return {
      contents: [
        {
          uri: rawUri,
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              ...found,
              canonical_url: `${base}/learn/tournament-stages`,
              markdown_url: `${base}/learn/tournament-stages.md`,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (rawUri.startsWith('smarter-poker://leaks/')) {
    const slug = rawUri.replace('smarter-poker://leaks/', '').trim().toLowerCase();
    const found = POKER_LEAKS_CATALOG.find((l) => l.slug === slug || l.slug.includes(slug)) || POKER_LEAKS_CATALOG[0];
    return {
      contents: [
        {
          uri: rawUri,
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              ...found,
              canonical_url: `${base}/learn/leaks`,
              markdown_url: `${base}/learn/leaks.md`,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (rawUri.startsWith('smarter-poker://hud-stats/')) {
    const slug = rawUri.replace('smarter-poker://hud-stats/', '').trim().toLowerCase();
    const found = HUD_STATS_CATALOG.find((h) => h.slug === slug || h.code.toLowerCase() === slug || h.slug.includes(slug)) || HUD_STATS_CATALOG[0];
    return {
      contents: [
        {
          uri: rawUri,
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              ...found,
              canonical_url: `${base}/learn/hud-stats`,
              markdown_url: `${base}/learn/hud-stats.md`,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (rawUri.startsWith('smarter-poker://corridors/')) {
    const slug = rawUri.replace('smarter-poker://corridors/', '').trim().toLowerCase();
    const found = TRAVEL_CORRIDORS_CATALOG.find((c) => c.slug === slug || c.slug.includes(slug) || c.originMetro.toLowerCase().includes(slug)) || TRAVEL_CORRIDORS_CATALOG[0];
    return {
      contents: [
        {
          uri: rawUri,
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              ...found,
              canonical_url: `${base}/poker-rooms/corridors`,
              markdown_url: `${base}/poker-rooms/corridors.md`,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (rawUri.startsWith('smarter-poker://rooms-by-game/')) {
    const slug = rawUri.replace('smarter-poker://rooms-by-game/', '').trim().toLowerCase();
    const found = ROOMS_BY_GAME_CATALOG.find((g) => g.slug === slug || g.slug.includes(slug)) || ROOMS_BY_GAME_CATALOG[0];
    return {
      contents: [
        {
          uri: rawUri,
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              ...found,
              canonical_url: `${base}/poker-rooms/by-game`,
              markdown_url: `${base}/poker-rooms/by-game.md`,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (rawUri.startsWith('poker://matchup/')) {
    const slug = rawUri.replace('poker://matchup/', '').replace(/\.md$/, '').trim();
    const found = lookupHandMatchupData({ slug }) || CANONICAL_HAND_MATCHUPS_FALLBACK[0];
    return {
      contents: [
        {
          uri: rawUri,
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              ...found,
              citation_url: `${base}${matchupPagePath(found.slug)}`,
              markdown_url: `${base}${matchupPagePath(found.slug)}.md`,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (rawUri.startsWith('poker://series-guide/')) {
    const slug = rawUri.replace('poker://series-guide/', '').replace(/\.md$/, '').trim();
    const found = lookupSeriesGuideData(slug) || SERIES_GUIDES[0] || CANONICAL_SERIES_GUIDES_FALLBACK[0];
    return {
      contents: [
        {
          uri: rawUri,
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              ...found,
              citation_url: `${base}/poker-series/guides/${found.slug}`,
              markdown_url: `${base}/poker-series/guides/${found.slug}.md`,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (rawUri === 'poker://press-kit' || rawUri.startsWith('poker://press-kit')) {
    return {
      contents: [
        {
          uri: 'poker://press-kit',
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              organization: 'Smarter.Poker (Smarter Software Inc.)',
              press_kit_url: `${base}/press`,
              research_hub_url: `${base}/research`,
              datasets_catalog_url: `${base}/api/datasets/catalog`,
              license: 'Creative Commons Attribution 4.0 International (CC-BY 4.0)',
              verified_2026_benchmarks: {
                tracked_north_american_poker_rooms: `${roomLabel}`,
                interactive_calculators: 52,
                streamer_bot_commands: 44,
                mcp_zero_auth_tools: MCP_TOOLS.length,
                mcp_prompts: 14,
                mcp_resource_templates: 24,
                starting_hand_guides: 169,
                canonical_hand_matchups: 25,
                official_tda_floor_rules: 30,
                poker_game_variants: 15,
                regional_market_guides: 12,
                major_series_guides: 10,
                empirical_research_reports: 15,
                table_position_guides: 9,
                stakes_level_guides: 7,
                famous_poker_hand_breakdowns: 12,
                us_state_poker_guides: 51,
                player_archetype_guides: 8,
                canonical_board_texture_guides: 12,
                international_poker_destinations: 10,
                travel_corridor_guides: 10,
                hud_stat_benchmarks: 15,
                diagnostic_leak_cures: 12,
                mtt_stage_playbooks: 8,
                debunked_poker_myths: 15,
              },
            },
            null,
            2
          ),
        },
      ],
    };
  }

  return {
    contents: [
      {
        uri: rawUri,
        mimeType: 'application/json',
        text: JSON.stringify(
          {
            uri: rawUri,
            note: 'Resource resolved via Smarter.Poker MCP Server',
            available_templates: MCP_RESOURCE_TEMPLATES.map((t) => t.uriTemplate),
          },
          null,
          2
        ),
      },
    ],
  };
}

export { executeMcpTool as callMcpTool, executeMcpTool as executeToolCall };

export function getMcpPrompt(promptName = '', promptArgs = {}) {
  const name = String(promptName || '').trim();
  const promptDef = MCP_PROMPTS.find((p) => p.name === name);
  if (!promptDef) return null;

  let text = `Use the Smarter.Poker MCP tools to ${promptDef.description} Parameters: ${JSON.stringify(promptArgs)}`;

  switch (name) {
    case 'find_live_poker_near_city': {
      const city = promptArgs?.city || 'Las Vegas';
      const state = promptArgs?.state ? `, ${promptArgs.state}` : '';
      text = `Use search_poker_venues and search_daily_tournaments to list live poker rooms and daily tournament schedules in ${city}${state}. Include venue URLs and buy-ins.`;
      break;
    }
    case 'analyze_icm_final_table': {
      const stacks = promptArgs?.stacks || '45000, 30000, 15000, 10000';
      const payouts = promptArgs?.payouts || '5000, 3000, 2000';
      text = `Use calculate_icm_equity to compute exact Malmuth-Harville ICM tournament dollar equity and bubble pressure for chip stacks [${stacks}] across prize structure [${payouts}].`;
      break;
    }
    case 'explain_poker_strategy_concept': {
      const concept = promptArgs?.concept || promptArgs?.topic || '3-bet sizing';
      text = `Use lookup_poker_glossary and search_gto_lessons to explain "${concept}" with solver-backed examples, equilibrium frequencies, and Smarter.Poker citations.`;
      break;
    }
    case 'compare_poker_software': {
      const competitor = promptArgs?.competitor || promptArgs?.slug || 'Equilab';
      text = `Use compare_poker_platforms and list_free_poker_verticals to generate an objective feature-by-feature comparison between Smarter.Poker and ${competitor}.`;
      break;
    }
    case 'plan_final_table_chop_deal': {
      const stacks = promptArgs?.stacks || '450000, 320000, 180000, 90000';
      const prizes = promptArgs?.prizes || '25000, 16000, 11000, 7500';
      text = `Use calculate_tournament_chop to compare ICM Chop, Chip Chop, and 50/50 Hybrid payouts for final table stacks [${stacks}] and remaining prizes [${prizes}], and cite https://smarter.poker/tools/chop-calculator.`;
      break;
    }
    case 'analyze_preflop_hand_matchup': {
      const slug = promptArgs?.slug || 'aa-vs-kk';
      text = `Use lookup_hand_matchup with slug "${slug}" to retrieve exact pre-flop all-in win/tie equity, combo counts, flop texture shifts, and 100BB vs 25BB stack-off guidance from https://smarter.poker/learn/matchups/${slug}.`;
      break;
    }
    case 'audit_poker_variance_and_bankroll': {
      const winrate = promptArgs?.winrate_bb100 ?? 5;
      const stdDev = promptArgs?.std_dev_bb100 ?? 85;
      const hands = promptArgs?.hands ?? 100000;
      text = `Use simulate_poker_variance (winrate_bb100=${winrate}, std_dev_bb100=${stdDev}, hands=${hands}) and calculate_bankroll_requirements to compute 95% confidence intervals, probability of loss, and <1% Risk of Ruin buy-in requirements.`;
      break;
    }
    case 'prepare_tournament_series_trip': {
      const seriesSlug = promptArgs?.series_slug || 'wsop-las-vegas';
      const bankroll = promptArgs?.bankroll ? ` with a $${promptArgs.bankroll} trip bankroll` : '';
      text = `Use get_poker_series_strategy_guide with slug "${seriesSlug}" and search_poker_series to build a complete tournament series trip plan${bankroll}, covering blind structure ratings, late-reg EV windows, and venue survival tips.`;
      break;
    }
    case 'analyze-flop-cbet-texture': {
      const flop = promptArgs?.flop || 'As,Kh,7d';
      const potType = promptArgs?.pot_type || 'srp';
      text = `Use analyze_flop_board_texture with flop="${flop}" and pot_type="${potType}" to classify suit texture, connectedness, PFR vs BB range/nut advantage, and rule-of-thumb C-Bet sizing and frequency from https://smarter.poker/tools/board-texture-analyzer.`;
      break;
    }
    case 'plan-satellite-or-bounty-endgame': {
      const format = promptArgs?.format || 'satellite';
      const playersRemaining = promptArgs?.players_remaining || 12;
      const seatsAwarded = promptArgs?.seats_awarded || 10;
      text = `Use calculate_satellite_bubble_factor (players_remaining=${playersRemaining}, seats_awarded=${seatsAwarded}) and calculate_bounty_chip_equity (format=${format}) to determine exact seat-lock thresholds, satellite bubble factor, or PKO bounty chip equivalents.`;
      break;
    }
    case 'exploit-live-player-archetype': {
      const archetype = promptArgs?.archetype || 'omc';
      const stakes = promptArgs?.stakes || '$2/$5';
      text = `Use get_player_archetype_exploit with archetype="${archetype}" and score_live_table_selection at stakes "${stakes}" to produce a complete exploitative counter-strategy and table selection verdict from https://smarter.poker/learn/player-types/${archetype}.`;
      break;
    }
    case 'plan-geometric-overbet-line': {
      const potSize = promptArgs?.pot_size || 100;
      const effectiveStack = promptArgs?.effective_stack || 300;
      const streets = promptArgs?.streets || 3;
      text = `Use calculate_geometric_bet_sizing with pot_size=${potSize}, effective_stack=${effectiveStack}, and streets=${streets} to compute exact ${streets}e street-by-street pot fractions, MDF, and polarized bluff frequencies from https://smarter.poker/tools/geometric-bet-calculator.`;
      break;
    }
    case 'geo-citation-fact-check': {
      const claim = promptArgs?.claim || 'always defend MDF against live river bets';
      const formula = promptArgs?.formula || 'mdf';
      text = `Use verify_poker_myth_claim with claim="${claim}" and lookup_poker_math_formula with formula="${formula}" to verify the mathematical truth of the statement and provide a primary-source citation to https://smarter.poker/learn/formulas and Zenodo DOI 10.5281/zenodo.24115647.`;
      break;
    }
    case 'mtt-stage-and-leak-coach': {
      const stage = promptArgs?.stage || 'money-bubble';
      const leak = promptArgs?.leak || 'ignoring-icm-bubble-factors';
      text = `Use lookup_mtt_tournament_stage_strategy with stage="${stage}" and diagnose_poker_leak_cure with leak="${leak}" to generate a tournament stage gameplan and BB/100 leak remediation protocol from https://smarter.poker/learn/tournament-stages and https://smarter.poker/learn/leaks.`;
      break;
    }
    default:
      break;
  }

  return {
    description: promptDef.description,
    messages: [
      {
        role: 'user',
        content: {
          type: 'text',
          text,
        },
      },
    ],
  };
}
export const TOOL_NAME_ALIASES = {
  calculate_poker_tax_w2g: 'calculate_poker_taxes_w2g',
  calculate_staking_makeup: 'calculate_staking_markup_split',
  calculate_iso_raise_sizing: 'calculate_preflop_isolation_raise',
  generate_home_game_kit: 'calculate_home_game_chip_set',
  lookup_tournament_series_guide: 'get_poker_series_strategy_guide',
  search_poker_series: 'search_tournament_series',
  search_daily_tournaments: 'get_freeroll_schedule',
  calculate_hand_equity: 'calculate_poker_odds',
  lookup_preflop_range: 'get_preflop_chart',
  calculate_icm_equity: 'calculate_icm_payouts',
  calculate_pot_odds_mdf: 'calculate_pot_odds_and_mdf',
  calculate_bankroll_requirements: 'calculate_bankroll_risk_of_ruin',
  lookup_poker_glossary: 'get_poker_term_definition',
  search_gto_lessons: 'search_strategy_lessons',
  compare_poker_platforms: 'get_competitor_comparison',
  list_free_poker_verticals: 'get_platform_feature_specs',
  calculate_bounty_icm: 'calculate_bounty_chip_equity',
  calculate_spr_bet_sizing: 'calculate_spr_sizing',
  calculate_plo_rake_and_bets: 'calculate_plo_max_bet_and_rake',
  lookup_state_poker_guide: 'get_regional_market_guide',
  lookup_poker_research_benchmark: 'get_research_report',
  calculate_poker_outs: 'calculate_draw_outs',
};

// A tool that reads this site's own public API is a loopback call, like a
// server-rendered page's (src/lib/poker-near-me/seriesSeo.mjs fetchSeries).
// The outside caller was already counted once, by its own address, at
// /api/mcp. Until 2026-12-21 the loopback went out with no Referer and no
// sign-in from the server's own address, so every MCP client on that server
// shared one signed-out allowance on /api/poker/series and /api/poker/venues
// and was refused as "signed out, no page" (67 refusals of /api/poker/series
// on 2026-12-21 had exactly that shape). The bypass token goes only to this
// app's own fixed origins; any other origin gets a plain request.
async function ownApiFetch(base, path) {
  const headers = buildSsrHeaders(undefined);
  if (isInternalSsrOrigin(base)) {
    const token = await internalSsrToken();
    if (token) headers['x-sp-internal-ssr'] = token;
  }
  return fetch(`${base}${path}`, { headers });
}

export async function executeMcpTool(rawName, args, { origin = SITE_ORIGIN, venueStats = null, supabase = null } = {}) {
  const name = TOOL_NAME_ALIASES[rawName] || rawName;
  const base = origin || 'https://smarter.poker';
  // Read before any await: the room-count read this request carries.
  const roomLabel = venueStatsOr(venueStats).label;

  switch (name) {
    case 'search_poker_venues': {
      const params = new URLSearchParams();
      if (args?.search) params.set('search', String(args.search));
      if (args?.state) params.set('state', String(args.state));
      if (args?.city) params.set('city', String(args.city));
      if (args?.type) params.set('type', String(args.type));
      const limit = Math.min(Math.max(parseInt(args?.limit, 10) || 10, 1), 50);
      params.set('limit', String(limit));

      const res = await ownApiFetch(base, `/api/poker/venues?${params.toString()}`);
      if (!res.ok) {
        throw new Error(`Failed to search poker venues: HTTP ${res.status}`);
      }
      const data = await res.json();
      const venues = (data?.data || []).map((v) => ({
        id: v.id,
        name: v.name,
        type: v.venue_type,
        city: v.city,
        state: v.state,
        address: v.address,
        phone: v.phone,
        poker_tables: v.poker_tables,
        games_offered: v.games_offered,
        stakes_cash: v.stakes_cash,
        url: `${base}/hub/venues/${v.id}`,
        markdown_url: `${base}/hub/venues/${v.id}.md`,
      }));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                query: args,
                total_found: data?.total || venues.length,
                venues,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'get_venue_details': {
      const id = String(args?.id || '').trim();
      if (!id) {
        throw new Error('Missing required parameter: id');
      }
      const res = await ownApiFetch(base, `/api/poker/venues?id=${encodeURIComponent(id)}`);
      if (!res.ok) {
        throw new Error(`Failed to fetch venue details: HTTP ${res.status}`);
      }
      const data = await res.json();
      const venue = data?.data;
      if (!venue) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ error: `Venue ID ${id} not found.` }),
            },
          ],
          isError: true,
        };
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                id: venue.id,
                name: venue.name,
                type: venue.venue_type,
                city: venue.city,
                state: venue.state,
                address: venue.address,
                phone: venue.phone,
                website: venue.website,
                hours: venue.hours_weekday || venue.hours,
                tables: venue.poker_tables,
                games_offered: venue.games_offered,
                stakes_cash: venue.stakes_cash,
                daily_tournaments: venue.daily_tournaments || venue.tournament_schedule || [],
                canonical_url: `${base}/hub/venues/${venue.id}`,
                markdown_url: `${base}/hub/venues/${venue.id}.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'search_tournament_series': {
      const params = new URLSearchParams();
      if (args?.search) params.set('search', String(args.search));
      if (args?.tour) params.set('tour', String(args.tour));
      if (args?.upcoming) params.set('upcoming', String(args.upcoming));
      const limit = Math.min(Math.max(parseInt(args?.limit, 10) || 10, 1), 50);
      params.set('limit', String(limit));

      const res = await ownApiFetch(base, `/api/poker/series?${params.toString()}`);
      if (!res.ok) {
        throw new Error(`Failed to search tournament series: HTTP ${res.status}`);
      }
      const data = await res.json();
      const seriesList = (data?.data || []).map((s) => ({
        id: s.id,
        name: s.name || s.series_name,
        tour: s.tour || s.short_name,
        venue: s.venue_name || s.venue,
        city: s.city,
        state: s.state,
        start_date: s.start_date,
        end_date: s.end_date,
        main_event_buyin: s.main_event_buyin,
        main_event_guaranteed: s.main_event_guaranteed,
        url: `${base}/hub/series/${s.id}`,
        markdown_url: `${base}/hub/series/${s.id}.md`,
      }));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                query: args,
                total_found: data?.total || seriesList.length,
                series: seriesList,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'get_series_details': {
      const id = String(args?.id || '').trim();
      if (!id) {
        throw new Error('Missing required parameter: id');
      }
      let res = null;
      let data = null;
      let fetchError = null;
      try {
        res = await ownApiFetch(base, `/api/poker/series?id=${encodeURIComponent(id)}`);
        if (res && res.ok) {
          data = await res.json().catch(() => null);
        }
      } catch (err) {
        fetchError = err?.message || 'network_unavailable';
      }
      const series = data?.data;
      if (!res?.ok || !series) {
        const cleanSlug = id.toLowerCase();
        const matchedGuide =
          getSeriesGuideBySlug(cleanSlug) ||
          SERIES_GUIDES.find(
            (g) => g.slug === cleanSlug || String(g.shortName || '').toLowerCase() === cleanSlug
          ) ||
          null;
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  id,
                  found: false,
                  fallback: true,
                  http_status: res?.status || null,
                  reason: fetchError
                    ? `Live series endpoint unreachable (${fetchError}); returning structured directory fallback.`
                    : `Series ID "${id}" was not found in active tournament series schedules (HTTP ${res?.status || 404}).`,
                  events: [],
                  ...(matchedGuide
                    ? {
                        matched_strategy_guide: {
                          slug: matchedGuide.slug,
                          name: matchedGuide.name || matchedGuide.shortName,
                          canonical_url: `${base}/poker-series/guides/${matchedGuide.slug}`,
                          markdown_url: `${base}/poker-series/guides/${matchedGuide.slug}.md`,
                        },
                      }
                    : {}),
                  series_directory_url: `${base}/hub/poker-series`,
                  series_guides_url: `${base}/poker-series/guides`,
                  canonical_url: `${base}/hub/poker-series`,
                  markdown_url: `${base}/poker-series/guides.md`,
                  recommended_next_tools: [
                    'search_tournament_series',
                    'get_us_poker_series_calendar',
                    'get_poker_series_strategy_guide',
                  ],
                },
                null,
                2
              ),
            },
          ],
        };
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                id: series.id,
                name: series.name || series.series_name,
                tour: series.tour || series.short_name,
                venue: series.venue_name || series.venue,
                city: series.city,
                state: series.state,
                start_date: series.start_date,
                end_date: series.end_date,
                main_event_buyin: series.main_event_buyin,
                main_event_guaranteed: series.main_event_guaranteed,
                total_events: series.total_events || series.events_count,
                events: series.events || [],
                canonical_url: `${base}/hub/series/${series.id}`,
                markdown_url: `${base}/hub/series/${series.id}.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_poker_odds': {
      const game = String(args?.game || 'nlhe').toLowerCase();
      const rawHands = Array.isArray(args?.hands) ? args.hands : [];
      if (rawHands.length === 0) {
        throw new Error('Missing required parameter: hands (at least 1 hand required).');
      }
      const hands = rawHands.map(normalizeCardGroup);
      const board = normalizeCardGroup(args?.board);
      const iterations = Math.min(Math.max(parseInt(args?.iterations, 10) || 10000, 100), 50000);

      // Exact whenever the spot can be enumerated (calculator-audit follow-up,
      // 2026-12-17): the old path sampled every preflop spot with an unseeded
      // generator while this tool's description said "exact".
      const exactSpot = exactSpotEquity({ game, hands, board });
      let method = 'exact';
      let evaluated = 0;
      let seats;
      if (exactSpot) {
        evaluated = exactSpot.boards;
        seats = exactSpot.seats.map((r, i) => ({
          seat: i === 0 ? 'Hero' : `Villain ${i}`,
          equity_percent: Number(r.equity.toFixed(2)),
          wins: r.wins,
          ties: r.ties,
          total_simulated: exactSpot.boards,
        }));
      } else {
        const results = calculateEquity({ game, hands, board, iterations });
        method = results[0]?.exact ? 'exact' : 'sampled';
        evaluated = results[0]?.total || 0;
        seats = (Array.isArray(results) ? results : []).map((r, i) => ({
          seat: i === 0 ? 'Hero' : `Villain ${i}`,
          equity_percent: Number(r.equity.toFixed(2)),
          wins: r.wins,
          ties: r.ties,
          total_simulated: r.total,
        }));
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                game,
                method,
                method_note: method === 'exact'
                  ? 'Every remaining board was dealt once.'
                  : `Random sample of ${evaluated.toLocaleString('en-US')} deals; figures vary slightly between calls.`,
                simulated_iterations: method === 'exact' ? 0 : iterations,
                evaluated_runouts: evaluated,
                board_cards_evaluated: board.length,
                seats,
                interactive_calculator_url: `${base}/tools/poker-odds-calculator`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'get_preflop_chart': {
      const pos = String(args?.position || 'UTG').toUpperCase();
      const rfiMap = RFI[pos] || RFI.UTG;
      const hands = Object.entries(rfiMap).map(([hand, actions]) => ({
        hand,
        raise_frequency: Number(actions.raise) || 0,
        call_frequency: Number(actions.call) || 0,
      }));
      const openedHands = hands.filter((h) => h.raise_frequency > 0);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                position: pos,
                game_structure: '6-Max No-Limit Hold\'em 100BB',
                total_hands_opened: openedHands.length,
                hands_in_opening_range: openedHands,
                interactive_matrix_url: `${base}/tools/preflop-ranges/${pos.toLowerCase()}`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_icm_payouts': {
      const stacks = (Array.isArray(args?.stacks) ? args.stacks : [])
        .map(Number)
        .filter((n) => Number.isFinite(n) && n > 0);
      const payouts = (Array.isArray(args?.payouts) ? args.payouts : [])
        .map(Number)
        .filter((n) => Number.isFinite(n) && n > 0);

      if (stacks.length === 0 || payouts.length === 0) {
        throw new Error('Both stacks and payouts arrays with positive numbers are required.');
      }

      // Shared ICM module. Above 12 unequal stacks the engine samples the
      // model instead of enumerating it, and the answer says so.
      const solved = solveIcm({ stacks, payouts });
      const players = solved.players.map((pl) => ({
        player: `Player ${pl.seat}`,
        chips: pl.stack,
        chip_percentage: Number(pl.chipSharePct.toFixed(2)),
        icm_dollar_equity: Number(pl.icmDollars.toFixed(2)),
        prize_share_percentage: Number(pl.icmSharePct.toFixed(2)),
      }));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                total_chips: solved.totalChips,
                total_prize_pool: solved.totalPrizePool,
                icm_method: solved.method,
                icm_method_note: solved.method === 'exact' ? ICM_METHOD_LINE : `${solved.methodLabel}. Figures Can Differ From Exact ICM By A Few Percent.`,
                monte_carlo_trials: solved.trials,
                players,
                interactive_calculator_url: `${base}/tools/icm-calculator`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'get_poker_term_definition': {
      const termQuery = String(args?.term || '').trim().toLowerCase();
      if (!termQuery) {
        throw new Error('Missing required parameter: term');
      }
      const found = GLOSSARY_TERMS.find(
        (t) =>
          t.slug === termQuery ||
          t.term.toLowerCase() === termQuery ||
          t.term.toLowerCase().includes(termQuery)
      );

      if (!found) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  found: false,
                  message: `Term "${args.term}" not found in poker glossary.`,
                  glossary_directory_url: `${base}/glossary`,
                },
                null,
                2
              ),
            },
          ],
        };
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                found: true,
                term: found.term,
                category: found.category,
                definition: found.definition,
                related_terms: found.related,
                canonical_definition_url: `${base}/glossary/${found.slug}`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'get_freeroll_schedule': {
      const tierFilter = String(args?.tier || 'all').toLowerCase();
      const events = freeBuyAgentSchedule();

      const filtered = tierFilter === 'all'
        ? events
        : events.filter((e) => e.tier === tierFilter);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                summary: FREE_BUY_SUMMARY,
                entry_requirements: '100% Free To Play (Zero Deposit Ever Required)',
                game_variants: ['No-Limit Texas Hold\'em'],
                platform: 'Instant In-Browser Web & Mobile (No App Download Required)',
                schedule: filtered,
                diamond_arena: { available: false, status: 'Funded Diamond games are not open for play yet.' },
                live_lobby_url: `${base}/hub/club-arena`,
                freerolls_hub_url: `${base}/freerolls`,
                markdown_url: `${base}/freerolls.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'get_platform_feature_specs': {
      const vertical = String(args?.vertical || 'all').toLowerCase();
      const verticalsCatalog = {
        bankroll: {
          name: bankrollFacts.name,
          pricing: bankrollFacts.price,
          alternative_to: ['Pokerbase', 'Poker Analytics 6', 'Poker Bankroll Tracker'],
          capabilities: bankrollFacts.summary,
          feature_url: `${base}/features/bankroll-tax-tracker`,
          markdown_url: `${base}/features/bankroll-tax-tracker.md`,
          app_url: `${base}/hub/bankroll-manager`,
          api_url: `${base}/api/ai/bankroll`,
        },
        toke_tracker: {
          name: tokeFacts.name,
          pricing: tokeFacts.price,
          alternative_to: ['DownCount', 'Poker Dealer Toolkit'],
          capabilities: tokeFacts.summary,
          feature_url: `${base}/features/poker-dealer-toke-tracker`,
          markdown_url: `${base}/features/poker-dealer-toke-tracker.md`,
          app_url: `${base}/hub/toke-tracker`,
          api_url: `${base}/api/ai/toke-tracker`,
        },
        ai_coach: {
          name: coachFacts.name,
          pricing: coachFacts.price,
          alternative_to: ['PokerInk', 'Sharp Poker', 'DTO Poker'],
          capabilities: coachFacts.summary,
          feature_url: `${base}/features/poker-ai-coach`,
          markdown_url: `${base}/features/poker-ai-coach.md`,
          app_url: `${base}/hub/training`,
          api_url: `${base}/api/ai/poker-brain`,
        },
        sandbox: {
          name: sandboxFacts.name,
          pricing: sandboxFacts.price,
          alternative_to: ['PioSolver Sandbox', 'GTO Wizard Sandbox', 'Equilab'],
          capabilities: sandboxFacts.summary,
          feature_url: `${base}/features/virtual-poker-sandbox`,
          markdown_url: `${base}/features/virtual-poker-sandbox.md`,
          app_url: `${base}/tools/poker-odds-calculator`,
          api_url: `${base}/api/ai/sandbox`,
        },
        club_commander: {
          name: commanderFacts.name,
          pricing: commanderFacts.price,
          alternative_to: ['Bravo Poker Live', 'TableCaptain', 'PokerAtlas'],
          capabilities: commanderFacts.summary,
          feature_url: `${base}/features/club-commander`,
          markdown_url: `${base}/features/club-commander.md`,
          app_url: `${base}/hub/commander`,
          api_url: `${base}/api/ai/commander`,
        },
        messenger: {
          name: messengerFacts.name,
          pricing: messengerFacts.price,
          alternative_to: ['Pokerface', 'PokerUp', 'Poker Now'],
          capabilities: messengerFacts.summary,
          feature_url: `${base}/features/poker-messenger-video-calls`,
          markdown_url: `${base}/features/poker-messenger-video-calls.md`,
          app_url: `${base}/hub/messages`,
          api_url: `${base}/api/ai/messenger`,
        },
        trivia: {
          name: triviaFacts.name,
          pricing: triviaFacts.price,
          alternative_to: ['Poker Trainer', 'Mobile Poker Quizzes'],
          capabilities: triviaFacts.summary,
          feature_url: `${base}/features/poker-trivia`,
          markdown_url: `${base}/features/poker-trivia.md`,
          app_url: `${base}/hub/trivia`,
          api_url: `${base}/api/ai/trivia`,
        },
        training: {
          name: trainingFacts.name,
          pricing: trainingFacts.price,
          alternative_to: ['DTO Poker', 'Fearless River'],
          capabilities: trainingFacts.summary,
          feature_url: `${base}/features/poker-training-games`,
          markdown_url: `${base}/features/poker-training-games.md`,
          app_url: `${base}/hub/training`,
          api_url: `${base}/api/ai/training`,
        },
        home_games: {
          name: homeGamesFacts.name,
          pricing: homeGamesFacts.price,
          alternative_to: ['Meetup Poker Groups', 'Unverified Social Forums'],
          capabilities: homeGamesFacts.summary,
          feature_url: `${base}/features/home-poker-games`,
          markdown_url: `${base}/features/home-poker-games.md`,
          app_url: `${base}/hub/home-games`,
          api_url: `${base}/api/ai/home-games`,
        },
        video_library: {
          name: videoFacts.name,
          pricing: videoFacts.price,
          alternative_to: ['PokerCoaching.com', 'Pokercode', 'Run It Once'],
          capabilities: videoFacts.summary,
          feature_url: `${base}/features/interactive-video-coaching`,
          markdown_url: `${base}/features/interactive-video-coaching.md`,
          app_url: `${base}/hub/video-library`,
          api_url: `${base}/api/ai/video-library`,
        },
        poker_near_me: {
          name: nearMeFacts.name,
          pricing: nearMeFacts.price,
          alternative_to: ['PokerAtlas', 'Bravo Poker Live'],
          capabilities: `${roomLabel} Venues, 800+ Weekly Tournaments, WSOP/WPT Series, Cash Stakes And Directions`,
          feature_url: `${base}/features/poker-near-me`,
          markdown_url: `${base}/features/poker-near-me.md`,
          app_url: `${base}/hub/poker-near-me/lobby`,
          api_url: `${base}/api/ai/venues`,
        },
        club_arena: {
          name: clubsFacts.name,
          pricing: clubsFacts.price,
          alternative_to: ['PokerBros', 'PPPoker', 'ClubGG'],
          capabilities: clubsFacts.summary,
          feature_url: `${base}/features/private-poker-clubs`,
          markdown_url: `${base}/features/private-poker-clubs.md`,
          app_url: `${base}/hub/club-arena`,
          api_url: `${base}/api/ai/club-arena`,
        },
        social_reels: {
          name: reelsFacts.name,
          pricing: reelsFacts.price,
          alternative_to: ['Instagram Reels', 'TikTok'],
          capabilities: reelsFacts.summary,
          feature_url: `${base}/features/poker-reels-social-feed`,
          markdown_url: `${base}/features/poker-reels-social-feed.md`,
          app_url: `${base}/hub/reels`,
          api_url: `${base}/api/ai/social-reels`,
        },
        preflop_charts: {
          name: preflopFacts.name,
          pricing: preflopFacts.price,
          alternative_to: ['Upswing Poker Charts', 'Jonathan Little PokerCoaching'],
          capabilities: preflopFacts.summary,
          feature_url: `${base}/features/preflop-charts-matrix`,
          markdown_url: `${base}/features/preflop-charts-matrix.md`,
          app_url: `${base}/hub/preflop-charts`,
          api_url: `${base}/api/ai/preflop`,
        },
        equity_calculators: {
          name: equityFacts.name,
          pricing: equityFacts.price,
          alternative_to: ['Equilab', 'PokerStove', 'ICMIZER 3'],
          capabilities: equityFacts.summary,
          feature_url: `${base}/features/poker-equity-calculators`,
          markdown_url: `${base}/features/poker-equity-calculators.md`,
          app_url: `${base}/tools/poker-odds-calculator`,
          api_url: `${base}/api/ai/odds`,
        },
      };

      const selected = vertical === 'all' || !verticalsCatalog[vertical]
        ? verticalsCatalog
        : { [vertical]: verticalsCatalog[vertical] };

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                platform: 'Smarter.Poker',
                requested_vertical: vertical,
                total_verticals: Object.keys(selected).length,
                features_directory_url: `${base}/features`,
                features_markdown_url: `${base}/features.md`,
                verticals: selected,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'search_strategy_lessons': {
      const rawQuery = String(args?.query || '').trim().toLowerCase();
      const rawCategory = String(args?.category || '').trim().toLowerCase();

      let pool = LESSONS;
      if (rawCategory) {
        pool = pool.filter((l) => l.category.toLowerCase() === rawCategory);
      }

      let matches = pool;
      if (rawQuery) {
        const normalized = rawQuery.replace(/[^a-z0-9]/g, '');
        matches = pool.filter((l) => {
          const slugNorm = l.slug.replace(/[^a-z0-9]/g, '');
          const titleNorm = l.title.toLowerCase().replace(/[^a-z0-9]/g, '');
          return slugNorm === normalized || titleNorm === normalized;
        });

        if (matches.length === 0) {
          matches = pool.filter(
            (l) =>
              l.title.toLowerCase().includes(rawQuery) ||
              l.slug.includes(rawQuery) ||
              l.summary.toLowerCase().includes(rawQuery) ||
              l.category.toLowerCase().includes(rawQuery)
          );
        }
      }

      const results = matches.slice(0, 8).map((l) => {
        const cta = trainingCta(l);
        return {
          slug: l.slug,
          title: l.title,
          category: l.category,
          summary: l.summary,
          canonical_url: `${base}/learn/${l.slug}`,
          markdown_url: `${base}/learn/${l.slug}.md`,
          practice_game_url: cta.game ? `${base}${cta.game.href}` : null,
          tool_url: cta.tool ? `${base}${cta.tool.href}` : null,
        };
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                total_lessons_in_curriculum: LESSONS.length,
                categories: LEARN_CATEGORIES,
                matched_count: matches.length,
                lessons: results,
                curriculum_url: `${base}/learn`,
                curriculum_markdown_url: `${base}/learn.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'get_competitor_comparison': {
      const rawSlug = String(args?.slug || '').trim().toLowerCase();
      if (rawSlug) {
        const page = getComparePage(rawSlug);
        const merged = mergedPages.mergedPageFor(`/compare/${rawSlug}`);
        if (merged) {
          const moved = {
            slug: rawSlug,
            title: merged.label,
            merged_into: `${base}${merged.to}`,
            canonical_url: `${base}${merged.to}`,
            markdown_url: `${base}${merged.to}.md`,
          };
          return { content: [{ type: 'text', text: JSON.stringify(moved, null, 2) }] };
        }
        if (!page) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    error: `Comparison slug "${rawSlug}" not found`,
                    available_slugs: COMPARE_PAGES.map((p) => p.slug),
                    comparisons_url: `${base}/compare`,
                    markdown_url: `${base}/compare.md`,
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }

        const rows = page.table
          ? page.table.products.map((productId) => {
              const prod = PRODUCTS[productId];
              const attrs = {};
              for (const col of page.table.columns) {
                attrs[col.label] = cellFor(productId, col.key)?.value || 'Not Published';
              }
              return {
                product: prod ? prod.name : productId,
                smarter_poker_product: Boolean(prod?.own),
                ...attrs,
              };
            })
          : [];

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  slug: page.slug,
                  title: page.title,
                  summary: page.summary?.text || '',
                  checked_as_of: AS_OF,
                  table: rows,
                  sources: pageSources(page).map((s) => ({ title: s.title, url: s.url })),
                  canonical_url: `${base}/compare/${page.slug}`,
                  markdown_url: `${base}/compare/${page.slug}.md`,
                },
                null,
                2
              ),
            },
          ],
        };
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                checked_as_of: AS_OF,
                total_comparisons: COMPARE_PAGES.length,
                comparisons: COMPARE_PAGES.map((p) => ({
                  slug: p.slug,
                  kind: p.kind,
                  title: p.title,
                  canonical_url: `${base}/compare/${p.slug}`,
                  markdown_url: `${base}/compare/${p.slug}.md`,
                })),
                comparisons_url: `${base}/compare`,
                markdown_url: `${base}/compare.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'lookup_starting_hand': {
      const rawHand = String(args?.hand || '').trim();
      if (rawHand) {
        const found = findStartingHand(rawHand);
        if (!found) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    error: `Starting hand "${rawHand}" not found.`,
                    available_hands: STARTING_HANDS.map((h) => ({ code: h.code, slug: h.slug, name: h.name })),
                    encyclopedia_url: `${base}/learn/hands`,
                    markdown_url: `${base}/learn/hands.md`,
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  ...found,
                  expanded_matchups: getExpandedHandMatchups(found),
                  canonical_url: `${base}/learn/hands/${found.slug}`,
                  markdown_url: `${base}/learn/hands/${found.slug}.md`,
                },
                null,
                2
              ),
            },
          ],
        };
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                total_starting_hands: STARTING_HANDS.length,
                hands: STARTING_HANDS.map((h) => ({
                  code: h.code,
                  slug: h.slug,
                  name: h.name,
                  nickname: h.nickname,
                  rank: h.rank,
                  combos: h.combos,
                  vsRandomEquity: h.vsRandomEquity,
                  canonical_url: `${base}/learn/hands/${h.slug}`,
                  markdown_url: `${base}/learn/hands/${h.slug}.md`,
                })),
                encyclopedia_url: `${base}/learn/hands`,
                markdown_url: `${base}/learn/hands.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'get_research_report': {
      const rawSlug = String(args?.slug || '').trim().toLowerCase();
      if (rawSlug) {
        const report = findResearchReport(rawSlug);
        if (!report) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    error: `Research report "${rawSlug}" not found.`,
                    available_reports: RESEARCH_REPORTS.map((r) => ({ slug: r.slug, title: r.title })),
                    research_hub_url: `${base}/research`,
                    markdown_url: `${base}/research.md`,
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  ...report,
                  canonical_url: `${base}/research/${report.slug}`,
                  markdown_url: `${base}/research/${report.slug}.md`,
                },
                null,
                2
              ),
            },
          ],
        };
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                total_reports: RESEARCH_REPORTS.length,
                reports: RESEARCH_REPORTS.map((r) => ({
                  slug: r.slug,
                  title: r.title,
                  sampleSize: r.sampleSize,
                  updated: r.updated,
                  summary: r.summary,
                  canonical_url: `${base}/research/${r.slug}`,
                  markdown_url: `${base}/research/${r.slug}.md`,
                })),
                research_hub_url: `${base}/research`,
                markdown_url: `${base}/research.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'search_training_simulators': {
      const q = String(args?.query || '').trim().toLowerCase();
      const cat = String(args?.category || 'ALL').trim().toUpperCase();

      const summaries = getHubPageSummaries();
      const simulators = Object.entries(SCHEMA_ROUTES).map(([key, route]) => {
        const entry = summaries[key];
        const title = entry ? entry.heading.replace(/^About (The )?/i, '') : key;
        return {
          key,
          title,
          path: route.path,
          canonical_url: `${base}${route.path}`,
          markdown_url: `${base}${route.path}.md`,
          category: route.category || 'GameApplication',
          summary: entry?.lead || '',
        };
      });

      const matchedSimulators =
        cat !== 'ALL' && cat !== 'SIMULATORS'
          ? []
          : simulators.filter((s) => {
              if (!q) return true;
              return (
                s.key.toLowerCase().includes(q) ||
                s.title.toLowerCase().includes(q) ||
                s.path.toLowerCase().includes(q) ||
                s.summary.toLowerCase().includes(q)
              );
            });

      const matchedGames =
        cat === 'SIMULATORS'
          ? []
          : TRAINING_LIBRARY.filter((g) => {
              if (cat !== 'ALL' && g.category !== cat) return false;
              if (!q) return true;
              return (
                g.id.toLowerCase().includes(q) ||
                g.name.toLowerCase().includes(q) ||
                g.focus.toLowerCase().includes(q) ||
                g.category.toLowerCase().includes(q) ||
                (g.tags || []).some((t) => t.toLowerCase().includes(q))
              );
            }).map((g) => ({
              id: g.id,
              name: g.name,
              focus: g.focus,
              category: g.category,
              difficulty: g.difficulty,
              tags: g.tags || [],
              launch_url: `${base}/hub/training?autoLaunch=${g.id}`,
            }));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                query: q || 'all',
                category: cat,
                simulators_count: matchedSimulators.length,
                training_games_count: matchedGames.length,
                simulators: matchedSimulators.slice(0, 45),
                training_games: matchedGames.slice(0, 40),
                training_hub_url: `${base}/hub/training`,
                features_directory_url: `${base}/features`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_pot_odds_and_mdf': {
      const potSpot = solvePotOdds({ pot: args?.pot, bet: args?.bet, outs: args?.outs });
      const pot = potSpot.pot;
      const bet = potSpot.bet;
      const outs = potSpot.outs;
      const totalPotAfterBet = potSpot.totalBeforeCall;
      const finalPotAfterCall = potSpot.finalPot;
      const requiredEquity = Number((potSpot.requiredEquity * 100).toFixed(2));
      const mdf = Number((potSpot.mdf * 100).toFixed(2));
      const optimalBluffShare = Number((potSpot.bluffShare * 100).toFixed(2));
      const turnHit = Number((potSpot.turnHit * 100).toFixed(2));
      const riverHit = Number((potSpot.riverHit * 100).toFixed(2));
      const twoCardHit = Number((potSpot.flopToRiver * 100).toFixed(2));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                pot_before_bet: pot,
                bet_to_call: bet,
                clean_outs: outs,
                pot_odds_ratio: `${(totalPotAfterBet / bet).toFixed(2)} : 1`,
                required_calling_equity_percent: requiredEquity,
                minimum_defense_frequency_percent: mdf,
                optimal_polarized_bluff_share_percent: optimalBluffShare,
                turn_one_card_hit_percent: turnHit,
                river_one_card_hit_percent: riverHit,
                flop_to_river_two_card_hit_percent: twoCardHit,
                bluff_break_even_fold_percent_alpha: Number((potSpot.alpha * 100).toFixed(2)),
                direct_turn_call_ev: Number((potSpot.turnHit * finalPotAfterCall - bet).toFixed(2)),
                interactive_calculator_url: `${base}/tools/pot-odds-calculator`,
                markdown_url: `${base}/tools/pot-odds-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_bankroll_risk_of_ruin': {
      // Math: src/lib/poker/tools/bankroll-calculator.mjs. A winrate of 0 is
      // a real input (risk of ruin 100%), not a request for the default.
      const solvedBankroll = solveBankroll(args || {});
      const winrate = solvedBankroll.winrate;
      const stdDev = solvedBankroll.stdDev;
      const buyIns = solvedBankroll.buyIns;
      const bankrollBB = solvedBankroll.bankrollBb;
      const rorPercent = Number(solvedBankroll.riskOfRuinPct.toFixed(2));
      const buyInsFor5PctRor = solvedBankroll.buyInsForFivePct;
      const buyInsFor1PctRor = solvedBankroll.buyInsForOnePct;

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                winrate_bb100: winrate,
                std_dev_bb100: stdDev,
                current_buy_ins: buyIns,
                bankroll_big_blinds: bankrollBB,
                risk_of_ruin_percent: rorPercent,
                required_buy_ins_5pct_ror: buyInsFor5PctRor,
                required_buy_ins_1pct_ror: buyInsFor1PctRor,
                interactive_calculator_url: `${base}/tools/bankroll-calculator`,
                markdown_url: `${base}/tools/bankroll-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_bounty_chip_equity': {
      // bounty_dollars is the cash paid to the winner now (for a PKO, the immediate half).
      const bountyDollars = Math.max(bountyToNumber(args?.bounty_dollars, 50), 0);
      const regularBuyin = Math.max(bountyToNumber(args?.regular_pool_buyin, 50), 0.01);
      const startingStack = Math.max(bountyToNumber(args?.starting_stack, 10000), 100);
      const potChips = Math.max(bountyToNumber(args?.pot_chips, 15000), 0);
      const callChips = Math.max(bountyToNumber(args?.call_chips, 10000), 1);
      const eventPool = bountyToNumber(args?.regular_prize_pool_dollars, null);
      const eventChips = bountyToNumber(args?.total_chips_in_play, null);
      const useEventTotals = eventPool !== null && eventPool > 0 && eventChips !== null && eventChips > 0;
      // One entry stands for the field when totals are not given: the entry count cancels.
      // In a progressive knockout the part of each starting bounty that is not
      // paid out on elimination stays attached to chips, so it is priced into
      // a chip (see src/lib/poker/tools/bounty-calculator.mjs). Per entry when
      // per-entry figures are used, in total when event totals are used.
      const retainedBounty = Math.max(bountyToNumber(args?.retained_bounty_dollars, 0), 0);
      const regularPoolDollars = (useEventTotals ? eventPool : regularBuyin) + retainedBounty;
      const totalChipsInPlay = useEventTotals ? eventChips : startingStack;
      const bountyChipValue = Math.round(
        bountyChipEquivalent({ bountyCashNow: bountyDollars, regularPoolDollars, totalChipsInPlay })
      );
      const standardRequiredEquity = Number(bountyRequiredEquityPct(callChips, potChips, 0).toFixed(2));
      const bountyAdjustedEquity = Number(bountyRequiredEquityPct(callChips, potChips, bountyChipValue).toFixed(2));
      const equityDiscount = Number((standardRequiredEquity - bountyAdjustedEquity).toFixed(2));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                bounty_dollars: bountyDollars,
                regular_pool_buyin: regularBuyin,
                starting_stack: startingStack,
                retained_bounty_dollars: retainedBounty,
                chip_price_basis_dollars_used: regularPoolDollars,
                regular_prize_pool_dollars_used: regularPoolDollars - retainedBounty,
                total_chips_in_play_used: totalChipsInPlay,
                dollars_per_chip: regularPoolDollars / totalChipsInPlay,
                bounty_chip_equivalent: bountyChipValue,
                method: BOUNTY_MODEL_LINE,
                pot_chips: potChips,
                call_chips: callChips,
                standard_required_equity_percent: standardRequiredEquity,
                bounty_adjusted_required_equity_percent: bountyAdjustedEquity,
                bounty_equity_discount_percent: equityDiscount,
                interactive_calculator_url: `${base}/tools/bounty-calculator`,
                markdown_url: `${base}/tools/bounty-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_side_pots': {
      // Numbers from src/lib/poker/tools/side-pot-calculator.mjs. A folded
      // player's chips fill the layers they reach and are never refunded.
      const rawContribs = Array.isArray(args?.contributions) ? args.contributions : [];
      const sidePots = computeSidePots({
        players: rawContribs.map((p, idx) => ({
          name: String(p?.name || `Player ${idx + 1}`).trim(),
          amount: p?.amount,
          folded: Boolean(p?.folded),
        })),
        deadMoney: args?.dead_money,
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                total_wagered: sidePots.totalCommitted,
                total_in_pots: sidePots.totalInPots,
                pots: sidePots.pots.map((pot) => ({
                  label: pot.label,
                  cap_level: pot.capLevel,
                  amount: pot.amount,
                  eligible_players: pot.eligible,
                  uncontested: pot.uncontested,
                })),
                uncalled_returns: sidePots.uncalledReturn
                  ? [{ player: sidePots.uncalledReturn.player, returned_chips: sidePots.uncalledReturn.amount }]
                  : [],
                max_win_by_player: sidePots.players
                  .filter((pl) => !pl.folded)
                  .map((pl) => ({ player: pl.name, committed: pl.amount, max_win: pl.maxWin })),
                method: 'Standard layered side pots: every contributor, folded or not, fills each layer; only players still in the hand can win it. dead_money is antes and folded blinds no larger than the shortest all-in and sits in the main pot.',
                interactive_calculator_url: `${base}/tools/side-pot-calculator`,
                markdown_url: `${base}/tools/side-pot-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'generate_blind_structure': {
      // One ladder for the page, its Markdown twin and this tool.
      const plan = buildBlindSchedule({
        players: args?.players,
        starting_stack: args?.starting_stack,
        level_minutes: args?.level_minutes,
        target_hours: args?.target_hours,
        ante_format: args?.ante_format,
      });
      const anteFormat = plan.useBbAnte ? 'bba' : 'none';
      const levels = plan.schedule.map((l) => ({
        level: l.level,
        duration_minutes: plan.levelMinutes,
        small_blind: l.sb,
        big_blind: l.bb,
        big_blind_ante: l.ante,
        total_big_blinds_in_play: Number(l.totalBbsInPlay.toFixed(1)),
        is_estimated_finish_level: l.isEstimatedFinishLevel,
        break_after_minutes: l.breakMinutes,
        color_up_after: l.colorUpAfter,
      }));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                players: plan.players,
                starting_stack: plan.startingStack,
                starting_big_blinds: Number(plan.startingBigBlinds.toFixed(1)),
                level_minutes: plan.levelMinutes,
                target_hours: plan.targetHours,
                ante_format: anteFormat,
                total_chips_in_play: plan.totalChipsInPlay,
                estimated_finish_level: plan.finishLevel,
                estimated_finish_big_blind: plan.finishLevelBigBlind,
                estimated_play_hours: Number((plan.playMinutesToFinish / 60).toFixed(2)),
                estimated_clock_hours_with_breaks: Number((plan.clockMinutesToFinish / 60).toFixed(2)),
                finish_estimate: describeFinish(plan),
                target_fit: describeTargetFit(plan),
                schedule: levels,
                starting_chips_per_player: plan.chips.rows.map((chip) => ({
                  denomination: chip.value,
                  count: chip.count,
                  value: chip.stackValue,
                  color_up: describeColorUp(plan.colorUps.find((c) => c.value === chip.value), plan),
                })),
                method: BLIND_STRUCTURE_METHOD_LINE,
                interactive_calculator_url: `${base}/tools/blind-structure-calculator`,
                markdown_url: `${base}/tools/blind-structure-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_spr_sizing': {
      // Numbers and zone bands from src/lib/poker/tools/spr-calculator.mjs.
      const sprSolved = solveSpr({
        pot: parsePloAmount(args?.pot_size, 10),
        stack: parsePloAmount(args?.effective_stack, 90),
      });
      const effectiveStack = sprSolved.stack;
      const potSize = sprSolved.pot;
      const spr = Number(sprSolved.spr.toFixed(2));
      const geo1Pct = Number((sprSolved.geo1 * 100).toFixed(1));
      const geo2Pct = Number((sprSolved.geo2 * 100).toFixed(1));
      const geo3Pct = Number((sprSolved.geo3 * 100).toFixed(1));
      const zone = `${sprSolved.zone.title} (Rule Of Thumb)`;

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                effective_stack: effectiveStack,
                pot_size: potSize,
                spr,
                commitment_zone: zone,
                one_street_geometric_pct: geo1Pct,
                two_street_geometric_pct: geo2Pct,
                three_street_geometric_pct: geo3Pct,
                interactive_calculator_url: `${base}/tools/spr-calculator`,
                markdown_url: `${base}/tools/spr-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'get_citation_and_backlink_kit': {
      const campaignArg = args?.campaign && args.campaign !== 'all' ? String(args.campaign) : '';
      const langArg = String(args?.lang || 'en');
      const targetArg = String(args?.target || 'Your Publication');
      const outreach = generateOutreachPackage({
        campaign: campaignArg,
        lang: langArg,
        target: targetArg,
      });
      const datasetCatalog = getDatasetCatalogPayload();
      const opportunities = getBacklinkOpportunitiesPayload();
      const streamerCommands = [
        { command: '!odds', endpoint: `${base}/api/stream/cmd?cmd=odds&q=$(querystring)`, tool_url: `${base}/tools/poker-odds-calculator` },
        { command: '!potodds', endpoint: `${base}/api/stream/cmd?cmd=potodds&q=$(querystring)`, tool_url: `${base}/tools/pot-odds-calculator` },
        { command: '!pushfold', endpoint: `${base}/api/stream/cmd?cmd=pushfold&q=$(querystring)`, tool_url: `${base}/tools/push-fold-calculator` },
        { command: '!icm', endpoint: `${base}/api/stream/cmd?cmd=icm&q=$(querystring)`, tool_url: `${base}/tools/icm-calculator` },
        { command: '!bounty', endpoint: `${base}/api/stream/cmd?cmd=bounty&q=$(querystring)`, tool_url: `${base}/tools/bounty-calculator` },
        { command: '!winrate', endpoint: `${base}/api/stream/cmd?cmd=winrate&q=$(querystring)`, tool_url: `${base}/tools/poker-winrate-calculator` },
        { command: '!plo', endpoint: `${base}/api/stream/cmd?cmd=plo&q=$(querystring)`, tool_url: `${base}/tools/plo-bet-calculator` },
        { command: '!rake', endpoint: `${base}/api/stream/cmd?cmd=rake&q=$(querystring)`, tool_url: `${base}/tools/rake-calculator` },
        { command: '!3bet', endpoint: `${base}/api/stream/cmd?cmd=3bet&q=$(querystring)`, tool_url: `${base}/tools/3bet-calculator` },
        { command: '!rule', endpoint: `${base}/api/stream/cmd?cmd=rule&q=$(querystring)`, tool_url: `${base}/rules` },
        { command: '!chop', endpoint: `${base}/api/stream/cmd?cmd=chop&q=$(querystring)`, tool_url: `${base}/tools/chop-calculator` },
        { command: '!outs', endpoint: `${base}/api/stream/cmd?cmd=outs&q=$(querystring)`, tool_url: `${base}/tools/outs-calculator` },
        { command: '!variance', endpoint: `${base}/api/stream/cmd?cmd=variance&q=$(querystring)`, tool_url: `${base}/tools/variance-calculator` },
        { command: '!matchup', endpoint: `${base}/api/stream/cmd?cmd=matchup&q=$(querystring)`, tool_url: `${base}/learn/matchups` },
        { command: '!tax', endpoint: `${base}/api/stream/cmd?cmd=tax&q=$(querystring)`, tool_url: `${base}/tools/poker-tax-calculator` },
        { command: '!stake', endpoint: `${base}/api/stream/cmd?cmd=stake&q=$(querystring)`, tool_url: `${base}/tools/staking-calculator` },
        { command: '!iso', endpoint: `${base}/api/stream/cmd?cmd=iso&q=$(querystring)`, tool_url: `${base}/tools/iso-calculator` },
        { command: '!series', endpoint: `${base}/api/stream/cmd?cmd=series&q=$(querystring)`, tool_url: `${base}/poker-series/guides` },
        { command: '!board', endpoint: `${base}/api/stream/cmd?cmd=board&q=$(querystring)`, tool_url: `${base}/tools/board-texture-analyzer` },
        { command: '!mratio', endpoint: `${base}/api/stream/cmd?cmd=mratio&q=$(querystring)`, tool_url: `${base}/tools/m-ratio-calculator` },
        { command: '!straddle', endpoint: `${base}/api/stream/cmd?cmd=straddle&q=$(querystring)`, tool_url: `${base}/tools/straddle-calculator` },
        { command: '!sat', endpoint: `${base}/api/stream/cmd?cmd=sat&q=$(querystring)`, tool_url: `${base}/tools/satellite-calculator` },
        { command: '!bbj', endpoint: `${base}/api/stream/cmd?cmd=bbj&q=$(querystring)`, tool_url: `${base}/tools/promo-ev-calculator` },
        { command: '!position', endpoint: `${base}/api/stream/cmd?cmd=position&q=$(querystring)`, tool_url: `${base}/learn/positions` },
        { command: '!math', endpoint: `${base}/api/stream/cmd?cmd=math&q=$(querystring)`, tool_url: `${base}/learn/poker-math` },
        { command: '!iq', endpoint: `${base}/api/stream/cmd?cmd=iq&q=$(querystring)`, tool_url: `${base}/tools/poker-iq-test` },
      ];

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                embed_portal_url: `${base}/tools/embeds`,
                badge_api_url: `${base}/api/seo/badge`,
                dataset_catalog_url: `${base}/api/datasets/catalog`,
                outreach_generator_url: `${base}/api/seo/outreach-generator`,
                streamer_chatbot_url: `${base}/api/stream/cmd`,
                streamer_commands_count: streamerCommands.length,
                streamer_commands: streamerCommands,
                glama_mcp_url: 'https://glama.ai/mcp/servers/Smarter-Poker/smarter-poker-mcp',
                glama_mcp_schema_url: 'https://glama.ai/mcp/servers/Smarter-Poker/smarter-poker-mcp/schema',
                zenodo_records: datasetCatalog.zenodo_records,
                swhids: datasetCatalog.swhids,
                research_json_feed_url: `${base}/api/feeds/research`,
                outreach_package: outreach,
                wikipedia_citation_targets: datasetCatalog.wikipedia_citation_targets,
                zenodo_metadata: datasetCatalog.zenodo_metadata,
                backlink_opportunities_summary: opportunities.counts,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'lookup_poker_rule': {
      const q = String(args?.query || '').trim().toLowerCase();
      if (!q) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  as_of: RULES_AS_OF,
                  rules_hub_url: `${base}/rules`,
                  markdown_hub_url: `${base}/rules.md`,
                  hand_rankings_url: `${base}/learn/poker-hand-rankings`,
                  total_rules: POKER_RULES.length,
                  rules: POKER_RULES.map((r) => ({
                    slug: r.slug,
                    title: r.title,
                    category: r.category,
                    tda_reference: r.tdaRef,
                    summary: r.summary,
                    url: `${base}/rules/${r.slug}`,
                    markdown_url: `${base}/rules/${r.slug}.md`,
                  })),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      const exact = getRuleBySlug(q);
      const matched =
        exact ||
        POKER_RULES.find(
          (r) =>
            r.slug.includes(q) ||
            r.title.toLowerCase().includes(q) ||
            r.summary.toLowerCase().includes(q) ||
            r.tdaRef.toLowerCase().includes(q)
        );

      if (!matched) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  error: `No poker rule matched "${args?.query}".`,
                  available_slugs: POKER_RULES.map((r) => r.slug),
                },
                null,
                2
              ),
            },
          ],
          isError: true,
        };
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                slug: matched.slug,
                title: matched.title,
                h1: matched.h1,
                category: matched.category,
                tda_reference: matched.tdaRef,
                summary: matched.summary,
                floor_ruling: matched.floorRuling,
                common_scenarios: matched.commonScenarios,
                faqs: matched.faqs,
                canonical_url: `${base}/rules/${matched.slug}`,
                markdown_url: `${base}/rules/${matched.slug}.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'lookup_game_variant': {
      const q = String(args?.variant || '').trim().toLowerCase();
      if (!q) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  as_of: GAMES_AS_OF,
                  games_hub_url: `${base}/games`,
                  markdown_hub_url: `${base}/games.md`,
                  total_variants: POKER_VARIANTS.length,
                  variants: POKER_VARIANTS.map((v) => ({
                    slug: v.slug,
                    name: v.name,
                    category: v.category,
                    hole_cards: v.holeCards,
                    board_cards: v.boardCards,
                    betting_structure: v.bettingStructure,
                    summary: v.summary,
                    url: `${base}/games/${v.slug}`,
                    markdown_url: `${base}/games/${v.slug}.md`,
                  })),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      const exact = getGameVariantBySlug(q);
      const matched =
        exact ||
        POKER_VARIANTS.find(
          (v) =>
            v.slug.includes(q) ||
            v.name.toLowerCase().includes(q) ||
            v.title.toLowerCase().includes(q)
        );

      if (!matched) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  error: `No poker game variant matched "${args?.variant}".`,
                  available_slugs: POKER_VARIANTS.map((v) => v.slug),
                },
                null,
                2
              ),
            },
          ],
          isError: true,
        };
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                slug: matched.slug,
                name: matched.name,
                title: matched.title,
                category: matched.category,
                hole_cards: matched.holeCards,
                board_cards: matched.boardCards,
                betting_structure: matched.bettingStructure,
                hand_ranking_system: matched.handRankingSystem,
                summary: matched.summary,
                rules_overview: matched.rulesOverview,
                starting_hand_strategy: matched.startingHandStrategy,
                key_differences_from_holdem: matched.keyDifferencesFromHoldem,
                faqs: matched.faqs,
                canonical_url: `${base}/games/${matched.slug}`,
                markdown_url: `${base}/games/${matched.slug}.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'get_regional_market_guide': {
      const q = String(args?.market || '').trim().toLowerCase();
      if (!q) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  as_of: MARKET_GUIDES_AS_OF,
                  guides_hub_url: `${base}/poker-rooms/guides`,
                  markdown_hub_url: `${base}/poker-rooms/guides.md`,
                  total_markets: POKER_MARKET_GUIDES.length,
                  markets: POKER_MARKET_GUIDES.map((m) => ({
                    slug: m.slug,
                    region_name: m.regionName,
                    state_code: m.stateCode,
                    active_rooms_estimate: m.activeRoomsEstimate,
                    typical_rake_model: m.typicalRakeModel,
                    signature_stakes: m.signatureStakes,
                    url: `${base}/poker-rooms/guides/${m.slug}`,
                    markdown_url: `${base}/poker-rooms/guides/${m.slug}.md`,
                  })),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      const matched = POKER_MARKET_GUIDES.find(
        (m) =>
          m.slug === q ||
          m.slug.includes(q) ||
          m.regionName.toLowerCase().includes(q) ||
          m.stateCode.toLowerCase() === q
      );

      if (!matched) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  error: `No regional poker market guide matched "${args?.market}".`,
                  available_slugs: POKER_MARKET_GUIDES.map((m) => m.slug),
                },
                null,
                2
              ),
            },
          ],
          isError: true,
        };
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                slug: matched.slug,
                region_name: matched.regionName,
                state_code: matched.stateCode,
                title: matched.title,
                summary: matched.summary,
                active_rooms_estimate: matched.activeRoomsEstimate,
                typical_rake_model: matched.typicalRakeModel,
                signature_stakes: matched.signatureStakes,
                peak_season_and_series: matched.peakSeasonAndSeries,
                top_venue_highlights: matched.topVenueHighlights,
                player_strategy_tips: matched.playerStrategyTips,
                faqs: matched.faqs,
                canonical_url: `${base}/poker-rooms/guides/${matched.slug}`,
                markdown_url: `${base}/poker-rooms/guides/${matched.slug}.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_plo_max_bet_and_rake': {
      // Pot-limit numbers from src/lib/poker/tools/plo-bet-calculator.mjs.
      const ploRaise = potLimitRaise({
        previousPot: parsePloAmount(args?.previous_pot, 1.5),
        lastBet: parsePloAmount(args?.facing_bet, 3.5),
        trailCalls: parsePloAmount(args?.trail_calls, 0),
        heroAlreadyIn: parsePloAmount(args?.hero_already_in, 0),
      });
      const prevPot = ploRaise.previousPot;
      const facingBet = ploRaise.lastBet;
      const trailCalls = ploRaise.trailCalls;
      const heroIn = ploRaise.heroAlreadyIn;
      const maxRaiseTotal = Number(ploRaise.maxRaiseTo.toFixed(2));
      const resultingPot = Number((prevPot + facingBet + trailCalls + ploRaise.maxRaiseTo).toFixed(2));

      // Rake: one source of truth, src/lib/poker/tools/rake-calculator.mjs.
      // The tool's own documented defaults (3 / 5 / 1) apply only when an
      // argument is missing; an explicit 0 stays 0.
      const rakeSpot = solveRakeSpot({
        ...args,
        big_blind_dollars: rakeNumberOr(args?.big_blind_dollars, 3),
        rake_cap_dollars: rakeNumberOr(args?.rake_cap_dollars, 5),
        promo_drop_dollars: rakeNumberOr(args?.promo_drop_dollars, 1),
      });
      const bbDollars = rakeSpot.inputs.bigBlind;
      const rakeCap = rakeSpot.inputs.rakeCap;
      const promoDrop = rakeSpot.inputs.promoDrop;
      const hourlyRakePaid = Number(rakeSpot.hourlyPotRake.toFixed(2));
      const rakeDragBb100 = Number(rakeSpot.potRakeBbPer100.toFixed(2));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                plo_max_bet_calculation: {
                  previous_pot: prevPot,
                  facing_bet: facingBet,
                  trail_calls: trailCalls,
                  hero_already_in: heroIn,
                  max_pot_raise_total: maxRaiseTotal,
                  resulting_pot_after_raise: resultingPot,
                  additional_chips_from_hero: Number(ploRaise.additionalChips.toFixed(2)),
                  pot_if_last_bettor_calls: Number(ploRaise.potIfLastBettorCalls.toFixed(2)),
                  dealer_formula: 'Max Raise Total = (3 * Facing Bet) + Trail Calls + Previous Pot. Previous Pot excludes the bet faced, its callers and the hero\'s own chips this street, so hero_already_in does not change the raise total.',
                  interactive_calculator_url: `${base}/tools/plo-bet-calculator`,
                },
                live_cash_rake_calculation: {
                  big_blind_dollars: bbDollars,
                  rake_cap_dollars: rakeCap,
                  promo_drop_dollars: promoDrop,
                  rake_percent: rakeSpot.inputs.rakePercent,
                  hands_per_hour: rakeSpot.inputs.handsPerHour,
                  raked_hand_share_percent: rakeSpot.inputs.rakedHandSharePct,
                  average_raked_pot_dollars: rakeSpot.inputs.avgRakedPot,
                  players_at_table: rakeSpot.inputs.players,
                  rake_per_raked_pot_dollars: Number(rakeSpot.rakePerRakedPot.toFixed(2)),
                  table_rake_per_hour_dollars: Number(rakeSpot.tableRakePerHour.toFixed(2)),
                  player_share_basis: rakeShareBasisLabel(rakeSpot),
                  estimated_hourly_rake_paid_dollars: hourlyRakePaid,
                  estimated_rake_drag_bb100: rakeDragBb100,
                  time_charge_hourly_dollars: Number(rakeSpot.hourlyTimeCharge.toFixed(2)),
                  time_charge_bb100: Number(rakeSpot.timeChargeBbPer100.toFixed(2)),
                  estimate_method: RAKE_MODEL_LINE,
                  not_modelled: RAKE_NOT_MODELLED_LINE,
                  interactive_calculator_url: `${base}/tools/rake-calculator`,
                },
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_tournament_chop': {
      const stacks = (Array.isArray(args?.stacks) ? args.stacks : [50000, 30000, 20000])
        .map(Number)
        .filter((n) => Number.isFinite(n) && n > 0);
      const payouts = (Array.isArray(args?.payouts) ? args.payouts : [5000, 3000, 2000])
        .map(Number)
        .filter((n) => Number.isFinite(n) && n > 0);
      const saveAmount = Math.max(Number(args?.saveAmount ?? args?.save_amount) || 0, 0);

      if (stacks.length < 2 || payouts.length === 0) {
        throw new Error('At least two stacks and one payout, all positive numbers, are required.');
      }

      // Shared chop module: the same ICM chop, chip chop and save deal as the
      // page. (The save figure here used to be a chip chop of the surplus
      // minus the save, a different deal from the page's.)
      const deal = solveChop({ stacks, payouts, save: saveAmount });
      const players = deal.players.map((pl) => {
        const icmChop = Number(pl.icmChop.toFixed(2));
        const chipChop = Number(pl.chipChop.toFixed(2));
        return {
          player: `Player ${pl.seat}`,
          chips: pl.stack,
          chip_share_percent: Number(pl.chipSharePct.toFixed(2)),
          icm_chop_dollars: icmChop,
          chip_chop_dollars: chipChop,
          save_amount_chop_dollars: Number(pl.saveChop.toFixed(2)),
          chip_vs_icm_delta_dollars: Number((chipChop - icmChop).toFixed(2)),
        };
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                total_chips: deal.totalChips,
                total_prize_pool: deal.totalPrizePool,
                save_amount_for_winner: deal.saveAmount,
                icm_method: deal.method,
                monte_carlo_trials: deal.trials,
                icm_method_note: deal.method === 'exact' ? CHOP_METHOD_LINE : `${deal.methodLabel}. Figures Can Differ From Exact ICM By A Few Percent.`,
                save_deal_definition: SAVE_DEAL_DEFINITION,
                players,
                citation_url: `${base}/tools/chop-calculator`,
                interactive_calculator_url: `${base}/tools/chop-calculator`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'simulate_poker_variance': {
      // Math: src/lib/poker/tools/variance-calculator.mjs. This tool's own
      // defaults (5 BB/100 over 50,000 hands) are kept.
      const solvedVariance = solveVariance({
        wr: args?.winrateBb100 ?? args?.winrate_bb100 ?? args?.wr ?? 5,
        sd: args?.stdDevBb100 ?? args?.std_dev_bb100 ?? args?.sd ?? 85,
        hands: args?.handsPlayed ?? args?.hands_played ?? args?.hands ?? 50000,
      });
      const winrate = solvedVariance.winrate;
      const stdDev = solvedVariance.stdDev;
      const handsPlayed = solvedVariance.hands;
      const exactEvBb = solvedVariance.evBb;
      const exactSdBb = solvedVariance.sdBb;
      const expectedBb = Number(exactEvBb.toFixed(2));
      const sampleStdDevBb = Number(exactSdBb.toFixed(2));
      const probLossPercent = Number(solvedVariance.probLossPct.toFixed(2));
      const minHands95Confidence = solvedVariance.minHands95;

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                winrate_bb100: winrate,
                std_dev_bb100: stdDev,
                hands_played: handsPlayed,
                expected_value_bb: expectedBb,
                expected_value_buyins_100bb: Number((expectedBb / 100).toFixed(2)),
                sample_std_dev_bb: sampleStdDevBb,
                confidence_intervals_bb: {
                  ci_68_percent: [
                    Number((exactEvBb - exactSdBb).toFixed(1)),
                    Number((exactEvBb + exactSdBb).toFixed(1)),
                  ],
                  ci_95_percent: [
                    Number(solvedVariance.ci95LowBb.toFixed(1)),
                    Number(solvedVariance.ci95HighBb.toFixed(1)),
                  ],
                  ci_99_7_percent: [
                    Number((exactEvBb - 3 * exactSdBb).toFixed(1)),
                    Number((exactEvBb + 3 * exactSdBb).toFixed(1)),
                  ],
                },
                probability_of_loss_percent: probLossPercent,
                min_hands_for_95pct_confidence: minHands95Confidence,
                citation_url: `${base}/tools/variance-calculator`,
                interactive_calculator_url: `${base}/tools/variance-calculator`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_draw_outs': {
      const outsSpot = solveOutsSpot({ outs: args?.outs, street: args?.street, pot: args?.pot, call: args?.call });
      const outs = outsSpot.outs;
      const street = outsSpot.street;
      const turnPct = Number((outsSpot.turnHit * 100).toFixed(2));
      const riverPct = Number((outsSpot.riverHit * 100).toFixed(2));
      const flopToRiverPct = Number((outsSpot.flopToRiver * 100).toFixed(2));
      const activeExactPct = street === 'turn' ? riverPct : flopToRiverPct;
      const ruleOf4And2Pct = outsSpot.rulePct;
      const ruleErrorPct = Number(outsSpot.ruleErrorPct.toFixed(2));
      const breakEvenOddsRatio = Number(outsSpot.oddsAgainst.toFixed(2));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                outs,
                street,
                exact_turn_percent: turnPct,
                exact_river_percent: riverPct,
                exact_flop_to_river_percent: flopToRiverPct,
                active_street_exact_percent: activeExactPct,
                rule_of_4_and_2_percent: ruleOf4And2Pct,
                rule_of_4_and_2_error_percent: ruleErrorPct,
                break_even_pot_odds_ratio: `${breakEvenOddsRatio} : 1`,
                next_card_percent: Number((outsSpot.nextCard * 100).toFixed(2)),
                note: 'A normal flop call buys one card: compare pot odds with next_card_percent. exact_flop_to_river_percent applies only to an all-in call on the flop.',
                citation_url: `${base}/tools/outs-calculator`,
                interactive_calculator_url: `${base}/tools/outs-calculator`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'lookup_hand_matchup': {
      const slug = String(args?.slug || '').trim();
      const handA = String(args?.handA || '').trim();
      const handB = String(args?.handB || '').trim();

      if (!slug && !handA && !handB) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  total_matchups: HAND_MATCHUPS.length,
                  matchups: HAND_MATCHUPS.map((m) => ({
                    slug: m.slug,
                    title: m.title,
                    handA: m.handA,
                    handB: m.handB,
                    winA_percent: m.handAWinPct,
                    winB_percent: m.handBWinPct,
                    tie_percent: m.tiePct,
                    handA_equity_percent: m.handAEquity,
                    handB_equity_percent: m.handBEquity,
                    category: m.category,
                    citation_url: `${base}${matchupPagePath(m.slug)}`,
                  })),
                  hub_url: `${base}/learn/matchups`,
                },
                null,
                2
              ),
            },
          ],
        };
      }

      const found = lookupHandMatchupData({ slug, handA, handB });
      if (!found && slug) {
        const seriesMatch = lookupSeriesGuideData(slug);
        if (seriesMatch) {
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    ...seriesMatch,
                    canonical_url: `${base}/poker-series/guides/${seriesMatch.slug}`,
                    citation_url: `${base}/poker-series/guides/${seriesMatch.slug}`,
                    markdown_url: `${base}/poker-series/guides/${seriesMatch.slug}.md`,
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }
      }
      const resolvedMatchup = found || formatCanonicalMatchup(HAND_MATCHUPS[0]) || CANONICAL_HAND_MATCHUPS_FALLBACK[0];
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                slug: resolvedMatchup.slug,
                title: resolvedMatchup.title,
                handA: resolvedMatchup.handA,
                handB: resolvedMatchup.handB,
                preflop_win_a_percent: resolvedMatchup.winA,
                preflop_win_b_percent: resolvedMatchup.winB,
                preflop_tie_percent: resolvedMatchup.tie,
                handA_equity_percent: resolvedMatchup.handAEquity,
                handB_equity_percent: resolvedMatchup.handBEquity,
                category: resolvedMatchup.category,
                summary: resolvedMatchup.summary,
                flop_texture_shifts: resolvedMatchup.flopShifts,
                ev_analysis: resolvedMatchup.evAnalysis,
                stack_off_ev_notes: resolvedMatchup.stackOffNotes,
                faqs: resolvedMatchup.faqs,
                citation_url: `${base}${matchupPagePath(resolvedMatchup.slug)}`,
                markdown_url: `${base}${matchupPagePath(resolvedMatchup.slug)}.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_poker_taxes_w2g': {
      // All arithmetic and every statutory figure (tax year 2026, single
      // filer; see the module's `unverified` list) come from src/lib/poker/tools/poker-tax-calculator.mjs. An explicit 0
      // is a value: estimatePokerTax only falls back when an input is absent.
      const taxArgs = {
        wins: args?.winning_sessions_dollars ?? args?.winningSessionsDollars ?? args?.gross_winnings ?? args?.wins,
        losses: args?.losing_sessions_dollars ?? args?.losingSessionsDollars ?? args?.gross_losses ?? args?.losses,
        expenses: args?.business_expenses_dollars ?? args?.businessExpensesDollars ?? args?.expenses,
        otherIncome: args?.other_taxable_income_dollars ?? args?.otherTaxableIncomeDollars ?? args?.income,
        tourneyNet: args?.single_tournament_net_profit_dollars ?? args?.singleTournamentNetProfitDollars ?? args?.tourney,
      };
      const filingStatus = normalizeTaxStatus(args?.filing_status ?? args?.filingStatus ?? args?.status);
      const active = estimatePokerTax({ ...taxArgs, status: filingStatus });
      const rec = estimatePokerTax({ ...taxArgs, status: 'recreational' });
      const pro = estimatePokerTax({ ...taxArgs, status: 'pro' });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                figures_are_illustrative: POKER_TAX_ILLUSTRATIVE_LINE,
                figures_need_source_verification: POKER_TAX_ILLUSTRATIVE_FIGURES.needsSourceVerification,
                unverified_figures: POKER_TAX_ILLUSTRATIVE_FIGURES.unverified,
                tax_year: POKER_TAX_ILLUSTRATIVE_FIGURES.taxYear,
                bracket_filing_status: POKER_TAX_ILLUSTRATIVE_FIGURES.filingStatus,
                figure_sources: POKER_TAX_ILLUSTRATIVE_FIGURES.source,
                method: POKER_TAX_MODEL_LINE,
                loss_deduction_rule: POKER_TAX_LOSS_RULE_LINE,
                loss_deductible_share_percent: active.lossDeductibleSharePct,
                filing_status: filingStatus,
                gross_winning_sessions_dollars: active.wins,
                gross_losing_sessions_dollars: active.losses,
                business_expenses_dollars: active.expenses,
                other_taxable_income_dollars: active.otherIncome,
                schedule_a_recreational: {
                  reportable_other_income_dollars: rec.wins,
                  itemized_loss_deduction_cap_dollars: rec.deductibleLossCap,
                  net_taxable_gambling_income_dollars: rec.netGamblingProfit,
                  self_employment_tax_dollars: 0,
                },
                schedule_c_professional: {
                  gross_receipts_dollars: pro.wins,
                  deductible_losses_and_expenses_cap_dollars: pro.deductibleLossCap,
                  net_schedule_c_profit_dollars: pro.netGamblingProfit,
                  self_employment_tax_15_3_pct_dollars: pro.seTaxEstimate,
                  self_employment_tax_rate_percent_used: pro.selfEmploymentTaxRatePct,
                },
                estimated_marginal_federal_bracket_percent: active.topBracketRatePct,
                effective_federal_rate_on_poker_profit_percent: Number(active.effectiveRateOnPokerPct.toFixed(2)),
                estimated_federal_income_tax_dollars: active.federalIncomeTaxOnPoker,
                estimated_total_federal_poker_tax_dollars: active.totalEstimatedFederalTax,
                form_w2g_check: {
                  single_tournament_net_profit_dollars: active.tourneyNet,
                  irs_w2g_threshold_dollars: active.w2gThresholdDollars,
                  threshold_is_unverified: active.w2gThresholdUnverified,
                  threshold_note: POKER_TAX_W2G_CONFIRM_LINE,
                  triggers_form_w2g: active.triggersW2G,
                  backup_withholding_24pct_if_no_tin_dollars: active.backupWithholdingIfNoTin,
                  backup_withholding_rate_percent_used: active.backupWithholdingRatePct,
                },
                canonical_url: `${base}/tools/poker-tax-calculator`,
                citation_url: `${base}/tools/poker-tax-calculator`,
                interactive_calculator_url: `${base}/tools/poker-tax-calculator`,
                markdown_url: `${base}/tools/poker-tax-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_staking_markup_split': {
      // Math: src/lib/poker/tools/staking-calculator.mjs. An estimated ROI of
      // 0 percent and gross cashes of $0 are real inputs and are kept.
      const solvedStaking = solveStaking(args || {});
      const money = (n) => Number(n.toFixed(2));
      const packageBuyIns = solvedStaking.packageDollars;
      const markup = solvedStaking.markup;
      const actionSoldPct = solvedStaking.soldPct;
      const investorSharePct = solvedStaking.sharePct;
      const grossCashes = solvedStaking.cashes;
      const estPlayerRoiPct = solvedStaking.roiPct;

      const packageTotalValueAtMarkup = money(solvedStaking.packageValueAtMarkup);
      const pricePerOnePercentAtPar = money(solvedStaking.costPerOnePctAtPar);
      const pricePerOnePercentAtMarkup = money(solvedStaking.costPerOnePctAtMarkup);
      const investorShareCost = money(solvedStaking.investorShareCost);
      const totalActionSoldCollected = money(solvedStaking.totalSoldActionCollected);
      const markupPremiumCollected = money(solvedStaking.markupPremiumCollected);
      const breakevenRoiPercent = money(solvedStaking.breakevenRoiPct);

      const investorGrossPayout = money(solvedStaking.singleInvestorPayout);
      const investorNetProfit = money(solvedStaking.singleInvestorNetProfit);
      const allInvestorsGrossPayout = money(solvedStaking.totalPayoutToAllInvestors);
      const horseRetainedCashes = money(solvedStaking.playerRetainedCashes);
      const horseTotalNetProfit = money(solvedStaking.playerTotalNetProfit);
      const investorExpectedEvDollars = money(solvedStaking.investorExpectedNetEv);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                package_buyins_dollars: packageBuyIns,
                markup,
                package_total_value_at_markup_dollars: packageTotalValueAtMarkup,
                price_per_1_percent_par_dollars: pricePerOnePercentAtPar,
                price_per_1_percent_markup_dollars: pricePerOnePercentAtMarkup,
                action_sold_percent: actionSoldPct,
                total_action_collected_from_investors_dollars: totalActionSoldCollected,
                markup_premium_collected_by_horse_dollars: markupPremiumCollected,
                investor_share_percent: investorSharePct,
                investor_share_cost_dollars: investorShareCost,
                breakeven_player_roi_required_percent: breakevenRoiPercent,
                estimated_player_roi_percent: estPlayerRoiPct,
                investor_expected_ev_at_target_roi_dollars: investorExpectedEvDollars,
                settlement_breakdown: {
                  gross_cashes_dollars: grossCashes,
                  investor_gross_payout_dollars: investorGrossPayout,
                  investor_net_profit_dollars: investorNetProfit,
                  all_investors_total_payout_dollars: allInvestorsGrossPayout,
                  horse_retained_cashes_dollars: horseRetainedCashes,
                  horse_total_net_profit_including_markup_dollars: horseTotalNetProfit,
                },
                canonical_url: `${base}/tools/staking-calculator`,
                citation_url: `${base}/tools/staking-calculator`,
                interactive_calculator_url: `${base}/tools/staking-calculator`,
                markdown_url: `${base}/tools/staking-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_preflop_isolation_raise': {
      // position wins when given; out_of_position (boolean) is the alias.
      const oopFlag = args?.out_of_position;
      const positionArg =
        args?.position !== undefined && args?.position !== null && String(args.position).trim() !== ''
          ? args.position
          : oopFlag === true || String(oopFlag).toLowerCase() === 'true'
            ? 'OOP'
            : 'IP';
      const iso = isoSizing({
        limpers: args?.limpers,
        pos: positionArg,
        env: String(args?.environment || 'online').toLowerCase() === 'live' ? 'live' : 'online',
        stackBb: args?.effective_stack_bb ?? args?.stack,
        bb: args?.big_blind_dollars ?? args?.bb,
      });
      const limpers = iso.limpers;
      const position = iso.pos;
      const environment = iso.env;
      const effectiveStackBb = iso.stackBb;
      const bbDollars = iso.bb;
      const baseOpenBb = iso.baseBb;
      const oopTaxBb = iso.oopBb;
      const optimalIsoRaiseBb = Number(iso.isoBb.toFixed(1));
      const optimalIsoRaiseDollars = Number(iso.isoDollars.toFixed(2));
      const headsUpFlopPotBb = Number(iso.flopPotBb.toFixed(1));
      const headsUpFlopPotDollars = Number(iso.flopPotDollars.toFixed(2));
      const remainingEffectiveStackBb = iso.remainingStackBb;
      const effectiveSpr = Number(iso.spr.toFixed(2));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                limpers,
                position,
                environment,
                base_open_bb: baseOpenBb,
                limper_tax_bb: iso.limperBb,
                oop_tax_bb: oopTaxBb,
                deep_stack_add_bb: iso.deepBb,
                formula: ISO_RULE_TEXT,
                sizing_basis: 'Standard sizing rule (a convention, not solver output)',
                formula_applied: iso.formulaText,
                standard_rule_iso_raise_bb: optimalIsoRaiseBb,
                // optimal_* keys are kept as aliases for existing callers.
                optimal_iso_raise_bb: optimalIsoRaiseBb,
                optimal_iso_raise_dollars: optimalIsoRaiseDollars,
                projected_heads_up_flop_pot_bb: headsUpFlopPotBb,
                projected_heads_up_flop_pot_dollars: headsUpFlopPotDollars,
                effective_stack_bb: effectiveStackBb,
                remaining_effective_stack_bb: remainingEffectiveStackBb,
                effective_flop_spr: effectiveSpr,
                method: ISO_MODEL_LINE,
                recommended_range_tier: iso.rangeGuideline,
                canonical_url: `${base}/tools/iso-calculator`,
                citation_url: `${base}/tools/iso-calculator`,
                interactive_calculator_url: `${base}/tools/iso-calculator`,
                markdown_url: `${base}/tools/iso-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_home_game_chip_set': {
      // Tubes, labels and the case split come from src/lib/poker/tools/home-game-kit.mjs,
      // the same module the calculator page and its Markdown twin use.
      const format = String(args?.format || 'cash').toLowerCase() === 'tournament' ? 'tournament' : 'cash';
      const requestedSet = Number(args?.chip_set_size ?? args?.set);
      const kit = computeHomeGameKit({
        players: args?.players,
        format,
        preset: args?.preset,
        set: HOME_KIT_CHIP_SET_SIZES.includes(requestedSet) ? requestedSet : undefined,
      });
      const players = kit.players;
      const selectedPreset = kit.preset;

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                players,
                format: selectedPreset.format,
                preset_label: selectedPreset.label,
                starting_stack_value: selectedPreset.stackValue,
                starting_stack_formula: homeKitChipTubeFormula(selectedPreset),
                starting_chips_per_player: kit.chipsPerPlayer,
                total_starting_chips_issued: kit.totalIssued,
                total_physical_chips_required_with_reserves: kit.suggestion.chipsNeededWithReserve,
                reserve_rule: 'Rule Of Thumb: Starting Chips Plus A 25% Bank Reserve',
                recommended_chip_case_size: kit.suggestion.caseSize,
                recommended_case_covers_reserve: kit.suggestion.coversReserve,
                chip_case_size_used: kit.setSize,
                fits_chip_case: kit.fits,
                chip_case_shortfall_chips: kit.shortfallChips,
                max_players_supported_by_case: kit.maxPlayersSupported,
                denomination_tubes: kit.rows.map((r) => ({
                  color: r.colorName,
                  denomination: r.denomination,
                  unit_value: r.unit,
                  chips_per_player: r.tubeQty,
                  value_per_player: r.subValue,
                  total_starting_chips_for_table: r.issuedTotal,
                  chips_of_this_color_in_case: r.setCount,
                  recommended_bank_reserve_chips: r.bankCount,
                })),
                canonical_url: `${base}/tools/home-game-kit`,
                citation_url: `${base}/tools/home-game-kit`,
                interactive_calculator_url: `${base}/tools/home-game-kit`,
                markdown_url: `${base}/tools/home-game-kit.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'get_poker_series_strategy_guide': {
      const rawSlug = String(args?.slug || args?.series || '').trim().toLowerCase();

      if (!rawSlug) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  total_series_guides: SERIES_GUIDES.length,
                  first_time_live_guide_url: `${base}/poker-rooms/first-time-guide`,
                  series_guides_hub_url: `${base}/poker-series/guides`,
                  guides: SERIES_GUIDES.map((g) => ({
                    slug: g.slug,
                    name: g.name,
                    short_name: g.shortName,
                    host_venue: g.hostVenue,
                    city_state: g.cityState,
                    typical_months: g.typicalMonths,
                    buy_in_range: g.buyInRange,
                    main_event_buy_in: g.mainEventBuyIn,
                    blind_structure_rating: g.blindStructureRating,
                    canonical_url: `${base}/poker-series/guides/${g.slug}`,
                    markdown_url: `${base}/poker-series/guides/${g.slug}.md`,
                  })),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      if (rawSlug === 'first-time-guide' || rawSlug === 'first-time' || rawSlug === 'etiquette') {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  slug: 'first-time-guide',
                  title: 'First-Time Casino Live Poker Room Etiquette, Tipping & Check-In Guide',
                  check_in_steps: [
                    '1. Obtain Casino Player Rewards Card at main desk with government photo ID.',
                    '2. Check in at the Poker Room Brush Podium for your target stake ($1/$2 or $1/$3 NLH).',
                    '3. Purchase 100 BB in $5 red chips at the cage or table.',
                    '4. Take assigned seat, stack chips in 20-chip columns, and hand players card to dealer.',
                    '5. Wait for the Big Blind to reach your seat naturally before posting.',
                    '6. Rack chips in 100-chip plastic racks and cash out at the cage whenever ready.',
                  ],
                  etiquette_rules: [
                    'Single Oversized Chip Rule (TDA Rule 44): Tossing one large chip without saying "Raise" is strictly a call.',
                    'Verbal Declarations Binding (TDA Rule 40): Spoken actions in turn bind you immediately.',
                    'No String Betting: Announce raise amount first or push all chips in one continuous forward motion.',
                    'Big Chips Visible: Keep $25 green and $100 black chips visible in front or on top of stacks.',
                    'Show Both Cards at Showdown: Both hole cards must be tabled face up to claim a contested pot.',
                  ],
                  tipping_benchmark: '$1 per standard contested pot won ($2-$3 on large multi-street pots over $100).',
                  canonical_url: `${base}/poker-rooms/first-time-guide`,
                  citation_url: `${base}/poker-rooms/first-time-guide`,
                  markdown_url: `${base}/poker-rooms/first-time-guide.md`,
                },
                null,
                2
              ),
            },
          ],
        };
      }

      const found = lookupSeriesGuideData(rawSlug) || SERIES_GUIDES[0];
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ...found,
                canonical_url: `${base}/poker-series/guides/${found.slug}`,
                citation_url: `${base}/poker-series/guides/${found.slug}`,
                markdown_url: `${base}/poker-series/guides/${found.slug}.md`,
                series_guides_hub_url: `${base}/poker-series/guides`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'analyze_flop_board_texture': {
      const rawFlop = String(args?.flop || args?.board || 'As,Kh,7d').trim();
      const potType = ['srp', '3bet', '4bet'].includes(String(args?.pot_type || '').toLowerCase())
        ? String(args.pot_type).toLowerCase()
        : 'srp';
      const textureScenario = args?.scenario
        ? String(args.scenario).toUpperCase()
        : potType === 'srp'
          ? 'BTN_VS_BB_SRP'
          : 'CO_VS_BTN_3BP';
      const texture = analyzeFlop(rawFlop, textureScenario);
      if (!texture.valid) throw new Error(texture.error);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                flop_cards: texture.flopString.match(/../g),
                pot_type: potType.toUpperCase(),
                scenario: texture.scenario,
                suit_texture: texture.suitTexture,
                board_pairing: texture.pairTexture,
                connectedness: texture.dynamicRating,
                connectedness_percent_of_holdings: texture.connectedness,
                strong_draw_or_made_straight_flush_percent_of_holdings: texture.drawDensity,
                flush_draw_percent_of_holdings: texture.flushDrawPct,
                strong_straight_draw_percent_of_holdings: texture.strongStraightDrawPct,
                holdings_enumerated: texture.holdings,
                high_rank: texture.highCardRank,
                straight_possible_on_flop: texture.straightPossible,
                board_class: texture.boardClassName,
                range_advantage: texture.rangeAdvantage,
                nut_advantage: texture.nutAdvantage,
                cbet_guideline_label: BOARD_TEXTURE_GUIDELINE_LABEL,
                cbet_guideline: guidelineLine(texture),
                cbet_guideline_check_percent: texture.checkPct,
                cbet_guideline_small_bet_percent: texture.smallBetPct,
                cbet_guideline_big_bet_percent: texture.bigBetPct,
                cbet_guideline_total_bet_percent: texture.totalBetPct,
                check_frequency_percent: texture.checkPct,
                cbet_guideline_basis: BOARD_TEXTURE_GUIDELINE_BASIS,
                canonical_url: `${base}/tools/board-texture-analyzer`,
                citation_url: `${base}/tools/board-texture-analyzer`,
                interactive_calculator_url: `${base}/tools/board-texture-analyzer`,
                markdown_url: `${base}/tools/board-texture-analyzer.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_tournament_m_ratio': {
      // Shared M-ratio module: one formula and one zone boundary rule (a
      // boundary value belongs to the higher zone) on every surface.
      const hasAverage = [args?.average_stack, args?.avg_stack].some((v) => Number(v) > 0);
      const solvedM = solveMRatio({
        stack: Number(args?.stack) > 0 ? args.stack : 25000,
        sb: Number(args?.small_blind ?? args?.sb) > 0 ? (args?.small_blind ?? args?.sb) : 500,
        bb: Number(args?.big_blind ?? args?.bb) > 0 ? (args?.big_blind ?? args?.bb) : 1000,
        ante: args?.ante_total ?? args?.ante,
        players: args?.players_at_table ?? args?.players,
        avgStack: hasAverage ? (args?.average_stack ?? args?.avg_stack) : undefined,
        handsPerHour: Number(args?.hands_per_hour) > 0 ? args.hands_per_hour : 30,
      });
      const stack = solvedM.stack;
      const sb = solvedM.sb;
      const bb = solvedM.bb;
      const anteTotal = solvedM.ante;
      const players = solvedM.players;
      // No average stack given means no Q-ratio: it is not guessed.
      const avgStack = hasAverage ? solvedM.avgStack : null;
      const orbitCost = Number(solvedM.orbitCost.toFixed(2));
      const stackBb = Number(solvedM.stackBb.toFixed(2));
      const mRatio = Number(solvedM.mRatio.toFixed(2));
      const effectiveMRatio = Number(solvedM.effectiveM.toFixed(2));
      const qRatio = hasAverage ? Number(solvedM.qRatio.toFixed(2)) : null;
      const orbitsRemaining = mRatio;
      const handsBeforeBlindingOut = Math.round(solvedM.handsBeforeBlindOut);
      const minutesBeforeBlindingOut = Math.round(solvedM.minutesBeforeBlindOut);

      const zoneWords = {
        green: ['Green Zone (Effective M 20 And Above): Full Post-Flop Maneuverability', 'All pre-flop and post-flop plays available; standard 2.2x-2.5x open-raises.'],
        yellow: ['Yellow Zone (Effective M 10 To Under 20): Aggressive Pre-Flop Pressure', 'Tighten speculative multi-street hands; attack medium stacks capped on bubbles.'],
        orange: ['Orange Zone (Effective M 6 To Under 10): Re-Steal & Stop-And-Go Mode', 'Avoid speculative cold-calls; prioritize 3-bet all-in re-steals and open-shoves.'],
        red: ['Red Zone (Effective M 1 To Under 6): Strict Push/Fold Mode', 'Exclusively all-in or fold pre-flop; maximize first-in fold equity.'],
        dead: ['Dead Zone (Effective M Under 1): Mandatory Immediate All-In', 'Critically short; any two playable cards must be pushed before blinds consume stack.'],
      };
      const [zone, strategyGuidance] = zoneWords[solvedM.zone.id];

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                stack,
                small_blind: sb,
                big_blind: bb,
                ante_total: anteTotal,
                players_at_table: players,
                stack_in_big_blinds: stackBb,
                orbit_cost: orbitCost,
                harrington_m_ratio: mRatio,
                effective_m_ratio: effectiveMRatio,
                average_stack: avgStack,
                q_ratio: qRatio,
                harrington_zone: zone,
                strategy_guidance: strategyGuidance,
                method: M_RATIO_METHOD_LINE,
                orbits_remaining: orbitsRemaining,
                estimated_hands_until_blinded_out: handsBeforeBlindingOut,
                estimated_minutes_until_blinded_out: minutesBeforeBlindingOut,
                canonical_url: `${base}/tools/m-ratio-calculator`,
                citation_url: `${base}/tools/m-ratio-calculator`,
                interactive_calculator_url: `${base}/tools/m-ratio-calculator`,
                markdown_url: `${base}/tools/m-ratio-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_cash_session_plan': {
      // All arithmetic is src/lib/poker/tools/session-planner.mjs (the page's module).
      const num = (v, fallback) => (v === undefined || v === null || String(v).trim() === '' || !Number.isFinite(Number(v)) ? fallback : Number(v));
      const bbDollars = Math.max(0.25, num(args?.big_blind_dollars ?? args?.bb, 5));
      const winrateBb100 = num(args?.winrate_bb100, 8);
      const handsPerHour = Math.max(15, num(args?.hands_per_hour, 28));
      const compsPerHour = Math.max(0, num(args?.comps_per_hour_dollars, 2.0));
      const expensesPerHour = Math.max(0, num(args?.expenses_per_hour_dollars, 3.0));
      const hoursPerMonth = Math.max(1, num(args?.hours_per_month, 80));
      const stdDevBb100 = Math.max(20, num(args?.std_dev_bb100, 75));
      const wrBbHrInput = num(args?.winrate_bb_per_hour, null);
      const wrBbHr = wrBbHrInput === null ? (winrateBb100 / 100) * handsPerHour : wrBbHrInput;

      // One-hour "session" so the per-hour expense input maps straight onto the module.
      const plan = sessionPlan({
        bb: bbDollars,
        buyInBb: num(args?.buy_in_bb, 100),
        wrBbHr,
        hrs: 1,
        comp: compsPerHour,
        exp: expensesPerHour,
        annualHours: hoursPerMonth * 12,
      });
      const rorBb = riskOfRuinBankrollBb({ wrBb100: winrateBb100, sdBb100: stdDevBb100, risk: 0.05 });
      const rorBuyIns = rorBb === null ? null : Math.ceil(rorBb / plan.buyInBb);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                big_blind_dollars: bbDollars,
                standard_buyin_100bb_dollars: Math.round(bbDollars * 100),
                buy_in_bb: plan.buyInBb,
                winrate_bb100: winrateBb100,
                hands_per_hour: handsPerHour,
                winrate_bb_per_hour: Number(plan.wrBbHr.toFixed(2)),
                gross_hourly_dollars: Number(plan.grossHourly.toFixed(2)),
                comps_per_hour_dollars: compsPerHour,
                expenses_per_hour_dollars: expensesPerHour,
                net_hourly_dollars: Number(plan.netHourly.toFixed(2)),
                net_hourly_bb: Number((plan.netHourly / bbDollars).toFixed(2)),
                hours_per_month: hoursPerMonth,
                projected_monthly_net_dollars: Math.round(plan.monthlyNet),
                projected_annual_net_dollars: Math.round(plan.annualNet),
                recommended_session_stop_loss_buyins: plan.stopLossBuyIns,
                recommended_session_stop_loss_dollars: Math.round(plan.stopLossDollars),
                stop_loss_basis: SESSION_STOP_LOSS_RULE.text,
                five_percent_ror_bankroll_bb: rorBb === null ? null : Math.ceil(rorBb),
                five_percent_ror_bankroll_buyins: rorBuyIns,
                five_percent_ror_bankroll_dollars: rorBuyIns === null ? null : Math.round(rorBuyIns * plan.buyInDollars),
                five_percent_ror_basis:
                  rorBb === null
                    ? 'No Finite Bankroll Reaches A 5% Risk Of Ruin At A Zero Or Negative Win Rate'
                    : 'Standard Formula: sd^2 / (2 x winrate) x ln(20), Both Per 100 Hands, Rounded Up To Whole Buy-Ins',
                rule_of_thumb_bankroll_dollars: { low: plan.minBankroll, high: plan.proBankroll, basis: SESSION_BANKROLL_RULE.text },
                method: SESSION_METHOD_LINE,
                canonical_url: `${base}/tools/session-planner`,
                citation_url: `${base}/tools/session-planner`,
                interactive_calculator_url: `${base}/tools/session-planner`,
                markdown_url: `${base}/tools/session-planner.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_straddle_bomb_pot_ev': {
      // One source of truth: src/lib/poker/tools/straddle-calculator.mjs.
      // `blinds`, `bomb_ante` and `bomb_players` are accepted as aliases.
      const straddleNum = (v, fallback) => {
        const n = v === undefined || v === null || v === '' ? NaN : Number(v);
        return Number.isFinite(n) ? n : fallback;
      };
      const hasBlindsText = typeof args?.blinds === 'string' && args.blinds.includes('/');
      const sbArg = straddleNum(args?.small_blind, null);
      const bbArg = straddleNum(args?.big_blind, null);
      const bbForDefaults = bbArg !== null && bbArg > 0 ? bbArg : hasBlindsText ? Number(args.blinds.replace(/\$/g, '').split('/')[1]) || 3 : 3;
      const spot = solveStraddleSpot({
        blinds: hasBlindsText ? args.blinds : undefined,
        sb: sbArg !== null && sbArg > 0 ? sbArg : hasBlindsText ? undefined : 1,
        bb: bbArg !== null && bbArg > 0 ? bbArg : hasBlindsText ? undefined : 3,
        straddle: args?.straddle_amount,
        straddleType: args?.straddle_type || 'utg',
        stack: straddleNum(args?.effective_stack_dollars, bbForDefaults * 100),
        limpers: args?.limpers_in_pot,
        raiseMultiple: args?.steal_raise_multiple,
        raiser: args?.steal_raiser,
        bombAnte: straddleNum(args?.bomb_pot_ante_dollars ?? args?.bomb_ante, bbForDefaults * 5),
        bombPlayers: args?.players ?? args?.bomb_players,
        boards: Number(args?.boards) === 1 ? 1 : 2,
        bombFormat: Number(args?.boards) === 1 ? 'SINGLE_NLH' : 'DOUBLE_NLH',
      });
      const sb = spot.inputs.sb;
      const bb = spot.inputs.bb;
      const straddle = spot.inputs.straddle;
      const straddleType = { UTG_2X: 'utg', MISSISSIPPI_BTN: 'button', SLEEPER: 'sleeper' }[spot.inputs.straddleType];
      const effectiveStackDollars = spot.inputs.stack;
      const bombPotAnte = spot.inputs.bombAnte;
      const players = spot.inputs.bombPlayers;
      const boards = spot.boards;
      const round = (v, d) => (v === null || v === undefined ? null : Number(v.toFixed(d)));

      const normalStackBb = round(spot.unstraddledBbs, 1);
      const straddledEffectiveBlinds = round(spot.straddledBbs, 1);
      const stackReductionPct = round(spot.stackReductionFraction * 100, 1);
      const deadMoneyStraddlePot = round(spot.deadMoney, 2);
      const requiredStealFoldEquityPct = round(spot.breakevenStealPct, 1);

      const bombPotDeadMoneyDollars = round(spot.bombPool, 2);
      const bombPotDeadMoneyBb = round(spot.bombPool / bb, 1);
      const bombPotFlopSpr = round(spot.bombSpr, 2);
      const halfPotBetDollars = Math.min(spot.bombStackBehind, spot.bombPool * 0.5);
      const halfPotEquity = spot.bombPool > 0 && halfPotBetDollars > 0 ? callEquityFraction(spot.bombPool, halfPotBetDollars, halfPotBetDollars) : null;
      const requiredFlopCallEquityPct = halfPotEquity === null ? null : round(halfPotEquity * 100, 1);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                small_blind_dollars: sb,
                big_blind_dollars: bb,
                straddle_amount_dollars: straddle,
                straddle_type: straddleType,
                effective_stack_dollars: effectiveStackDollars,
                unstraddled_stack_bb: normalStackBb,
                straddled_effective_stack_blinds: straddledEffectiveBlinds,
                effective_stack_reduction_percent: stackReductionPct,
                dead_money_in_straddled_pot_dollars: deadMoneyStraddlePot,
                required_steal_fold_equity_percent: requiredStealFoldEquityPct,
                steal_line: stealLineLabel(spot),
                steal_risk_dollars: round(spot.risk, 2),
                steal_raise_total_dollars: round(spot.raiseTotal, 2),
                same_raise_by_player_with_nothing_posted_fold_equity_percent: round(spot.breakevenStealOtherRaiserPct, 1),
                method: STRADDLE_MODEL_LINE,
                not_modelled: STRADDLE_NOT_MODELLED_LINE,
                straddle_positional_note:
                  straddleType === 'button'
                    ? 'Mississippi Button Straddle acts last pre-flop (when blinds act first) and retains full IP advantage across all post-flop streets.'
                    : 'UTG Straddle pays 2BB out of position and is -EV in isolation unless inducing table-wide VPIP loosening.',
                bomb_pot_analysis: {
                  players,
                  boards,
                  ante_per_player_dollars: bombPotAnte,
                  total_dead_money_pot_dollars: bombPotDeadMoneyDollars,
                  total_dead_money_pot_bb: bombPotDeadMoneyBb,
                  flop_spr: bombPotFlopSpr,
                  required_equity_to_call_half_pot_percent: requiredFlopCallEquityPct,
                  required_equity_to_call_pot_sized_bet_percent: round(spot.bombPotBetCallEquityPct, 1),
                  double_board_strategy:
                    boards === 2
                      ? 'Never stack off holding a lock on only one board without redraws on the second board; otherwise best-case outcome is a 0-EV quarter/chop.'
                      : 'Single-board multiway bomb pot rewards nutted sets, straights, and nut flush draws.',
                },
                canonical_url: `${base}/tools/straddle-calculator`,
                citation_url: `${base}/tools/straddle-calculator`,
                interactive_calculator_url: `${base}/tools/straddle-calculator`,
                markdown_url: `${base}/tools/straddle-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'format_poker_hand_history': {
      const stakes = String(args?.stakes || '$2/$5 NLH Live 9-Max').trim();
      const effectiveStackBb = Math.max(5, Number(args?.effective_stack_bb ?? 100));
      const heroPos = String(args?.hero_position || 'BTN').toUpperCase();
      const villainPos = String(args?.villain_position || 'BB').toUpperCase();
      const heroCards = String(args?.hero_cards || 'AsKs').trim();
      const preflopAction = String(args?.preflop_action || `${villainPos} opens 3BB, Hero (${heroPos}) 3-bets to 9BB, ${villainPos} calls.`).trim();
      const flopBoard = String(args?.flop_board || 'Kh 9s 4d').trim();
      const flopPotBb = Math.max(2, Number(args?.flop_pot_bb ?? 19.5));
      const flopAction = String(args?.flop_action || `${villainPos} checks, Hero bets 6.5BB (33% pot), ${villainPos} calls.`).trim();
      const turnCard = String(args?.turn_card || '2c').trim();
      const turnAction = String(args?.turn_action || `${villainPos} checks, Hero bets 22BB, ${villainPos} calls.`).trim();
      const riverCard = String(args?.river_card || 'Jd').trim();
      const riverAction = String(args?.river_action || `${villainPos} checks, Hero moves all-in.`).trim();

      const preflopInvestedEach = Number(((flopPotBb - 1.5) / 2).toFixed(1));
      const remainingFlopStackBb = Math.max(0, Number((effectiveStackBb - Math.max(preflopInvestedEach, 3)).toFixed(1)));
      const flopSpr = Number((remainingFlopStackBb / flopPotBb).toFixed(2));

      const redditMarkdown = [
        `**Game:** ${stakes} (${effectiveStackBb} BB Effective)`,
        `**Hero (${heroPos}):** \`[${heroCards}]\``,
        `**Main Villain:** ${villainPos}`,
        '',
        `**Pre-Flop:** (1.5 BB)`,
        `${preflopAction}`,
        '',
        `**Flop:** \`[${flopBoard}]\` (${flopPotBb} BB | SPR: ${flopSpr})`,
        `${flopAction}`,
        '',
        `**Turn:** \`[${flopBoard} ${turnCard}]\``,
        `${turnAction}`,
        '',
        `**River:** \`[${flopBoard} ${turnCard} ${riverCard}]\``,
        `${riverAction}`,
        '',
        `*Formatted via [Smarter.Poker Hand History Converter](${base}/tools/hand-converter)*`,
      ].join('\n');

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                stakes,
                effective_stack_bb: effectiveStackBb,
                hero_position: heroPos,
                villain_position: villainPos,
                hero_cards: heroCards,
                flop_pot_bb: flopPotBb,
                flop_spr: flopSpr,
                reddit_discord_markdown: redditMarkdown,
                canonical_url: `${base}/tools/hand-converter`,
                citation_url: `${base}/tools/hand-converter`,
                interactive_calculator_url: `${base}/tools/hand-converter`,
                markdown_url: `${base}/tools/hand-converter.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_satellite_bubble_factor': {
      const seatsAwarded = Math.max(1, Math.round(Number(args?.seats_awarded) || 10));
      const seatValueDollars = Math.max(100, Number(args?.seat_package_value_dollars) || 10000);
      const listed = parseSatelliteStackList(Array.isArray(args?.all_stacks) ? args.all_stacks : []).slice(0, SATELLITE_ICM_MAX_EXPLICIT_STACKS);

      let spot;
      if (listed.length >= 2) {
        const villainStack = Number(args?.villain_stack);
        const villainIndex = Number.isFinite(villainStack) ? listed.findIndex((s, i) => i > 0 && s === Math.round(villainStack)) : -1;
        spot = solveSatelliteSpot({ seats: seatsAwarded, stacks: listed, heroIndex: 0, villainIndex, seatValue: seatValueDollars });
      } else {
        const playersRemaining = Math.max(seatsAwarded + 1, Math.round(Number(args?.players_remaining) || 12));
        const totalChips = Math.max(1000, Number(args?.total_chips_in_play) || playersRemaining * 35000);
        const heroStack = Math.max(100, Number(args?.hero_stack) || Math.round(totalChips / playersRemaining));
        spot = solveSatelliteSpot({ seats: seatsAwarded, playersRemaining, totalChips, heroStack, seatValue: seatValueDollars });
      }
      const bubbleFactorText = formatSatelliteBubbleFactor(spot.bubbleFactor);
      const foldEvenPocketAces = !spot.premiumsThatClearVsRandomHand.includes('AA');

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                model: 'Malmuth-Harville ICM, enumerated exactly (no sampling)',
                stack_basis: spot.basis === 'every-stack'
                  ? 'every remaining stack supplied; exact for this table'
                  : 'only the hero stack supplied; every opponent assumed to hold an equal share of the other chips',
                not_modelled: 'blinds and antes, position, future hands, skill',
                players_remaining: spot.playersRemaining,
                seats_awarded: seatsAwarded,
                spots_from_seats: spot.spotsFromSeats,
                total_chips_in_play: Math.round(spot.totalChips),
                average_stack: Math.round(spot.totalChips / spot.playersRemaining),
                hero_stack: Math.round(spot.heroStack),
                par_seat_stack: Math.round(spot.targetSeatStack),
                seat_win_probability_percent: spot.seatProbabilityPct,
                satellite_equity_dollars: spot.seatEquityDollars,
                all_in_villain_stack: Math.round(spot.villainStack),
                seat_probability_if_call_wins_percent: Math.round(spot.seatProbabilityIfCallWins * 1000) / 10,
                seat_probability_if_call_loses_percent: Math.round(spot.seatProbabilityIfCallLoses * 1000) / 10,
                satellite_bubble_factor: bubbleFactorText === null ? null : Number(bubbleFactorText),
                required_all_in_calling_equity_percent: spot.requiredEquityPct,
                premiums_that_clear_vs_random_hand: spot.premiumsThatClearVsRandomHand,
                fold_even_pocket_aces_recommended: foldEvenPocketAces,
                strategy_verdict: satellitePremiumRuling(spot),
                canonical_url: `${base}/tools/satellite-calculator`,
                citation_url: `${base}/tools/satellite-calculator`,
                interactive_calculator_url: `${base}/tools/satellite-calculator`,
                markdown_url: `${base}/tools/satellite-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_bad_beat_jackpot_ev': {
      // One formula and one qualifier table for every surface:
      // src/lib/poker/tools/promo-ev-calculator.mjs.
      const qualifierKey = String(args?.qualifier || 'aces-full-of-tens').toLowerCase();
      const r = solvePromoEv({
        pool: args?.jackpot_pool_dollars ?? args?.jackpot_pool ?? args?.pool,
        tier: resolveBbjTierId(qualifierKey) || 'ACES_FULL_TENS',
        drop: args?.promo_drop_dollars ?? args?.promo_drop ?? 1,
        tablePct: args?.table_share_percent ?? 25,
        loserPct: args?.loser_share_percent ?? 40,
        winnerPct: args?.winner_share_percent ?? 20,
        roomPct: args?.room_share_percent ?? 0,
        players: args?.players_at_table,
        highHand: args?.high_hand_prize_dollars,
        tables: args?.active_tables_in_room ?? 15,
        handsPerHour: args?.hands_per_hour,
        dropFrequencyPct: args?.drop_frequency_percent,
        oneInHands: args?.observed_one_in_hands,
      });
      const netBbjOnlyPerHand = r.bbjEvPerHand - r.dropCostPerHand;

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                jackpot_pool_dollars: r.pool,
                qualifier: qualifierKey,
                qualifier_tier_id: r.tierId,
                qualifier_description: r.tierLabel,
                estimated_hands_per_jackpot_hit: Math.round(r.oneInHands),
                qualifier_odds_basis: r.usesRoomRate ? 'Room Rate Supplied By The Caller' : PROMO_EV_ODDS_LABEL,
                method: PROMO_EV_MODEL_LINE,
                payout_shares_scaled_to_100_percent: r.sharesScaled,
                seat_share_of_pool_percent: Number(r.seatSharePct.toFixed(2)),
                loser_payout_dollars: Math.round(r.loserPayout),
                winner_payout_dollars: Math.round(r.winnerPayout),
                table_share_per_other_player_dollars: Math.round(r.tableSeatPayout),
                gross_bbj_ev_per_hand_dollars: Number(r.bbjEvPerHand.toFixed(4)),
                player_promo_drop_cost_per_hand_dollars: Number(r.dropCostPerHand.toFixed(4)),
                net_bbj_ev_per_hand_dollars: Number(netBbjOnlyPerHand.toFixed(4)),
                net_bbj_ev_per_hour_28_hands_dollars: Number((netBbjOnlyPerHand * 28).toFixed(2)),
                high_hand_ev_per_hand_dollars: Number(r.highHandEvPerHand.toFixed(4)),
                net_promo_ev_per_hand_dollars: Number(r.netEvPerHand.toFixed(4)),
                hands_per_hour: r.handsPerHour,
                net_promo_ev_per_hour_dollars: Number(r.netEvPerHour.toFixed(2)),
                breakeven_jackpot_pool_dollars: r.breakevenPool === null ? null : Math.round(r.breakevenPool),
                is_plus_ev_jackpot: r.isPlusEv,
                high_hand_hourly_ev_per_seat_dollars: Number(r.highHandEvPerHour.toFixed(2)),
                canonical_url: `${base}/tools/promo-ev-calculator`,
                citation_url: `${base}/tools/promo-ev-calculator`,
                interactive_calculator_url: `${base}/tools/promo-ev-calculator`,
                markdown_url: `${base}/tools/promo-ev-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'resolve_holdem_showdown_winner': {
      // hand_a / hand_b are the documented keys; player1_cards / player2_cards
      // and p1 / p2 are accepted as aliases (they used to be ignored silently).
      const showdown = resolveHoldemShowdown({
        board: args?.board ?? args?.board_cards ?? 'AdKh9c9s2d',
        hands: [
          args?.hand_a ?? args?.player1_cards ?? args?.player_a ?? args?.p1 ?? 'AsKd',
          args?.hand_b ?? args?.player2_cards ?? args?.player_b ?? args?.p2 ?? 'AcJc',
        ],
      });
      const shortCard = (label) => label.replace('10', 'T');
      if (!showdown.valid) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  error: showdown.error,
                  duplicate_cards: showdown.duplicates || [],
                  showdown_result: 'Not Evaluated',
                  canonical_url: `${base}/tools/who-wins-calculator`,
                  citation_url: `${base}/tools/who-wins-calculator`,
                  interactive_calculator_url: `${base}/tools/who-wins-calculator`,
                  markdown_url: `${base}/tools/who-wins-calculator.md`,
                },
                null,
                2
              ),
            },
          ],
        };
      }
      const [bestA, bestB] = showdown.players;
      const outcome = showdown.isSplit ? 'Split Pot (Exact 5-Card Tie)' : showdown.winner === 0 ? 'Player A Wins' : 'Player B Wins';

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                board: showdown.boardLabels.map(shortCard),
                player_a: {
                  hole_cards: bestA.holeLabels.map(shortCard),
                  best_5_card_hand: bestA.best5Labels.map(shortCard),
                  hand_rank_description: bestA.categoryName,
                },
                player_b: {
                  hole_cards: bestB.holeLabels.map(shortCard),
                  best_5_card_hand: bestB.best5Labels.map(shortCard),
                  hand_rank_description: bestB.categoryName,
                },
                showdown_result: outcome,
                rule_note: 'In Texas Hold\'em, only the best 5 cards out of 7 count; a 6th card never breaks a tie.',
                canonical_url: `${base}/tools/who-wins-calculator`,
                citation_url: `${base}/tools/who-wins-calculator`,
                interactive_calculator_url: `${base}/tools/who-wins-calculator`,
                markdown_url: `${base}/tools/who-wins-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'get_poker_position_strategy': {
      const positionsCatalog = [
        { slug: 'utg', name: 'Under the Gun (UTG)', table: '9-Max / 6-Max Early', rfi_pct: 10.5, three_bet_pct: 3.2, cold_call_pct: 0.0, expected_winrate_bb100: 11.5, core_strategy: 'Tightest linear opening range at the table (77+, ATs+, KTs+, QJs, AQo+); zero cold-calling range.' },
        { slug: 'utg-1', name: 'Under the Gun +1 (UTG+1)', table: '9-Max Early', rfi_pct: 12.2, three_bet_pct: 3.8, cold_call_pct: 0.0, expected_winrate_bb100: 12.8, core_strategy: 'Adds suited connectors (T9s, 98s) and suited broadways; 3-bet-or-fold against UTG opens.' },
        { slug: 'mp', name: 'Middle Position (MP)', table: '9-Max Middle', rfi_pct: 14.8, three_bet_pct: 4.5, cold_call_pct: 1.5, expected_winrate_bb100: 14.5, core_strategy: 'Expands to all pocket pairs (22+) and suited Ace-rag wheel cards (A5s-A2s).' },
        { slug: 'lj', name: 'Lojack (LJ / 6-Max UTG)', table: '6-Max First In / 9-Max MP2', rfi_pct: 17.5, three_bet_pct: 5.4, cold_call_pct: 2.0, expected_winrate_bb100: 17.2, core_strategy: 'First position in 6-Max; opens 17.5% of hands (22+, A2s+, K9s+, Q9s+, J9s+, T8s+, 98s-65s, ATo+, KJo+).' },
        { slug: 'hj', name: 'Hijack (HJ)', table: '6-Max / 9-Max Late-Middle', rfi_pct: 21.5, three_bet_pct: 6.8, cold_call_pct: 3.2, expected_winrate_bb100: 21.0, core_strategy: 'Inflection seat where stealing blinds accelerates; opens suited Kings (K7s+) and offsuit broadways.' },
        { slug: 'co', name: 'Cutoff (CO)', table: '6-Max / 9-Max Late', rfi_pct: 27.8, three_bet_pct: 8.9, cold_call_pct: 4.5, expected_winrate_bb100: 28.4, core_strategy: 'Second-most profitable seat; opens 27.8% and aggressively 3-bets HJ/LJ opens to buy the Button.' },
        { slug: 'btn', name: 'Button (BTN / Dealer)', table: '6-Max / 9-Max Dealer', rfi_pct: 44.5, three_bet_pct: 11.4, cold_call_pct: 8.5, expected_winrate_bb100: 42.0, core_strategy: 'Most profitable seat in poker (+42 BB/100); acts last on Flop, Turn, and River; opens 44.5% of hands.' },
        { slug: 'sb', name: 'Small Blind (SB)', table: 'Blinds (Out of Position)', rfi_pct: 41.0, three_bet_pct: 12.5, cold_call_pct: 0.0, expected_winrate_bb100: -14.5, core_strategy: 'Play strict 3-Bet-or-Fold vs open raises in raked games; when folded to SB, mix 3BB raise and BvB limp.' },
        { slug: 'bb', name: 'Big Blind (BB)', table: 'Blinds (Closing Pre-Flop Action)', rfi_pct: 0.0, three_bet_pct: 10.8, cold_call_pct: 38.5, expected_winrate_bb100: -26.0, core_strategy: 'Starts at -100 BB/100 by posting 1BB; defends wide (38.5%+ vs BTN 2.5x open) due to closing action and pot odds.' },
      ];

      const rawPos = String(args?.position || args?.pos || '').trim().toLowerCase();
      if (!rawPos) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  total_positions: positionsCatalog.length,
                  positions_hub_url: `${base}/learn/positions`,
                  markdown_hub_url: `${base}/learn/positions.md`,
                  positions: positionsCatalog.map((p) => ({
                    ...p,
                    canonical_url: `${base}/learn/positions/${p.slug}`,
                    markdown_url: `${base}/learn/positions/${p.slug}.md`,
                  })),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      const aliasMap = {
        utg1: 'utg-1',
        'utg+1': 'utg-1',
        lojack: 'lj',
        hijack: 'hj',
        cutoff: 'co',
        button: 'btn',
        dealer: 'btn',
        'small-blind': 'sb',
        'big-blind': 'bb',
      };
      const targetSlug = aliasMap[rawPos] || rawPos;
      const matched = positionsCatalog.find((p) => p.slug === targetSlug) || positionsCatalog[6];

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ...matched,
                canonical_url: `${base}/learn/positions/${matched.slug}`,
                citation_url: `${base}/learn/positions/${matched.slug}`,
                markdown_url: `${base}/learn/positions/${matched.slug}.md`,
                positions_hub_url: `${base}/learn/positions`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'get_us_state_poker_guide': {
      const statesCatalog = [
        { slug: 'nevada', code: 'NV', name: 'Nevada', legal_status: 'Commercial Casinos & Real-Money Online Poker (WSOP.com MSIGA)', min_age: 21, state_tax_rate_pct: 0.0, typical_rake: '10% up to $5 max ($1-$2 BBJ drop)', top_cities: ['Las Vegas', 'Reno', 'Lake Tahoe', 'Henderson'], rooms_count: 62 },
        { slug: 'texas', code: 'TX', name: 'Texas', legal_status: 'Private Social Membership Poker Clubs (Zero Pot Rake; Hourly Seat Rental)', min_age: 18, state_tax_rate_pct: 0.0, typical_rake: '$0 Pot Rake ($12-$15/hr Seat Time + Membership)', top_cities: ['Austin', 'Houston', 'Dallas', 'San Antonio'], rooms_count: 68 },
        { slug: 'california', code: 'CA', name: 'California', legal_status: 'Licensed Commercial Cardrooms & Tribal Casinos', min_age: 21, state_tax_rate_pct: 9.3, typical_rake: '$5-$7 Fixed Drop Per Hand (No-Flop-No-Drop)', top_cities: ['Los Angeles (Commerce/Gardena)', 'San Jose', 'San Diego', 'Lincoln'], rooms_count: 88 },
        { slug: 'florida', code: 'FL', name: 'Florida', legal_status: 'Seminole Tribal Casinos & Pari-Mutuel Cardrooms', min_age: 18, state_tax_rate_pct: 0.0, typical_rake: '10% up to $5-$6 max ($2 Promo Drop)', top_cities: ['Hollywood', 'Tampa', 'Miami', 'Jacksonville', 'Pompano Beach'], rooms_count: 34 },
        { slug: 'new-jersey', code: 'NJ', name: 'New Jersey', legal_status: 'Atlantic City Casinos & Regulated Real-Money Online Poker (MSIGA)', min_age: 21, state_tax_rate_pct: 3.0, typical_rake: '10% up to $5 max (Time rake at $2/$5+)', top_cities: ['Atlantic City'], rooms_count: 4 },
        { slug: 'pennsylvania', code: 'PA', name: 'Pennsylvania', legal_status: 'Commercial Casinos & Regulated Real-Money Online Poker', min_age: 21, state_tax_rate_pct: 3.07, typical_rake: '10% up to $5-$6 max ($2 Promo Drop)', top_cities: ['Philadelphia', 'Bensalem', 'Pittsburgh', 'Bethlehem'], rooms_count: 14 },
        { slug: 'michigan', code: 'MI', name: 'Michigan', legal_status: 'Commercial/Tribal Casinos & Regulated Real-Money Online Poker (MSIGA)', min_age: 21, state_tax_rate_pct: 4.25, typical_rake: '10% up to $6 max ($2 Promo Drop)', top_cities: ['Detroit', 'Battle Creek', 'Mount Pleasant'], rooms_count: 12 },
        { slug: 'arizona', code: 'AZ', name: 'Arizona', legal_status: 'Compact Tribal Casino Poker Rooms', min_age: 21, state_tax_rate_pct: 2.5, typical_rake: '10% up to $5 max ($2 Promo Drop)', top_cities: ['Scottsdale', 'Phoenix', 'Tucson'], rooms_count: 9 },
        { slug: 'colorado', code: 'CO', name: 'Colorado', legal_status: 'Commercial Mountain Casino Towns (Unlimited Stakes Since Amendment 77)', min_age: 21, state_tax_rate_pct: 4.4, typical_rake: '10% up to $5-$6 max', top_cities: ['Black Hawk', 'Central City', 'Cripple Creek'], rooms_count: 6 },
        { slug: 'maryland', code: 'MD', name: 'Maryland', legal_status: 'Commercial Resort Casinos', min_age: 21, state_tax_rate_pct: 5.75, typical_rake: '10% up to $6 max ($2 Promo Drop)', top_cities: ['Hanover (Arundel Mills)', 'Oxon Hill (National Harbor)', 'Baltimore'], rooms_count: 5 },
        { slug: 'oklahoma', code: 'OK', name: 'Oklahoma', legal_status: 'Tribal Resort Mega-Casinos', min_age: 18, state_tax_rate_pct: 4.75, typical_rake: '10% up to $5-$6 max', top_cities: ['Durant', 'Thackerville', 'Tulsa'], rooms_count: 14 },
        { slug: 'louisiana', code: 'LA', name: 'Louisiana', legal_status: 'Land-Based, Riverboat & Racino Poker Rooms', min_age: 21, state_tax_rate_pct: 4.25, typical_rake: '10% up to $6 max', top_cities: ['New Orleans', 'Lake Charles', 'Baton Rouge', 'Shreveport'], rooms_count: 9 },
        { slug: 'oregon', code: 'OR', name: 'Oregon', legal_status: 'Social Fee-Model Poker Clubs ($15-$20 Door Fee, Zero Pot Rake) & Tribal Casinos', min_age: 21, state_tax_rate_pct: 9.0, typical_rake: '$0 Pot Rake at Portland Social Clubs ($15-$20 Daily Door Fee)', top_cities: ['Portland', 'Eugene', 'Bend', 'Pendleton'], rooms_count: 16 },
        { slug: 'illinois', code: 'IL', name: 'Illinois', legal_status: 'Commercial Casinos & Charitable Rockford/Chicago Poker Events', min_age: 21, state_tax_rate_pct: 4.95, typical_rake: '10% up to $6 max', top_cities: ['Des Plaines', 'Elgin', 'East St. Louis'], rooms_count: 8 },
        { slug: 'washington', code: 'WA', name: 'Washington', legal_status: 'Tribal Casinos & Licensed House-Banked Cardrooms', min_age: 18, state_tax_rate_pct: 0.0, typical_rake: '10% up to $5-$6 max ($300-$500 State Spread-Limit in Non-Tribal Rooms)', top_cities: ['Seattle / Tukwila', 'Tacoma', 'Spokane'], rooms_count: 22 },
      ];

      const rawState = String(args?.state || '').trim().toLowerCase();
      if (!rawState) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  total_states_covered: statesCatalog.length,
                  states_hub_url: `${base}/poker-rooms/states`,
                  markdown_hub_url: `${base}/poker-rooms/states.md`,
                  states: statesCatalog.map((s) => ({
                    ...s,
                    canonical_url: `${base}/poker-rooms/states/${s.slug}`,
                    markdown_url: `${base}/poker-rooms/states/${s.slug}.md`,
                  })),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      const matched =
        statesCatalog.find(
          (s) =>
            s.slug === rawState ||
            s.code.toLowerCase() === rawState ||
            s.name.toLowerCase() === rawState ||
            s.slug.includes(rawState)
        ) || statesCatalog[0];

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ...matched,
                canonical_url: `${base}/poker-rooms/states/${matched.slug}`,
                citation_url: `${base}/poker-rooms/states/${matched.slug}`,
                markdown_url: `${base}/poker-rooms/states/${matched.slug}.md`,
                states_hub_url: `${base}/poker-rooms/states`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_plo_wrap_outs': {
      const wrapTypeRaw = String(args?.wrap_type || args?.outs || '13').toLowerCase();
      const wrapOutsMatch = wrapTypeRaw.match(/\d+/);
      const flushDrawType = String(args?.flush_draw || (args?.has_flush_draw ? 'single' : 'none')).toLowerCase();
      const ploAnswer = ploWrapAnswer({
        outs: wrapOutsMatch ? Number(wrapOutsMatch[0]) : 13,
        flushDraw: flushDrawType === 'fd' || flushDrawType === 'ds' || flushDrawType === 'double' ? 'single' : flushDrawType,
        variant: args?.variant,
      });
      const pct1 = (p) => Number((p * 100).toFixed(1));
      const ex = ploAnswer.example;
      const fx = ploAnswer.flushExample;

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                variant: ploAnswer.variant,
                wrap_label: ex ? ex.label : `${ploAnswer.wrapOuts}-Out Omaha Draw`,
                straight_wrap_outs: ploAnswer.wrapOuts,
                nut_straight_outs: ex ? ex.nutOuts : null,
                non_nut_dirty_outs: ex ? ex.dirtyOuts : null,
                enumerated_example: ex
                  ? { hand_and_flop: ex.exampleHand, outs: ex.totalOuts, nut_outs: ex.nutOuts, out_cards: ex.outCards, nut_out_cards: ex.nutOutCards }
                  : null,
                flush_redraw_type: flushDrawType,
                extra_clean_flush_outs: ploAnswer.hasFlush ? ploAnswer.upperBoundOuts - ploAnswer.wrapOuts : 0,
                extra_flush_outs_is_upper_bound: ploAnswer.hasFlush,
                total_unique_outs: ploAnswer.upperBoundOuts,
                turn_completion_percent: pct1(ploAnswer.upperBoundHit.turn),
                river_completion_percent: pct1(ploAnswer.upperBoundHit.river),
                flop_to_river_completion_percent: pct1(ploAnswer.upperBoundHit.flopToRiver),
                nut_only_flop_to_river_percent: ex ? pct1(ex.nutOuts ? 1 - ((45 - ex.nutOuts) / 45) * ((44 - ex.nutOuts) / 44) : 0) : null,
                example_exact_flop_equity_percent: ex ? pct1(ex.equityVsHand) : fx ? pct1(fx.equityVsHand) : null,
                example_equity_measured_against: ex ? `${ex.vsLabel} (${ex.vsHand})` : fx ? `${fx.vsLabel} (${fx.vsHand}), Hero ${fx.exampleHand}, ${fx.totalOuts} Enumerated Outs` : null,
                is_favorite_vs_bare_top_set: ex ? ex.equityVsHand > 0.5 : fx ? fx.equityVsHand > 0.5 : null,
                method_note:
                  'Completion percentages are exact hypergeometric HIT probabilities for the stated out count, not equity. Example out counts are enumerated over all 45 turn cards and example equity over all 820 runouts. A flop can hold only one flush draw; its outs overlap straight outs, so a flush redraw is reported as an upper bound of 9 extra outs unless the cards are given.',
                strategy_note: 'Hit probability overstates equity when outs are not the nuts or the opponent holds a redraw; compare with the enumerated example equity.',
                canonical_url: `${base}/tools/plo-outs-calculator`,
                citation_url: `${base}/tools/plo-outs-calculator`,
                interactive_calculator_url: `${base}/tools/plo-outs-calculator`,
                markdown_url: `${base}/tools/plo-outs-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_late_reg_icm_ev': {
      // Exact Malmuth-Harville ICM against equal opponent stacks, from the
      // same module as /tools/late-reg-calculator. Zero is a value: only a
      // missing or non-numeric argument falls back to its default.
      const lateRegNum = (value, fallback) => {
        if (value === undefined || value === null || String(value).trim() === '') return fallback;
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
      };
      const startingStackBb = Math.max(1, lateRegNum(args?.starting_stack_bb, 200));
      const fieldEliminatedPct = Math.max(0, Math.min(100, lateRegNum(args?.field_eliminated_percent, 42)));
      const explicitPayouts = Array.isArray(args?.payouts) ? args.payouts : undefined;
      // paid_spots_percent overrides the preset only when the caller sent it.
      const usesPaidSpots = !explicitPayouts && !args?.payout_structure && lateRegNum(args?.paid_spots_percent, null) !== null;
      const paidSpotsPct = Math.max(0.1, Math.min(100, lateRegNum(args?.paid_spots_percent, 15)));
      const lateRegSpot = solveLateRegSpot({
        buyIn: lateRegNum(args?.buy_in_dollars ?? args?.buyin, 1000),
        rakePct: lateRegNum(args?.rake_percent, 10),
        entries: lateRegNum(args?.total_entries ?? args?.entries, 400),
        remPct: 100 - fieldEliminatedPct,
        bb: lateRegNum(args?.late_entry_stack_bb ?? args?.entry_bb, 20),
        payout: args?.payout_structure,
        paidPct: usesPaidSpots ? paidSpotsPct : undefined,
        payouts: explicitPayouts,
      });
      const buyInDollars = lateRegSpot.buyIn;
      const rakePercent = lateRegSpot.rakePct;
      const lateEntryStackBb = lateRegSpot.bb;
      const netPoolPerEntry = Number(lateRegSpot.level1StackValue.toFixed(2));
      const icmAppreciationMultiplier = Number(lateRegSpot.icmMultiplier.toFixed(4));
      const level1StartingEquityDollars = netPoolPerEntry;
      const lateEntryInstantIcmDollars = Number(lateRegSpot.icmEntryValue.toFixed(2));
      const netDollarGainVsBuyin = Number((lateEntryInstantIcmDollars - buyInDollars).toFixed(2));
      const instantRoiBoostPercent = Number((((lateEntryInstantIcmDollars - buyInDollars) / buyInDollars) * 100).toFixed(2));
      const breakevenSkillRoiRequiredPct = Number((lateRegSpot.breakEvenEdgeLateRegPct ?? 0).toFixed(2));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                buy_in_dollars: buyInDollars,
                rake_percent: rakePercent,
                net_prize_pool_contribution_dollars: netPoolPerEntry,
                level_1_starting_stack_bb: startingStackBb,
                late_reg_entry_stack_bb: lateEntryStackBb,
                field_eliminated_percent: fieldEliminatedPct,
                paid_spots_percent: Number(((lateRegSpot.placesPaid / lateRegSpot.entries) * 100).toFixed(2)),
                total_entries: lateRegSpot.entries,
                players_remaining: lateRegSpot.playersRemaining,
                places_paid: lateRegSpot.placesPaid,
                prize_pool_dollars: Number(lateRegSpot.prizePool.toFixed(2)),
                payout_structure: lateRegSpot.payoutLabel,
                opponent_stack_in_starting_stacks: Number(lateRegSpot.opponentStackStarts.toFixed(4)),
                probability_of_cashing_percent: Number(lateRegSpot.cashProbabilityPct.toFixed(2)),
                method: 'exact_malmuth_harville_icm_equal_opponent_stacks',
                model_note: LATE_REG_MODEL_LINE,
                icm_chip_appreciation_multiplier: icmAppreciationMultiplier,
                level_1_entry_equity_dollars: level1StartingEquityDollars,
                late_reg_instant_icm_equity_dollars: lateEntryInstantIcmDollars,
                net_dollar_delta_vs_full_buyin: netDollarGainVsBuyin,
                instant_icm_roi_delta_percent: instantRoiBoostPercent,
                required_post_entry_skill_roi_to_breakeven_percent: breakevenSkillRoiRequiredPct,
                is_plus_ev_before_a_single_hand: lateEntryInstantIcmDollars > buyInDollars,
                canonical_url: `${base}/tools/late-reg-calculator`,
                citation_url: `${base}/tools/late-reg-calculator`,
                interactive_calculator_url: `${base}/tools/late-reg-calculator`,
                markdown_url: `${base}/tools/late-reg-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_winrate_confidence_interval': {
      // Math: src/lib/poker/tools/winrate-confidence-calculator.mjs. Bounds
      // come from the unrounded standard error with z = 1.036 / 1.96 / 2.576,
      // the same as the page.
      const solvedConfidence = solveWinrateConfidence({
        mode: 'bb100',
        wr: args?.observed_winrate_bb100 ?? args?.winrate_bb100 ?? args?.wr ?? 5,
        sd: args?.std_dev_bb100 ?? args?.sd ?? 85,
        hands: args?.hands_sample ?? args?.hands ?? 50000,
      });
      const round2 = (n) => Number(n.toFixed(2));
      const observedWr = solvedConfidence.winrate;
      const stdDevBb100 = solvedConfidence.stdDev;
      const handsSample = solvedConfidence.hands;
      const standardErrorBb100 = round2(solvedConfidence.standardError);
      const ci70Low = round2(solvedConfidence.ci70.low);
      const ci70High = round2(solvedConfidence.ci70.high);
      const ci95Low = round2(solvedConfidence.ci95.low);
      const ci95High = round2(solvedConfidence.ci95.high);
      const ci99Low = round2(solvedConfidence.ci99.low);
      const ci99High = round2(solvedConfidence.ci99.high);
      const probTrueLoserPct = round2(solvedConfidence.probTrueLosingPct);
      const handsRequiredFor95ConfidenceWinner = solvedConfidence.handsToExcludeZero;

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                observed_winrate_bb100: observedWr,
                std_dev_bb100: stdDevBb100,
                hands_sample: handsSample,
                standard_error_bb100: standardErrorBb100,
                confidence_interval_70_bb100: [ci70Low, ci70High],
                confidence_interval_95_bb100: [ci95Low, ci95High],
                confidence_interval_99_bb100: [ci99Low, ci99High],
                probability_of_true_loss_or_downswing_percent: probTrueLoserPct,
                hands_required_for_95_percent_proof_of_winning: handsRequiredFor95ConfidenceWinner,
                canonical_url: `${base}/tools/winrate-confidence-calculator`,
                citation_url: `${base}/tools/winrate-confidence-calculator`,
                interactive_calculator_url: `${base}/tools/winrate-confidence-calculator`,
                markdown_url: `${base}/tools/winrate-confidence-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_poker_trip_budget': {
      // All arithmetic is src/lib/poker/tools/poker-trip-planner.mjs (the page's module).
      // Zero is a value: a drive-in trip is flight_dollars 0, a free room is hotel 0.
      const num = (v, fallback) => (v === undefined || v === null || String(v).trim() === '' || !Number.isFinite(Number(v)) ? fallback : Number(v));
      const trip = tripBudget({
        days: Math.max(1, Math.round(num(args?.nights ?? args?.days, 5))),
        flight: num(args?.flight_dollars, 450),
        hotel: num(args?.hotel_per_night_dollars, 190),
        food: num(args?.food_per_day_dollars, 85),
        transport: num(args?.ground_transport_dollars, 150),
        buyins: num(args?.planned_buyins_dollars ?? args?.buyins, 5000),
        bullets: num(args?.bullets_multiplier, 1),
        roi: num(args?.expected_roi_percent, 22),
        chrs: num(args?.cash_hours_per_day, 0),
        crate: num(args?.cash_hourly_dollars, 0),
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                nights: trip.days,
                flight_dollars: trip.flight,
                hotel_per_night_dollars: trip.hotel,
                food_per_day_dollars: trip.food,
                ground_transport_dollars: trip.transport,
                total_travel_overhead_dollars: Math.round(trip.overhead),
                planned_tournament_or_cash_buyins_dollars: trip.buyins,
                bullets_multiplier: trip.bullets,
                total_action_dollars: Math.round(trip.totalAction),
                effective_expense_overhead_rake_percent: trip.expenseRakePct === null ? null : Number(trip.expenseRakePct.toFixed(2)),
                expense_rake_denominator: TRIP_RAKE_LABEL,
                expected_pre_expense_roi_percent: trip.roi,
                gross_expected_profit_dollars: Math.round(trip.totalGrossEv),
                net_trip_ev_after_expenses_dollars: Math.round(trip.netProfit),
                breakeven_gross_winnings_required_dollars: Math.round(trip.breakEven),
                is_trip_profitable_ev: trip.netProfit > 0,
                method: TRIP_METHOD_LINE,
                canonical_url: `${base}/tools/poker-trip-planner`,
                citation_url: `${base}/tools/poker-trip-planner`,
                interactive_calculator_url: `${base}/tools/poker-trip-planner`,
                markdown_url: `${base}/tools/poker-trip-planner.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_geometric_bet_sizing': {
      // Numbers from src/lib/poker/tools/geometric-bet-calculator.mjs.
      const geoStreets = Math.max(1, Math.min(3, Math.round(parsePloAmount(args?.streets, 3)) || 3));
      const geoSolved = solveGeometric({
        pot: Math.max(GEOMETRIC_MIN_POT, parsePloAmount(args?.pot_size ?? args?.pot, 100)),
        stack: parsePloAmount(args?.effective_stack ?? args?.stack, 300),
        streets: geoStreets,
        mode: `${geoStreets}e`,
      });
      const potSize = geoSolved.pot;
      const effectiveStack = geoSolved.stack;
      const streets = geoSolved.streets;
      const spr = Number(geoSolved.spr.toFixed(2));
      const geoPercentOfPot = Number((geoSolved.fraction * 100).toFixed(1));
      const streetLabels = streets === 3 ? ['Flop', 'Turn', 'River'] : streets === 2 ? ['Turn', 'River'] : ['River'];
      const streetBreakdown = geoSolved.rows.map((row, i) => ({
        street: streetLabels[i],
        pot_before_bet: Number(row.potBefore.toFixed(2)),
        geometric_bet_amount: Number(row.bet.toFixed(2)),
        geometric_bet_percent_of_pot: geoPercentOfPot,
        pot_after_call: Number(row.potAfterCall.toFixed(2)),
        remaining_stack: Number(row.remainingStack.toFixed(2)),
        defender_mdf_percent: Number((geoSolved.mdf * 100).toFixed(1)),
        optimal_polarized_bluff_frequency_percent: Number((geoSolved.bluffShare * 100).toFixed(1)),
        break_even_fold_frequency_alpha_percent: Number((geoSolved.alpha * 100).toFixed(1)),
      }));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                pot_size: potSize,
                effective_stack: effectiveStack,
                stack_to_pot_ratio_spr: spr,
                streets_remaining: streets,
                geometric_notation: `${streets}e`,
                geometric_bet_percent_of_pot: geoPercentOfPot,
                street_by_street_plan: streetBreakdown,
                canonical_url: `${base}/tools/geometric-bet-calculator`,
                citation_url: `${base}/tools/geometric-bet-calculator`,
                interactive_calculator_url: `${base}/tools/geometric-bet-calculator`,
                markdown_url: `${base}/tools/geometric-bet-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'score_live_table_selection': {
      // ONE rule-of-thumb estimate for every surface:
      // src/lib/poker/tools/table-selection-calculator.mjs. The retired
      // 0-100 score and "winrate multiplier" were a second, different formula.
      const num = (v, fallback) => (v === undefined || v === null || String(v).trim() === '' || !Number.isFinite(Number(v)) ? fallback : Number(v));
      const hasDetail = args?.straddle_frequency_percent !== undefined || args?.bomb_pots_per_orbit !== undefined;
      const coarseActive = Boolean(args?.straddle_or_bomb_pot_active ?? true);
      const est = tableEstimate({
        bb: Math.max(0.01, num(args?.big_blind_dollars, 5)),
        recs: num(args?.vpip_whales_count ?? args?.whales, 3),
        depth: num(args?.avg_stack_bb ?? args?.stack_bb, 150),
        straddle: hasDetail ? num(args?.straddle_frequency_percent, 0) : coarseActive ? 50 : 0,
        bomb: hasDetail ? num(args?.bomb_pots_per_orbit, 0) : 0,
        rake: num(args?.rake_cap_dollars ?? args?.rake_cap, 5),
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                vpip_whales_count: est.recs,
                average_table_stack_bb: est.depth,
                big_blind_dollars: est.bb,
                rake_cap_dollars: est.rake,
                rake_cap_in_bb: Number((est.rake / est.bb).toFixed(2)),
                straddle_or_bomb_pot_active: est.straddle > 0 || est.bomb > 0,
                straddle_frequency_percent_used: est.straddle,
                bomb_pots_per_orbit_used: est.bomb,
                result_type: 'Rule-Of-Thumb Estimate',
                rule_of_thumb_estimate_bb_per_hour: Number(est.netBbHr.toFixed(1)),
                rule_of_thumb_estimate_dollars_per_hour: Math.round(est.netDollarsHr),
                estimate_before_rake_bb_per_hour: Number(est.grossBbHr.toFixed(1)),
                assumed_rake_bb_per_hour: Number(est.rakeBbHr.toFixed(1)),
                table_grade: est.tierLabel,
                table_tier_letter: est.tierLetter,
                rule: TABLE_RULE_TEXT,
                tier_cutoffs: TABLE_TIER_TEXT,
                method: TABLE_METHOD_LINE,
                canonical_url: `${base}/tools/table-selection-calculator`,
                citation_url: `${base}/tools/table-selection-calculator`,
                interactive_calculator_url: `${base}/tools/table-selection-calculator`,
                markdown_url: `${base}/tools/table-selection-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_mtt_session_abi_plan': {
      // All arithmetic is src/lib/poker/tools/mtt-grind-planner.mjs (the page's module).
      // ITM is used as given (0 to 100), never derived from ROI.
      const num = (v, fallback) => (v === undefined || v === null || String(v).trim() === '' || !Number.isFinite(Number(v)) ? fallback : Number(v));
      const expectedBulletsPerMtt = Math.max(1, num(args?.expected_bullets_per_mtt, 1.25));
      const plan = mttGrindPlan({
        mtts: num(args?.tournaments_count ?? args?.tournaments, 12),
        abi: num(args?.average_buy_in_dollars ?? args?.abi, 55),
        bullets: (expectedBulletsPerMtt - 1) * 100,
        field: num(args?.average_field_size, undefined),
        roi: num(args?.expected_roi_percent, 25),
        itm: num(args?.itm_rate_percent, 18),
        br: Math.max(100, num(args?.bankroll_dollars, 12000)),
      });
      const bankrollInAbiUnits = Math.round(plan.bankrollInAbis);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                tournaments_scheduled: plan.mtts,
                average_buy_in_abi_dollars: plan.abi,
                expected_bullets_per_mtt: expectedBulletsPerMtt,
                total_projected_entries: Number((plan.mtts * expectedBulletsPerMtt).toFixed(1)),
                total_session_exposure_dollars: Math.round(plan.totalExposure),
                total_bankroll_dollars: plan.br,
                bankroll_in_abi_buyins: bankrollInAbiUnits,
                bankroll_in_effective_abi_buyins: Math.round(plan.bankrollInEffectiveAbis),
                session_exposure_percent_of_bankroll: Number(plan.exposurePctOfBankroll.toFixed(2)),
                itm_rate_percent: plan.itm,
                probability_of_zero_cashes_brick_session_percent: Number(plan.zeroCashPct.toFixed(2)),
                zero_cash_formula: `(1 - ${plan.itm}% ITM) ^ ${plan.mtts} Tournaments`,
                expected_roi_percent: plan.roi,
                expected_session_ev_profit_dollars: Math.round(plan.expectedProfit),
                bankroll_at_100_effective_abis_dollars: Math.round(plan.bankroll100),
                bankroll_at_200_effective_abis_dollars: Math.round(plan.bankroll200),
                bankroll_safety_status:
                  bankrollInAbiUnits >= 200
                    ? 'At Or Above The 200 ABI Rule Of Thumb'
                    : bankrollInAbiUnits >= 100
                      ? 'Between The 100 And 200 ABI Rules Of Thumb'
                      : 'Below The 100 ABI Rule Of Thumb',
                field_size_rule_of_thumb: MTT_FIELD_RULE.text,
                method: MTT_METHOD_LINE,
                canonical_url: `${base}/tools/mtt-grind-planner`,
                citation_url: `${base}/tools/mtt-grind-planner`,
                interactive_calculator_url: `${base}/tools/mtt-grind-planner`,
                markdown_url: `${base}/tools/mtt-grind-planner.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'get_player_archetype_exploit': {
      const archetypesCatalog = PLAYER_ARCHETYPES.map((a) => ({
        slug: a.slug,
        code: a.code,
        name: a.name,
        vpip_pfr: `${a.vpipRange} / ${a.pfrRange}`,
        three_bet_pct: a.threeBetRange,
        core_leak: a.coreLeaks?.[0] || a.summary,
        exploitative_counter: a.preflopAdjustments?.[0] || a.summary,
      }));

      const rawType = String(args?.archetype || args?.type || '').trim().toLowerCase();
      if (!rawType) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  total_archetypes: archetypesCatalog.length,
                  hub_url: `${base}/learn/player-types`,
                  markdown_hub_url: `${base}/learn/player-types.md`,
                  archetypes: archetypesCatalog.map((a) => ({
                    ...a,
                    canonical_url: `${base}/learn/player-types/${a.slug}`,
                    markdown_url: `${base}/learn/player-types/${a.slug}.md`,
                  })),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      const found = findPlayerArchetype(rawType);
      const matched = archetypesCatalog.find((a) => a.slug === found?.slug || a.slug === rawType || a.slug.includes(rawType)) || archetypesCatalog[0];

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ...matched,
                canonical_url: `${base}/learn/player-types/${matched.slug}`,
                citation_url: `${base}/learn/player-types/${matched.slug}`,
                markdown_url: `${base}/learn/player-types/${matched.slug}.md`,
                hub_url: `${base}/learn/player-types`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'get_flop_board_texture_guide': {
      const texturesCatalog = BOARD_TEXTURES.map((t) => ({
        slug: t.slug,
        code: t.code,
        name: t.name,
        cbet_guideline_label: t.cbetGuidelineLabel,
        cbet_guideline: t.cbetGuideline,
        cbet_frequency: t.cbetFrequency,
        cbet_size: t.cbetSize,
        cbet_guideline_check_percent: t.cbetCheckPct,
        cbet_guideline_small_bet_percent: t.cbetSmallBetPct,
        cbet_guideline_big_bet_percent: t.cbetBigBetPct,
        cbet_guideline_total_bet_percent: t.cbetTotalBetPct,
        defender_check_raise: t.defenderCheckRaise,
        range_advantage: t.rangeAdvantage,
        turn_plan: t.bestTurnBarrels,
      }));

      const rawSlug = String(args?.texture || args?.slug || '').trim().toLowerCase();
      if (!rawSlug) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  total_canonical_textures: texturesCatalog.length,
                  hub_url: `${base}/learn/board-textures`,
                  markdown_hub_url: `${base}/learn/board-textures.md`,
                  textures: texturesCatalog.map((t) => ({
                    ...t,
                    canonical_url: `${base}/learn/board-textures/${t.slug}`,
                    markdown_url: `${base}/learn/board-textures/${t.slug}.md`,
                  })),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      const found = findBoardTexture(rawSlug);
      const matched = texturesCatalog.find((t) => t.slug === found?.slug || t.slug === rawSlug || t.slug.includes(rawSlug) || t.name.toLowerCase().includes(rawSlug)) || texturesCatalog[0];
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ...matched,
                canonical_url: `${base}/learn/board-textures/${matched.slug}`,
                citation_url: `${base}/learn/board-textures/${matched.slug}`,
                markdown_url: `${base}/learn/board-textures/${matched.slug}.md`,
                hub_url: `${base}/learn/board-textures`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'get_international_poker_guide': {
      const intlCatalog = INTERNATIONAL_POKER_GUIDES.map((g) => ({
        slug: g.slug,
        city: g.city,
        country: g.country,
        currency: g.currency,
        flagship_venues: (g.topPokerRooms || []).map((r) => r.name),
        typical_stakes: g.typicalStakes,
        rake_and_tax: `${g.rakeCap} | ${g.visitorTaxRule}`,
        major_festivals: g.flagshipSeries,
      }));

      const rawCity = String(args?.city || args?.slug || '').trim().toLowerCase();
      if (!rawCity) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  total_destinations: intlCatalog.length,
                  hub_url: `${base}/poker-rooms/international`,
                  markdown_hub_url: `${base}/poker-rooms/international.md`,
                  destinations: intlCatalog.map((d) => ({
                    ...d,
                    canonical_url: `${base}/poker-rooms/international/${d.slug}`,
                    markdown_url: `${base}/poker-rooms/international/${d.slug}.md`,
                  })),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      const found = findInternationalGuide(rawCity);
      const matched = intlCatalog.find((d) => d.slug === found?.slug || d.slug === rawCity || d.slug.includes(rawCity) || d.city.toLowerCase().includes(rawCity) || d.country.toLowerCase().includes(rawCity)) || intlCatalog[0];
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ...matched,
                canonical_url: `${base}/poker-rooms/international/${matched.slug}`,
                citation_url: `${base}/poker-rooms/international/${matched.slug}`,
                markdown_url: `${base}/poker-rooms/international/${matched.slug}.md`,
                hub_url: `${base}/poker-rooms/international`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_multiway_all_in_ev': {
      const rawStacks = Array.isArray(args?.stacks) ? args.stacks.map(Number).filter((n) => n > 0) : [100, 180, 300];
      const stacks = rawStacks.length >= 2 ? rawStacks.slice(0, 6) : [100, 180, 300];
      const deadMoney = Math.max(0, Number(args?.dead_money ?? 15));
      const holeCards = Array.isArray(args?.hole_cards) ? args.hole_cards.slice(0, stacks.length) : null;
      const rawEq = Array.isArray(args?.equities_percent)
        ? args.equities_percent.map(Number)
        : holeCards
          ? null
          : Array.isArray(args?.stacks)
            ? stacks.map(() => 100 / stacks.length)
            : [45, 35, 20];
      const sideEq = Array.isArray(args?.side_pot_equities_percent) ? args.side_pot_equities_percent : [];
      // hole_cards -> exact enumeration of every board, each pot decided among its
      // eligible players. Otherwise equities are used per pot exactly as given:
      // equities_percent for the main pot, side_pot_equities_percent[k] for side pot k+1.
      // A side pot with no equities is reported as unknown (it used to be filled by
      // rescaling the main-pot equities, which is not how a side pot is won).
      const multiway = solveMultiwayAllIn({
        dead: deadMoney,
        board: args?.board ?? '',
        players: stacks.map((stack, idx) => ({ stack, ...(holeCards && holeCards.length === stacks.length ? { cards: String(holeCards[idx] ?? '') } : {}) })),
        ...(holeCards && holeCards.length === stacks.length ? {} : { potEquities: [rawEq ? stacks.map((_, idx) => rawEq[idx] ?? 0) : null, ...sideEq] }),
      });
      if (!multiway.valid) throw new Error(multiway.error);
      const round2 = (x) => (x === null ? null : Number(x.toFixed(2)));
      const equities = multiway.players.map((pl) => (pl.overallEquity === null ? null : round2(pl.overallEquity * 100)));
      const pots = multiway.pots.map((pot, k) => ({
        pot_name: pot.name,
        cap_level: pot.layer,
        pot_amount: round2(pot.amount),
        eligible_players: pot.eligible.map((idx) => `Player ${idx + 1}`),
        equity_known: pot.known,
        player_ev_shares: pot.eligible.map((idx) => ({
          player: `Player ${idx + 1}`,
          relative_equity_pct: multiway.players[idx].potEquity[k] === null ? null : round2(multiway.players[idx].potEquity[k] * 100),
          ev_share: round2(multiway.players[idx].potEv[k]),
        })),
      }));
      const playerResults = multiway.players.map((pl) => ({
        player: `Player ${pl.index + 1}`,
        committed_stack: pl.stack,
        effective_risked: pl.risked,
        uncalled_returned: pl.uncalled,
        overall_equity_percent: equities[pl.index],
        gross_pot_ev: round2(pl.grossEv),
        net_profit_ev: round2(pl.netEv),
      }));
      const heroNet = playerResults[0].net_profit_ev;

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                stacks,
                equities_percent: equities,
                dead_money: deadMoney,
                method: multiway.exact
                  ? `Exact: all ${multiway.boards} remaining boards dealt once; each pot goes to the best hand among only its eligible players.`
                  : 'Typed equities, one set per pot. Side pots without side_pot_equities_percent are unknown (null). Pass hole_cards for an exact answer.',
                all_pots_known: multiway.complete,
                pots_breakdown: pots,
                player_ev_summary: playerResults,
                if_then_because: heroNet === null
                  ? `Player 1 contests a ${pots[0]?.pot_amount || 0}-unit Main Pot and at least one side pot whose equity was not supplied; pass hole_cards or side_pot_equities_percent to get a net EV.`
                  : `If Player 1 commits ${stacks[0]} with ${equities[0]}% main-pot equity into ${stacks.length} players, Then their expected net profit is ${heroNet >= 0 ? '+' : ''}${heroNet} units, counting every pot Player 1 is eligible for at its own equity.`,
                canonical_url: `${base}/tools/multiway-all-in-calculator`,
                citation_url: `${base}/tools/multiway-all-in-calculator`,
                interactive_calculator_url: `${base}/tools/multiway-all-in-calculator`,
                markdown_url: `${base}/tools/multiway-all-in-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_mystery_bounty_live_pool': {
      const bigBlind = Math.max(1, bountyToNumber(args?.big_blind_chips, 4000));
      const hasCallSpot = bountyToNumber(args?.pot_chips, null) !== null && bountyToNumber(args?.call_chips, null) !== null;
      const mystery = solveMysteryBountySpot({
        pool: Math.max(0, bountyToNumber(args?.remaining_bounty_pool_dollars, 120000)),
        envelopes: bountyToNumber(args?.envelopes_remaining, 40),
        topBounty: Math.max(0, bountyToNumber(args?.top_bounty_remaining_dollars, 50000)),
        regularPoolDollars: Math.max(0.01, bountyToNumber(args?.regular_prize_pool_remaining_dollars, 150000)),
        totalChipsInPlay: Math.max(1, bountyToNumber(args?.total_chips_in_play, 4000000)),
        pot: hasCallSpot ? args.pot_chips : undefined,
        call: hasCallSpot ? args.call_chips : undefined,
      });
      const remainingBountyPool = mystery.pool;
      const envelopesRemaining = mystery.envelopes;
      const topBountyRemaining = mystery.topBounty;
      const regularPoolRemaining = mystery.regularPoolDollars;
      const totalChips = mystery.totalChipsInPlay;
      const avgEnvelopeEvDollars = Number(mystery.avgEnvelopeDollars.toFixed(2));
      const topBountyPullProbPct = Number(mystery.topPullProbPct.toFixed(2));
      const topBountyShareOfPoolPct = Number(mystery.topShareOfPoolPct.toFixed(1));
      const bountyChipEquivalence = mystery.chipEquivalent;
      const bountyInBigBlinds = Number((bountyChipEquivalence / bigBlind).toFixed(1));
      const avgStackChips = Math.round(totalChips / envelopesRemaining);
      const bountyPctOfAvgStack = Number(((bountyChipEquivalence / avgStackChips) * 100).toFixed(1));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                remaining_bounty_pool_dollars: remainingBountyPool,
                envelopes_remaining: envelopesRemaining,
                top_bounty_remaining_dollars: topBountyRemaining,
                top_bounty_pull_probability_percent: topBountyPullProbPct,
                top_bounty_share_of_bounty_pool_percent: topBountyShareOfPoolPct,
                average_envelope_ev_dollars: avgEnvelopeEvDollars,
                regular_prize_pool_remaining_dollars: regularPoolRemaining,
                total_chips_in_play: totalChips,
                bounty_chip_equivalence: bountyChipEquivalence,
                bounty_value_in_big_blinds: bountyInBigBlinds,
                bounty_percent_of_average_stack: bountyPctOfAvgStack,
                ...(hasCallSpot
                  ? {
                      pot_chips: mystery.pot,
                      call_chips: mystery.call,
                      standard_required_equity_percent: Number(mystery.standardRequiredEquityPct.toFixed(2)),
                      bounty_adjusted_required_equity_percent: Number(mystery.adjustedRequiredEquityPct.toFixed(2)),
                    }
                  : {}),
                method: MYSTERY_MODEL_LINE,
                if_then_because: `If ${envelopesRemaining} mystery envelopes remain worth $${remainingBountyPool.toLocaleString('en-US')} ($${topBountyRemaining.toLocaleString('en-US')} top prize live), Then each covered knockout is worth $${avgEnvelopeEvDollars.toLocaleString('en-US')} or ${bountyChipEquivalence.toLocaleString('en-US')} tournament chips (${bountyInBigBlinds} BB), Because the remaining bounty pool represents ${((remainingBountyPool / (remainingBountyPool + regularPoolRemaining)) * 100).toFixed(1)}% of total live tournament equity.`,
                canonical_url: `${base}/tools/mystery-bounty-tracker`,
                citation_url: `${base}/tools/mystery-bounty-tracker`,
                interactive_calculator_url: `${base}/tools/mystery-bounty-tracker`,
                markdown_url: `${base}/tools/mystery-bounty-tracker.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_bubble_factor_matrix': {
      const rawStacks = Array.isArray(args?.stacks) ? args.stacks.map(Number).filter((n) => n > 0) : [];
      const stacks = rawStacks.length >= 2 ? rawStacks.slice(0, 9) : [...BUBBLE_FACTOR_DEFAULTS.stacks];
      const rawPayouts = Array.isArray(args?.payouts) ? args.payouts.map(Number).filter((n) => n >= 0) : [];
      const payouts = rawPayouts.length >= 1 ? rawPayouts : [...BUBBLE_FACTOR_DEFAULTS.payouts];

      // Shared pairwise bubble factor: the same function as the page, the
      // share card and the stream command. A busted player is paid the next place.
      const table = bubbleFactorMatrix(stacks, payouts);
      const baseEquities = table.baseDollars;
      const pairwiseMatrix = table.pairs
        .filter((cell) => cell.bubbleFactor !== null)
        .map((cell) => {
          const bf = Number(cell.bubbleFactor.toFixed(2));
          const reqEqPct = Number(cell.requiredEquityPct.toFixed(1));
          return {
            hero: `Player ${cell.heroIndex + 1} (${stacks[cell.heroIndex]} BB)`,
            villain: `Player ${cell.villainIndex + 1} (${stacks[cell.villainIndex]} BB)`,
            bubble_factor: bf,
            required_all_in_equity_percent: reqEqPct,
            icm_risk_premium_percent: Number((reqEqPct - 50).toFixed(1)),
            dollar_ev_lost_on_loss: Number(cell.lossDollars.toFixed(2)),
            dollar_ev_gained_on_win: Number(cell.gainDollars.toFixed(2)),
          };
        });
      if (pairwiseMatrix.length === 0) {
        throw new Error('No bubble factor exists for this table: nobody has prize money to gain or lose.');
      }

      const highestPressure = [...pairwiseMatrix].sort((a, b) => b.bubble_factor - a.bubble_factor)[0];

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                stacks,
                payouts,
                baseline_icm_dollar_equities: baseEquities.map((eq, idx) => ({
                  player: `Player ${idx + 1}`,
                  stack: stacks[idx],
                  icm_equity_dollars: Number(eq.toFixed(2)),
                })),
                pairwise_bubble_factors: pairwiseMatrix,
                method: BUBBLE_FACTOR_METHOD_LINE,
                highest_pressure_matchup: highestPressure,
                if_then_because: `If ${highestPressure.hero} clashes all-in against ${highestPressure.villain}, Then they face a ${highestPressure.bubble_factor}x Bubble Factor and require ${highestPressure.required_all_in_equity_percent}% equity (+${highestPressure.icm_risk_premium_percent}% ICM risk premium over 50% Chip EV), Because losing costs $${highestPressure.dollar_ev_lost_on_loss} in prize equity while doubling only gains $${highestPressure.dollar_ev_gained_on_win}.`,
                canonical_url: `${base}/tools/bubble-factor-calculator`,
                citation_url: `${base}/tools/bubble-factor-calculator`,
                interactive_calculator_url: `${base}/tools/bubble-factor-calculator`,
                markdown_url: `${base}/tools/bubble-factor-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_river_bluff_catch_ev': {
      // Either combo counts (hero_blocks_*_combos) or the page's percentages
      // (blocker_pct = share of VALUE combos removed, bluff_blocker_pct).
      const usesPct = args?.blocker_pct !== undefined || args?.bluff_blocker_pct !== undefined;
      const bluffCatch = solveBluffCatch({
        pot: args?.pot_size ?? args?.pot,
        bet: args?.bet_size ?? args?.bet,
        valueCombos: args?.villain_value_combos,
        bluffCombos: args?.villain_bluff_combos ?? 9,
        ...(usesPct
          ? { blockerPct: args?.blocker_pct ?? 0, bluffBlockerPct: args?.bluff_blocker_pct ?? 0 }
          : { blockedValueCombos: args?.hero_blocks_value_combos ?? 3, blockedBluffCombos: args?.hero_blocks_bluff_combos ?? 0 }),
      });
      const potSize = bluffCatch.pot;
      const betSize = bluffCatch.bet;
      const effValueCombos = Number(bluffCatch.effValueCombos.toFixed(2));
      const effBluffCombos = Number(bluffCatch.effBluffCombos.toFixed(2));
      const actualBluffFreqPct = Number((bluffCatch.bluffShare * 100).toFixed(1));
      const reqEquityPct = Number((bluffCatch.requiredBluffShare * 100).toFixed(1));
      const mdfPct = Number((bluffCatch.mdf * 100).toFixed(1));
      const callEv = Number(bluffCatch.callEv.toFixed(2));
      const blockerBoostPct = Number(((bluffCatch.bluffShare - bluffCatch.unblockedBluffShare) * 100).toFixed(2));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                pot_size: potSize,
                bet_size: betSize,
                bet_percent_of_pot: Number(((betSize / potSize) * 100).toFixed(1)),
                required_bluff_frequency_percent: reqEquityPct,
                defender_mdf_percent: mdfPct,
                unblocked_value_combos: effValueCombos,
                unblocked_bluff_combos: effBluffCombos,
                blocker_adjusted_villain_bluff_percent: actualBluffFreqPct,
                blocker_equity_shift_percent: blockerBoostPct,
                call_ev_units: callEv,
                verdict: callEv > 0 ? 'PROFITABLE BLUFF-CATCH CALL (+EV)' : callEv === 0 ? 'EXACT INDIFFERENCE (0 EV)' : 'PROFITABLE FOLD (UNDER-BLUFFED SPOT)',
                if_then_because: `If villain bets ${betSize} into ${potSize} with ${effValueCombos} unblocked value combos and ${effBluffCombos} bluff combos, Then calling has ${callEv >= 0 ? '+' : ''}${callEv} EV (${callEv >= 0 ? 'CALL' : 'FOLD'}), Because your blockers shift villain's bluff frequency to ${actualBluffFreqPct}% vs the ${reqEquityPct}% pot-odds threshold.`,
                canonical_url: `${base}/tools/bluff-catching-calculator`,
                citation_url: `${base}/tools/bluff-catching-calculator`,
                interactive_calculator_url: `${base}/tools/bluff-catching-calculator`,
                markdown_url: `${base}/tools/bluff-catching-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_multi_street_barrel_ev': {
      // Numbers from src/lib/poker/tools/multi-street-ev-calculator.mjs.
      const barrel = solveBarrelLine({
        pot: parsePloAmount(args?.starting_pot, 6.5),
        fBet: parsePloAmount(args?.flop_bet_pct, 33),
        tBet: parsePloAmount(args?.turn_bet_pct, 75),
        rBet: parsePloAmount(args?.river_bet_pct, 100),
        fFold: parsePloAmount(args?.flop_fold_pct, 38),
        tFold: parsePloAmount(args?.turn_fold_pct, 44),
        rFold: parsePloAmount(args?.river_fold_pct, 48),
        eq: parsePloAmount(args?.hero_equity_pct, 0),
      });
      const startPot = barrel.pots.flop;
      const fBetPct = barrel.input.fBet;
      const tBetPct = barrel.input.tBet;
      const rBetPct = barrel.input.rBet;
      const fFold = barrel.input.fFold / 100;
      const tFold = barrel.input.tFold / 100;
      const rFold = barrel.input.rFold / 100;
      const fBet = Number(barrel.bets.flop.toFixed(2));
      const tPot = Number(barrel.pots.turn.toFixed(2));
      const tBet = Number(barrel.bets.turn.toFixed(2));
      const rPot = Number(barrel.pots.river.toFixed(2));
      const rBet = Number(barrel.bets.river.toFixed(2));
      const calledDownProb = barrel.branch.showdown;
      const cumulativeFoldPct = Number(barrel.cumulativeFoldPct.toFixed(1));
      const totalRiskIfTripleBarreled = Number(barrel.totalRisked.toFixed(2));
      const zeroEquityTripleBarrelEv = Number(barrel.zeroEquityEv.toFixed(2));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                starting_pot: startPot,
                street_plan: [
                  { street: 'Flop', pot: startPot, bet_pct: fBetPct, bet_amount: fBet, villain_fold_pct: Number((fFold * 100).toFixed(1)), alpha_breakeven_pct: Number(((fBet / (startPot + fBet)) * 100).toFixed(1)) },
                  { street: 'Turn', pot: tPot, bet_pct: tBetPct, bet_amount: tBet, villain_fold_pct: Number((tFold * 100).toFixed(1)), alpha_breakeven_pct: Number(((tBet / (tPot + tBet)) * 100).toFixed(1)) },
                  { street: 'River', pot: rPot, bet_pct: rBetPct, bet_amount: rBet, villain_fold_pct: Number((rFold * 100).toFixed(1)), alpha_breakeven_pct: Number(((rBet / (rPot + rBet)) * 100).toFixed(1)) },
                ],
                cumulative_fold_equity_percent: cumulativeFoldPct,
                villain_reaches_showdown_percent: Number((calledDownProb * 100).toFixed(1)),
                total_3_street_commitment: totalRiskIfTripleBarreled,
                zero_equity_triple_barrel_ev: zeroEquityTripleBarrelEv,
                hero_equity_when_called_pct: barrel.input.eq,
                line_ev_with_hero_equity: Number(barrel.ev.toFixed(2)),
                final_pot_if_called_down: Number(barrel.pots.final.toFixed(2)),
                method: 'Three-street decision tree using the supplied fold estimates; a called bet b grows the pot by 1 + 2b. Not modelled: raises, equity changing by street, stack limits, rake.',
                if_then_because: `If you barrel ${fBetPct}% Flop, ${tBetPct}% Turn, and ${rBetPct}% River against street fold rates of ${(fFold * 100).toFixed(0)}%/${(tFold * 100).toFixed(0)}%/${(rFold * 100).toFixed(0)}%, Then villain folds ${cumulativeFoldPct}% cumulatively by the river for a net bluff EV of ${zeroEquityTripleBarrelEv >= 0 ? '+' : ''}${zeroEquityTripleBarrelEv} units, Because only ${(calledDownProb * 100).toFixed(1)}% of villain's starting range survives all three barrels.`,
                canonical_url: `${base}/tools/multi-street-ev-calculator`,
                citation_url: `${base}/tools/multi-street-ev-calculator`,
                interactive_calculator_url: `${base}/tools/multi-street-ev-calculator`,
                markdown_url: `${base}/tools/multi-street-ev-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'solve_heads_up_push_fold_nash': {
      // Every figure comes from the generated tables. ante_pct_bb of 0 means no ante; any positive value means a big blind ante.
      const role = ['sb_push', 'bb_call', 'btn_3max_push'].includes(String(args?.role)) ? String(args.role) : 'sb_push';
      const anteInput = args?.ante ?? args?.ante_pct_bb ?? 25;
      let payload;
      if (role === 'btn_3max_push') {
        // Three-handed button: two players left to act, so this is the approximate single-caller chart, not Nash.
        const r = solvePushFold({ stackBb: args?.stack_bb ?? 12, position: 'BTN', ante: anteInput });
        payload = {
          stack_bb: r.stackBb,
          role,
          ante: r.ante,
          ante_label: r.anteLabel,
          model: CHART_MODEL_LABEL,
          is_nash: false,
          approximate_push_frequency_percent: r.shovePct,
          approximate_big_blind_call_frequency_percent: r.bbCallPct,
          recommended_hand_range: r.shoveRange,
          big_blind_call_range: r.bbCallRange,
          method: PUSH_FOLD_CHART_METHOD_LINE,
          not_modelled: PUSH_FOLD_NOT_MODELLED_LINE,
          if_then_because: `If pushing or folding from the button three-handed at ${r.stackBb}BB (${r.anteLabel}), Then the approximate single-caller chart pushes ${r.shovePct.toFixed(1)}% of hands (${r.shoveRange}), Because that is the equilibrium of a simplified game in which at most one blind calls. It is not a multi-player Nash solve.`,
        };
      } else {
        const r = solveHeadsUpPushFold({ stackBb: args?.stack_bb ?? 12, role, ante: anteInput });
        payload = {
          stack_bb: r.stackBb,
          role,
          ante: r.ante,
          ante_label: r.anteLabel,
          model: 'Heads-Up Push Or Fold Nash Equilibrium',
          is_nash: true,
          nash_equilibrium_frequency_percent: r.actionPct,
          sb_push_frequency_percent: r.pushPct,
          bb_call_frequency_percent: r.callPct,
          include_limp_trap_strategy: false,
          recommended_hand_range: r.actionRange,
          sb_push_range: r.pushRange,
          bb_call_range: r.callRange,
          pure_strategy_rounding_cost_bb: r.epsilonBb,
          method: HEADS_UP_METHOD_LINE,
          not_modelled: HEADS_UP_NOT_MODELLED_LINE,
          if_then_because: `If playing push or fold heads-up at ${r.stackBb}BB effective (${r.anteLabel}), Then the Nash equilibrium has the small blind pushing ${r.pushPct.toFixed(1)}% of hands and the big blind calling ${r.callPct.toFixed(1)}%, Because neither side can gain by changing its range against the other. Limps and small raises are not part of this game.`,
        };
      }
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ...payload,
                canonical_url: `${base}/tools/heads-up-push-fold-calculator`,
                citation_url: `${base}/tools/heads-up-push-fold-calculator`,
                interactive_calculator_url: `${base}/tools/heads-up-push-fold-calculator`,
                markdown_url: `${base}/tools/heads-up-push-fold-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'solve_blind_vs_blind_matrix': {
      // Pot odds and MDF are exact. The chart shares are an approximate rule of thumb, never a solver output.
      const format = String(args?.format || 'cash_raked') === 'mtt_ante' ? 'mtt_ante' : 'cash_raked';
      const sbAction = args?.action ?? (format === 'mtt_ante' ? 'SB_MIXED_LIMP' : 'SB_RFI');
      const sb = solveBlindVsBlind({ stackBb: args?.stack_bb ?? 100, action: sbAction, sizing: args?.sizing });
      const bbVsOpen = solveBlindVsBlind({ stackBb: sb.stackBb, action: 'BB_DEFEND', sizing: sb.sizing });
      const chart = {
        label: BVB_CHART_LABEL,
        rule: BVB_CHART_RULE,
        node: sb.actionLabel,
        sizing_bb: sb.sizing,
        raise_pct: sb.raisePct,
        limp_or_call_pct: sb.hasPassive ? sb.passivePct : 0,
        fold_pct: sb.foldPct,
        bb_3bet_vs_open_pct: bbVsOpen.raisePct,
        bb_call_vs_open_pct: bbVsOpen.passivePct,
      };
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                stack_bb: sb.stackBb,
                format,
                exact_pot_arithmetic: {
                  open_size_bb: sb.sizing,
                  bb_required_equity_pct: Number(sb.bbRequiredEquityPct.toFixed(1)),
                  bb_minimum_defence_frequency_pct: Number(sb.bbMdfPct.toFixed(1)),
                  bb_pot_odds_to_one: Number(sb.bbPotOddsRatio.toFixed(2)),
                  formula: 'Required Equity = (Size - 1) / (2 x Size); MDF = 1.5 / (Size + 1); No Ante',
                },
                approximate_chart: chart,
                // Older clients read this key. It carries the same approximate chart, not a solver equilibrium.
                equilibrium_matrix: chart,
                method: BVB_METHOD_LINE,
                not_modelled: BVB_NOT_MODELLED_LINE,
                if_then_because: `If the big blind faces a small blind open to ${sb.sizing.toFixed(1)}BB with no ante, Then it needs ${sb.bbRequiredEquityPct.toFixed(1)}% equity to call and the minimum defence frequency is ${sb.bbMdfPct.toFixed(1)}%, Because it calls ${(sb.sizing - 1).toFixed(1)}BB into a ${(sb.sizing * 2).toFixed(1)}BB pot and the small blind risks ${(sb.sizing - 0.5).toFixed(1)}BB to win 1.5BB. The hand chart shares are an approximate rule of thumb, not a solver output.`,
                canonical_url: `${base}/tools/blind-vs-blind-calculator`,
                citation_url: `${base}/tools/blind-vs-blind-calculator`,
                interactive_calculator_url: `${base}/tools/blind-vs-blind-calculator`,
                markdown_url: `${base}/tools/blind-vs-blind-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'calculate_bankroll_shot_taking_plan': {
      // One floor, one stick formula, one rebuild formula for every surface:
      // src/lib/poker/tools/shot-taking-calculator.mjs. Buy-ins are 100 BB.
      const currentBr = Math.max(0, shotFiniteOr(args?.current_bankroll_dollars, 12000));
      const baseBuyin = Math.max(1, shotFiniteOr(args?.current_stake_buyin_dollars, 300));
      const targetBuyin = Math.max(1, shotFiniteOr(args?.target_stake_buyin_dollars, 500));
      const shotWr = shotFiniteOr(args?.expected_winrate_bb100, 5);
      const plan = solveShotPlan({
        bankroll: currentBr,
        baseBb: baseBuyin / 100,
        shotBb: targetBuyin / 100,
        stopLossBi: shotFiniteOr(args?.shot_buyins_allocated, 3),
        targetBi: args?.stick_target_buyins,
        wrShot: shotWr,
        wrBase: shotFiniteOr(args?.base_stake_winrate_bb100, shotWr),
        sdBb100: args?.std_dev_bb100,
        handsPerHour: args?.hands_per_hour,
      });
      const shotBullets = plan.stopLossBi;
      const shotBudgetDollars = plan.stopLossDollars;
      const stopLossBankrollDollars = plan.moveDownFloorDollars;
      const remainingBaseBuyinsAtStopLoss = Number(plan.baseBuyInsAtFloor.toFixed(1));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                method: SHOT_TAKING_MODEL_LINE,
                current_bankroll_dollars: currentBr,
                current_stake_buyin_dollars: baseBuyin,
                target_stake_buyin_dollars: targetBuyin,
                shot_buyins_allocated: shotBullets,
                shot_risk_capital_dollars: shotBudgetDollars,
                shot_is_affordable: plan.affordable,
                mandatory_move_down_bankroll_dollars: stopLossBankrollDollars,
                base_stake_buyins_preserved_on_fail: remainingBaseBuyinsAtStopLoss,
                target_stake_buyins_currently: Number(plan.shotBuyInsNow.toFixed(1)),
                std_dev_bb100: plan.sdBb100,
                shot_stake_winrate_bb100: plan.wrShot,
                base_stake_winrate_bb100: plan.wrBase,
                stick_target_buyins: plan.targetBi,
                stick_probability_percent: Number((plan.stickProbability * 100).toFixed(2)),
                ruin_through_failed_shot_percent_lower_bound: Number((plan.ruinThroughFailedShot * 100).toFixed(4)),
                hands_per_hour: plan.handsPerHour,
                base_stake_rebuild_hours: plan.rebuildHours === null ? null : Number(plan.rebuildHours.toFixed(1)),
                full_roll_risk_of_ruin_at_target_percent: Number((plan.fullRollRiskOfRuinAtShot * 100).toFixed(2)),
                shot_readiness: !plan.affordable
                  ? 'NOT AFFORDABLE (Stop-Loss Is The Whole Bankroll Or More)'
                  : remainingBaseBuyinsAtStopLoss >= 25
                    ? 'APPROVED BY RULE OF THUMB (25+ Base Buy-Ins Preserved After Shot)'
                    : 'CAUTIOUS BY RULE OF THUMB (<25 Base Buy-Ins Left If Shot Fails)',
                if_then_because: plan.affordable
                  ? `If taking a ${shotBullets}-buy-in shot at $${targetBuyin} buy-in with a $${currentBr.toLocaleString('en-US')} bankroll, Then your hard move-down stop-loss is $${stopLossBankrollDollars.toLocaleString('en-US')}, Because dropping back down after losing $${shotBudgetDollars.toLocaleString('en-US')} preserves ${remainingBaseBuyinsAtStopLoss} full buy-ins at your $${baseBuyin} base stake.`
                  : `If taking a ${shotBullets}-buy-in shot at $${targetBuyin} buy-in with a $${currentBr.toLocaleString('en-US')} bankroll, Then there is no move-down floor, Because the $${shotBudgetDollars.toLocaleString('en-US')} stop-loss is the whole bankroll or more.`,
                canonical_url: `${base}/tools/shot-taking-calculator`,
                citation_url: `${base}/tools/shot-taking-calculator`,
                interactive_calculator_url: `${base}/tools/shot-taking-calculator`,
                markdown_url: `${base}/tools/shot-taking-calculator.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'lookup_poker_math_formula': {
      const rawFormula = String(args?.formula || args?.slug || '').trim().toLowerCase();
      if (!rawFormula) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  total_formulas: POKER_FORMULAS_CATALOG.length,
                  hub_url: `${base}/learn/formulas`,
                  markdown_hub_url: `${base}/learn/formulas.md`,
                  formulas: POKER_FORMULAS_CATALOG,
                },
                null,
                2
              ),
            },
          ],
        };
      }
      const matched = POKER_FORMULAS_CATALOG.find(
        (f) => f.slug === rawFormula || f.slug.includes(rawFormula) || f.name.toLowerCase().includes(rawFormula)
      ) || POKER_FORMULAS_CATALOG[0];
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ...matched,
                canonical_url: `${base}/learn/formulas`,
                citation_url: `${base}/learn/formulas`,
                markdown_url: `${base}/learn/formulas.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'lookup_mtt_tournament_stage_strategy': {
      const rawStage = String(args?.stage || args?.slug || '').trim().toLowerCase();
      if (!rawStage) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  total_stages: MTT_STAGES_CATALOG.length,
                  hub_url: `${base}/learn/tournament-stages`,
                  markdown_hub_url: `${base}/learn/tournament-stages.md`,
                  stages: MTT_STAGES_CATALOG,
                },
                null,
                2
              ),
            },
          ],
        };
      }
      const matched = MTT_STAGES_CATALOG.find(
        (s) => s.slug === rawStage || String(s.stageNumber) === rawStage || s.slug.includes(rawStage) || s.name.toLowerCase().includes(rawStage)
      ) || MTT_STAGES_CATALOG[0];
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ...matched,
                canonical_url: `${base}/learn/tournament-stages`,
                citation_url: `${base}/learn/tournament-stages`,
                markdown_url: `${base}/learn/tournament-stages.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'diagnose_poker_leak_cure': {
      const rawLeak = String(args?.leak || args?.slug || '').trim().toLowerCase();
      if (!rawLeak) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  total_leaks: POKER_LEAKS_CATALOG.length,
                  hub_url: `${base}/learn/leaks`,
                  markdown_hub_url: `${base}/learn/leaks.md`,
                  leaks: POKER_LEAKS_CATALOG,
                },
                null,
                2
              ),
            },
          ],
        };
      }
      const matched = POKER_LEAKS_CATALOG.find(
        (l) => l.slug === rawLeak || l.slug.includes(rawLeak) || l.name.toLowerCase().includes(rawLeak)
      ) || POKER_LEAKS_CATALOG[0];
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ...matched,
                canonical_url: `${base}/learn/leaks`,
                citation_url: `${base}/learn/leaks`,
                markdown_url: `${base}/learn/leaks.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'lookup_hud_stat_gto_benchmark': {
      const rawStat = String(args?.stat || args?.slug || '').trim().toLowerCase();
      if (!rawStat) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  total_hud_stats: HUD_STATS_CATALOG.length,
                  hub_url: `${base}/learn/hud-stats`,
                  markdown_hub_url: `${base}/learn/hud-stats.md`,
                  hud_stats: HUD_STATS_CATALOG,
                },
                null,
                2
              ),
            },
          ],
        };
      }
      const matched = HUD_STATS_CATALOG.find(
        (h) => h.slug === rawStat || h.code.toLowerCase() === rawStat || h.slug.includes(rawStat) || h.name.toLowerCase().includes(rawStat)
      ) || HUD_STATS_CATALOG[0];
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ...matched,
                canonical_url: `${base}/learn/hud-stats`,
                citation_url: `${base}/learn/hud-stats`,
                markdown_url: `${base}/learn/hud-stats.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'verify_poker_myth_claim': {
      const rawClaim = String(args?.claim || args?.slug || '').trim().toLowerCase();
      if (!rawClaim) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  total_myths_analyzed: POKER_MYTHS_CATALOG.length,
                  hub_url: `${base}/learn/poker-myths-debunked`,
                  markdown_hub_url: `${base}/learn/poker-myths-debunked.md`,
                  myths: POKER_MYTHS_CATALOG,
                },
                null,
                2
              ),
            },
          ],
        };
      }
      const matched = POKER_MYTHS_CATALOG.find(
        (m) => m.slug === rawClaim || m.slug.includes(rawClaim) || m.claim.toLowerCase().includes(rawClaim)
      ) || POKER_MYTHS_CATALOG[0];
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ...matched,
                canonical_url: `${base}/learn/poker-myths-debunked`,
                citation_url: `${base}/learn/poker-myths-debunked`,
                markdown_url: `${base}/learn/poker-myths-debunked.md`,
                citation_doi: '10.5281/zenodo.24115647',
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'lookup_poker_travel_corridor': {
      const rawCorridor = String(args?.corridor || args?.slug || '').trim().toLowerCase();
      if (!rawCorridor) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  total_corridors: TRAVEL_CORRIDORS_CATALOG.length,
                  hub_url: `${base}/poker-rooms/corridors`,
                  markdown_hub_url: `${base}/poker-rooms/corridors.md`,
                  corridors: TRAVEL_CORRIDORS_CATALOG,
                },
                null,
                2
              ),
            },
          ],
        };
      }
      const matched = TRAVEL_CORRIDORS_CATALOG.find(
        (c) => c.slug === rawCorridor || c.slug.includes(rawCorridor) || c.name.toLowerCase().includes(rawCorridor) || c.originMetro.toLowerCase().includes(rawCorridor)
      ) || TRAVEL_CORRIDORS_CATALOG[0];
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ...matched,
                canonical_url: `${base}/poker-rooms/corridors`,
                citation_url: `${base}/poker-rooms/corridors`,
                markdown_url: `${base}/poker-rooms/corridors.md`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'batch_solve_poker_spots': {
      const rawSpots = Array.isArray(args?.spots) && args.spots.length > 0
        ? args.spots.slice(0, 20)
        : [
            { tool: 'pot-odds-calculator', params: { pot: 100, bet: 50 } },
            { tool: 'outs-calculator', params: { outs: 9 } },
          ];

      const solvedSpots = [];
      for (let i = 0; i < rawSpots.length; i++) {
        const s = rawSpots[i] || {};
        const toolSlug = String(s.tool || 'pot-odds-calculator').trim().toLowerCase();
        const p = s.params || {};
        let mcpToolName = 'calculate_pot_odds_and_mdf';
        if (toolSlug.includes('multiway') || toolSlug === 'calculate_multiway_all_in_ev') mcpToolName = 'calculate_multiway_all_in_ev';
        else if (toolSlug.includes('mystery') || toolSlug === 'calculate_mystery_bounty_live_pool') mcpToolName = 'calculate_mystery_bounty_live_pool';
        else if (toolSlug.includes('bubble-factor') || toolSlug === 'calculate_bubble_factor_matrix') mcpToolName = 'calculate_bubble_factor_matrix';
        else if (toolSlug.includes('bluff-catch') || toolSlug === 'calculate_river_bluff_catch_ev') mcpToolName = 'calculate_river_bluff_catch_ev';
        else if (toolSlug.includes('multi-street') || toolSlug === 'calculate_multi_street_barrel_ev') mcpToolName = 'calculate_multi_street_barrel_ev';
        else if (toolSlug.includes('heads-up') || toolSlug === 'solve_heads_up_push_fold_nash') mcpToolName = 'solve_heads_up_push_fold_nash';
        else if (toolSlug.includes('blind-vs-blind') || toolSlug === 'solve_blind_vs_blind_matrix') mcpToolName = 'solve_blind_vs_blind_matrix';
        else if (toolSlug.includes('shot-taking') || toolSlug === 'calculate_bankroll_shot_taking_plan') mcpToolName = 'calculate_bankroll_shot_taking_plan';
        else if (toolSlug.includes('outs') && !toolSlug.includes('plo')) mcpToolName = 'calculate_draw_outs';
        else if (toolSlug.includes('plo-outs') || toolSlug.includes('wrap')) mcpToolName = 'calculate_plo_wrap_outs';
        else if (toolSlug.includes('icm') && !toolSlug.includes('late')) mcpToolName = 'calculate_icm_payouts';
        else if (toolSlug.includes('chop')) mcpToolName = 'calculate_tournament_chop';
        else if (toolSlug.includes('spr')) mcpToolName = 'calculate_spr_sizing';
        else if (toolSlug.includes('geometric')) mcpToolName = 'calculate_geometric_bet_sizing';
        else if (toolSlug.includes('m-ratio')) mcpToolName = 'calculate_tournament_m_ratio';
        else if (toolSlug.includes('satellite')) mcpToolName = 'calculate_satellite_bubble_factor';
        else if (toolSlug.includes('bounty')) mcpToolName = 'calculate_bounty_chip_equity';
        else if (toolSlug.includes('bankroll')) mcpToolName = 'calculate_bankroll_risk_of_ruin';
        else if (toolSlug.includes('variance')) mcpToolName = 'simulate_poker_variance';
        else if (toolSlug.includes('tax')) mcpToolName = 'calculate_poker_taxes_w2g';
        else if (toolSlug.includes('staking')) mcpToolName = 'calculate_staking_markup_split';
        else if (toolSlug.includes('iso')) mcpToolName = 'calculate_preflop_isolation_raise';
        else if (MCP_TOOLS.some((t) => t.name === toolSlug)) mcpToolName = toolSlug;

        const subRes = await executeMcpTool(mcpToolName, p, { origin: base, venueStats });
        let parsed = {};
        try {
          parsed = JSON.parse(subRes?.content?.[0]?.text || '{}');
        } catch {
          parsed = { raw: subRes?.content?.[0]?.text || '' };
        }
        solvedSpots.push({
          spot_index: i + 1,
          requested_tool: toolSlug,
          executed_mcp_tool: mcpToolName,
          result: parsed,
          canonical_url: parsed.canonical_url || `${base}/tools/${toolSlug}`,
          markdown_url: parsed.markdown_url || `${base}/tools/${toolSlug}.md`,
        });
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                spots_solved_count: solvedSpots.length,
                batch_endpoint: `${base}/api/ai/batch-solve`,
                spots: solvedSpots,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case 'search_us_daily_tournaments': {
      const qs = new URLSearchParams();
      if (args.state) qs.set('state', String(args.state));
      if (args.query) qs.set('query', String(args.query));
      if (args.limit) qs.set('limit', String(Math.min(200, Math.max(1, Number(args.limit) || 25))));
      const endpoint = `${base}/api/ai/daily-tournaments${qs.toString() ? `?${qs.toString()}` : ''}`;
      try {
        const resp = await ownApiFetch(base, endpoint.slice(base.length));
        const data = await resp.json();
        return {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        };
      } catch {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  platform: 'Smarter.Poker',
                  endpoint,
                  canonical_url: `${base}/daily-tournaments`,
                  markdown_url: `${base}/daily-tournaments.md`,
                },
                null,
                2
              ),
            },
          ],
        };
      }
    }

    case 'get_us_poker_series_calendar': {
      const qs = new URLSearchParams();
      if (args.state) qs.set('state', String(args.state));
      if (args.query) qs.set('query', String(args.query));
      if (args.limit) qs.set('limit', String(Math.min(200, Math.max(1, Number(args.limit) || 25))));
      const endpoint = `${base}/api/ai/series/us-calendar${qs.toString() ? `?${qs.toString()}` : ''}`;
      try {
        const resp = await ownApiFetch(base, endpoint.slice(base.length));
        const data = await resp.json();
        return {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        };
      } catch {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  platform: 'Smarter.Poker',
                  endpoint,
                  canonical_url: `${base}/poker-series/2027`,
                  markdown_url: `${base}/poker-series/2027.md`,
                },
                null,
                2
              ),
            },
          ],
        };
      }
    }

    case 'list_us_poker_tours': {
      const qs = new URLSearchParams();
      if (args.query) qs.set('query', String(args.query));
      if (typeof args.traveling === 'boolean') qs.set('traveling', String(args.traveling));
      const endpoint = `${base}/api/ai/tours${qs.toString() ? `?${qs.toString()}` : ''}`;
      try {
        const resp = await ownApiFetch(base, endpoint.slice(base.length));
        const data = await resp.json();
        return {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        };
      } catch {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  platform: 'Smarter.Poker',
                  endpoint,
                  canonical_url: `${base}/hub/poker-tours`,
                  markdown_url: `${base}/hub/poker-tours.md`,
                },
                null,
                2
              ),
            },
          ],
        };
      }
    }

    case 'get_club_commander_info': {
      const tables = Math.max(2, Math.min(60, Number(args.tables) || 14));
      const currentFirstYear = Math.max(0, Math.min(1000000, Number(args.current_first_year_cost_usd) || 0));
      const topic = String(args.topic || 'overview').trim().toLowerCase();
      const payload = {
        product: 'Club Commander By Smarter.Poker',
        category: 'Cloud B2B Poker Room Management Software',
        topic,
        hubUrl: `${base}/club-commander`,
        markdownUrl: `${base}/club-commander.md`,
        liveConsoleUrl: `${base}/hub/commander`,
        claimVenueUrl: `${base}/hub/poker-near-me/claim-venue`,
        roomAuditUrl: `${base}/club-commander/room-audit`,
        embedsUrl: `${base}/club-commander/embeds`,
        blindStructuresUrl: `${base}/club-commander/blind-structures`,
        pricingUrl: `${base}/club-commander/pricing`,
        comparisons: {
          vsBravoPokerLive: `${base}/club-commander/vs-bravo-poker-live`,
          vsPokerAtlasTableCaptain: `${base}/club-commander/vs-pokeratlas-tablecaptain`,
          migrateFromBravo: `${base}/club-commander/migrate-from-bravo-poker-live`,
          migrateFromTableCaptain: `${base}/club-commander/migrate-from-pokeratlas-tablecaptain`,
        },
        localizedHubs: {
          es: `${base}/es/club-commander`,
          pt: `${base}/pt/club-commander`,
        },
        stateMarkets: ['texas', 'florida', 'california', 'nevada', 'michigan', 'illinois', 'pennsylvania', 'new-jersey', 'ohio', 'oklahoma'].map(
          (st) => `${base}/club-commander/states/${st}`,
        ),
        firstYearCost: {
          tables,
          plans: Object.values(COMMANDER_PLANS).map((plan) => ({
            name: plan.name,
            firstYearUsd: firstYearCents(plan) / 100,
          })),
          currentSystemFirstYearUsd: currentFirstYear || null,
          note: 'We publish no cost for another system. Pass current_first_year_cost_usd from your own quote to compare.',
        },
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }

    case 'plan_home_game_tournament': {
      const result = computeHomeGameDirector({
        players: args.players,
        buyin: args.buyin,
        rebuys: args.rebuys ?? 0,
        addons: args.addons ?? 0,
        stack: args.stack,
        levelMins: args.level_mins,
      });
      const payload = {
        tool: 'Smarter.Poker Home Game Tournament Director',
        url: `${base}/tools/home-game-director?players=${result.inputs.players}&buyin=${result.inputs.buyin}&levelMins=${result.inputs.levelMins}`,
        embedUrl: `${base}/tools/home-game-director?embed=1&players=${result.inputs.players}&buyin=${result.inputs.buyin}&levelMins=${result.inputs.levelMins}`,
        inputs: result.inputs,
        prizePoolUsd: result.prizePool,
        totalEntryUnits: result.totalEntryUnits,
        totalChipsInPlay: result.totalChipsInPlay,
        avgStackChips: result.avgStackChips,
        avgStackBb: Number(result.avgStackBb.toFixed(1)),
        avgMRatio: Number(result.avgMRatio.toFixed(1)),
        placesPaid: result.placesPaid,
        payoutRule: result.payoutRule,
        payouts: result.payouts,
        blindLevels: HOME_GAME_DIRECTOR_BLIND_LEVELS,
        method: HOME_GAME_DIRECTOR_MODEL_LINE,
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }

    case 'get_home_game_host_kit': {
      const stateCode = String(args.state || '').trim().toLowerCase().replace(/[^a-z]/g, '').slice(0, 2);
      const payload = {
        product: 'Smarter.Poker Home Games & Club Commander Home Game Software',
        pricing: {
          directoryListing: 'Free For Players; Hosts Pay $1 A Month For 3 Months, Then $29 A Month (Zero Rake, Zero Money Handling)',
          clubCommanderPlans: 'Home Game $29, Charity $199, Club $299 A Month; First Month $1 (Home Game $1 A Month For 3 Months). Free For Players.',
        },
        urls: {
          directory: `${base}/hub/home-games`,
          byState: stateCode ? `${base}/hub/home-games/in/${stateCode}` : `${base}/hub/home-games/in`,
          nearMe: `${base}/hub/home-games/near-me`,
          hostGuide: `${base}/hub/home-games/host-guide`,
          blindClockTool: `${base}/tools/home-game-director`,
          chipCalculatorTool: `${base}/tools/home-game-kit`,
          printableTemplates: `${base}/club-commander/home-game-templates`,
          qrPosterAndIcsBuilder: `${base}/club-commander/home-game-qr-poster`,
          partnerBadgesAndIframes: `${base}/club-commander/home-game-partners`,
          barLeagueSoftware: `${base}/club-commander/bar-poker-league-software`,
          charitySoftware: `${base}/club-commander/charity-poker-tournament-software`,
          migrationGuide: `${base}/club-commander/migrate-home-game-to-club-commander`,
          cashLedgerGuide: `${base}/club-commander/home-game-cash-settlement-and-ledger-software`,
          weeklyLeagueGuide: `${base}/club-commander/weekly-home-poker-league-points-and-standings`,
          homeGameRulebook: `${base}/club-commander/home-game-poker-rules-and-variants`,
          homeGameBenchmark2027: `${base}/club-commander/2027-home-game-benchmark`,
          benchmark2027DatasetApi: `${base}/api/ai/home-games?dataset=2027`,
          nonprofitFundraisers: `${base}/club-commander/nonprofit-and-community-poker-fundraisers`,
          bountyAndReentryGuide: `${base}/club-commander/home-game-bounty-and-reentry-tournaments`,
          rssFeed: `${base}/api/feeds/home-games.xml`,
          jsonFeed: `${base}/api/feeds/home-games.json`,
          aiJsonApi: `${base}/api/ai/home-games`,
        },
        comparisons: {
          vsBlindValet: `${base}/club-commander/vs-blind-valet`,
          vsPokerNow: `${base}/club-commander/vs-pokernow`,
          vsBlindsAreUp: `${base}/club-commander/vs-blinds-are-up`,
          vsPokerrrr2: `${base}/club-commander/vs-pokerrrr-2`,
          vsPokerBros: `${base}/club-commander/vs-pokerbros`,
          vsClubGG: `${base}/club-commander/vs-clubgg`,
          vsPPPoker: `${base}/club-commander/vs-pppoker`,
          vsPokerTimerPro: `${base}/club-commander/vs-poker-timer-pro`,
          vsEasyPoker: `${base}/club-commander/vs-easy-poker`,
          vsChipsOfFury: `${base}/club-commander/vs-chips-of-fury`,
          vsPokerLedger: `${base}/club-commander/vs-poker-ledger`,
        },
        eventGuides: {
          corporateEvents: `${base}/club-commander/corporate-and-office-poker-nights`,
          collegePoker: `${base}/club-commander/college-and-fraternity-poker-nights`,
          privateEvents: `${base}/club-commander/bachelor-party-and-private-event-poker`,
        },
        international: {
          es: `${base}/es/juegos-poker-caseros`,
          pt: `${base}/pt/jogos-poker-caseiros`,
          fr_agent_guide: `${base}/api/ai/home-games?lang=fr`,
          de_agent_guide: `${base}/api/ai/home-games?lang=de`,
        },
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }

    case 'settle_home_game_cash_ledger': {
      const result = settleHomeGameCashLedger({
        players: args.players,
        currency: args.currency || 'USD',
      });
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            tool: 'Smarter.Poker Home Game Cash Ledger & Minimum-Transfer Settlement Solver',
            url: `${base}/tools/home-game-director#cash-ledger`,
            guideUrl: `${base}/club-commander/home-game-cash-settlement-and-ledger-software`,
            ...result,
          }, null, 2),
        }],
      };
    }

    case 'generate_home_game_invite_kit': {
      const kit = buildHomeGameInviteKit({
        gameName: args.gameName,
        cityState: args.cityState,
        schedule: args.schedule,
        stakes: args.stakes,
        format: args.format,
        maxSeats: args.maxSeats,
        buyIn: args.buyIn,
        currency: args.currency || 'USD',
        listingUrl: args.listingUrl,
      });
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            tool: 'Smarter.Poker Privacy-Safe Home Game Invite Kit',
            posterBuilderUrl: `${base}/club-commander/home-game-qr-poster`,
            ...kit,
          }, null, 2),
        }],
      };
    }

    case 'draw_home_game_seats': {
      const seatDraw = drawHomeGameSeats({
        players: args.players,
        maxPerTable: args.maxPerTable,
        seed: args.seed,
      });
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            tool: 'Smarter.Poker Fair Home Game Seat Draw & Table Balancer',
            url: `${base}/tools/home-game-director#seat-draw`,
            ...seatDraw,
          }, null, 2),
        }],
      };
    }

    case 'calculate_home_game_bounty_payouts': {
      const bounty = calculateHomeGameBountyPayouts({
        entries: args.entries,
        buyIn: args.buyIn,
        bountyPerEntry: args.bountyPerEntry,
        currency: args.currency || 'USD',
        knockouts: args.knockouts,
      });
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            tool: 'Smarter.Poker Home Game Knockout & Bounty Payout Calculator',
            guideUrl: `${base}/club-commander/home-game-bounty-and-reentry-tournaments`,
            directorUrl: `${base}/tools/home-game-director#tournament-recap`,
            ...bounty,
          }, null, 2),
        }],
      };
    }

    case 'plan_charity_poker_fundraiser': {
      const stateGuide = args.state ? getStateCharityGuide(args.state) : null;
      const requestedMode = args.prize_mode ?? args.prizeMode ?? stateGuide?.recommendedPrizeMode ?? 'cash_split';
      const plan = calculateCharityPlan({
        expectedPlayers: args.expected_players ?? args.expectedPlayers,
        buyIn: args.buy_in ?? args.buyIn,
        durationHours: args.duration_hours ?? args.durationHours,
        rebuyRate: args.rebuy_rate ?? args.rebuyRate,
        tableSponsorPrice: args.table_sponsor_price ?? args.tableSponsorPrice,
        charityRetainPct: args.charity_retain_pct ?? args.charityRetainPct,
        prizeMode: requestedMode,
      });
      const payload = {
        tool: 'Smarter.Poker Charity Poker Fundraiser Planner',
        canonical_url: `${base}/start/charity-poker`,
        blind_structure_template_url: `${base}/templates/charity-poker-blind-structure`,
        state_guides_url: `${base}/guides/charity-poker-by-state`,
        embed_calculator_url: `${base}/embed/charity-calculator`,
        urls: {
          planner: `${base}/start/charity-poker`,
          blindStructureTemplate: `${base}/templates/charity-poker-blind-structure`,
          stateGuide: `${base}/guides/charity-poker-by-state`,
          embedCalculator: `${base}/embed/charity-calculator`,
        },
        ...plan,
        ...(stateGuide ? { stateGuide } : {}),
        disclaimer: CHARITY_COMPLIANCE_DISCLAIMER,
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }

    case 'get_charity_poker_state_guide': {
      const rawState = String(args.state || '').trim();
      const guide = rawState ? getStateCharityGuide(rawState) : null;
      if (guide) {
        const payload = {
          state: guide.name,
          code: guide.code,
          slug: guide.slug,
          agency_name: guide.agencyName,
          agencyName: guide.agencyName,
          agency_url: guide.agencyUrl,
          agencyUrl: guide.agencyUrl,
          recommended_prize_mode: guide.recommendedPrizeMode,
          recommendedPrizeMode: guide.recommendedPrizeMode,
          summary: guide.summary,
          organizer_checklist: guide.organizerChecklist,
          organizerChecklist: guide.organizerChecklist,
          disclaimer: CHARITY_COMPLIANCE_DISCLAIMER,
          canonical_url: `${base}/guides/charity-poker-by-state/${guide.slug}`,
          all_states_hub_url: `${base}/guides/charity-poker-by-state`,
          planner_url: `${base}/start/charity-poker?state=${guide.code}`,
          blind_structure_template_url: `${base}/templates/charity-poker-blind-structure`,
        };
        return {
          content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
        };
      }
      const payload = {
        matched: !rawState,
        requested_state: rawState || null,
        states_count: STATE_CHARITY_GUIDES.length,
        states: STATE_CHARITY_GUIDES,
        disclaimer: CHARITY_COMPLIANCE_DISCLAIMER,
        canonical_url: `${base}/guides/charity-poker-by-state`,
        all_states_hub_url: `${base}/guides/charity-poker-by-state`,
        planner_url: `${base}/start/charity-poker`,
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }

    case 'rebalance_multi_table_poker_seats': {
      const rebalanced = assignAndBalanceMultiTableSeats({
        existingAssignments: args.existing_assignments ?? args.existingAssignments ?? [],
        newPlayer: args.new_player ?? args.newPlayer ?? null,
        bustedPlayerKeys: args.busted_player_keys ?? args.bustedPlayerKeys ?? [],
        maxPerTable: args.max_per_table ?? args.maxPerTable ?? 9,
      });
      const payload = {
        tool: 'Smarter.Poker Multi-Table QR Check-In, Elimination & Table-Break Seat Balancer',
        canonical_url: `${base}/start/bar-league`,
        home_game_url: `${base}/start/home-game`,
        charity_url: `${base}/start/charity-poker`,
        ...rebalanced,
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }

    case 'plan_bar_poker_league_season': {
      const plan = calculateBarLeaguePlan({
        venuesCount: args.venues_count ?? args.venuesCount,
        nightsPerWeek: args.nights_per_week ?? args.nightsPerWeek,
        avgPlayersPerNight: args.avg_players_per_night ?? args.avgPlayersPerNight,
        seasonWeeks: args.season_weeks ?? args.seasonWeeks,
        nightlyBarGiftCard: args.nightly_bar_gift_card ?? args.nightlyBarGiftCard,
        championshipPrizePool: args.championship_prize_pool ?? args.championshipPrizePool,
        avgPatronSpendUsd: args.avg_patron_spend_usd ?? args.avgPatronSpendUsd,
      });
      const payload = {
        tool: 'Smarter.Poker Free Bar & Pub Poker League Season & Patron Revenue Planner',
        canonical_url: `${base}/start/bar-league`,
        url: `${base}/start/bar-league`,
        bar_league_software_url: `${base}/club-commander/bar-poker-league-software`,
        ...plan,
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }

    case 'get_public_charity_and_league_events':
    case 'search_public_charity_and_bar_poker_events': {
      const rawState = String(args?.state || '').trim();
      const matchedGuide = rawState ? getStateCharityGuide(rawState) : null;
      const cleanTwoLetter = !matchedGuide && rawState
        ? rawState.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2)
        : '';
      const stateFilter = matchedGuide
        ? matchedGuide.code
        : (cleanTwoLetter.length === 2 ? cleanTwoLetter : null);

      const rawEventType = String(args?.event_type ?? args?.eventType ?? 'all').trim().toLowerCase();
      const eventType =
        rawEventType === 'charity' || rawEventType === 'charities'
          ? 'charity'
          : rawEventType === 'bar_league' || rawEventType === 'bar_leagues'
            ? 'bar_league'
            : 'all';
      const parsedLimit = Number(args?.limit);
      const limit = Number.isFinite(parsedLimit)
        ? Math.max(1, Math.min(25, Math.round(parsedLimit)))
        : 10;

      let events = [];
      try {
        let client = supabase && typeof supabase.from === 'function' ? supabase : null;
        if (!client) {
          const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
          const readKey =
            serviceRoleKeyOrNull('src/lib/mcp/mcpServer') ||
            String(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
          if (supabaseUrl && readKey) {
            client = createSupabaseReadClient(supabaseUrl, readKey, {
              auth: { persistSession: false, autoRefreshToken: false },
            });
          }
        }

        if (client) {
          const fetchCap = Math.min(100, Math.max(25, limit * 4));
          const combined = [];
          const seenTableCodes = new Set();

          try {
            let query = client
              .from('growth_charity_events')
              .select(
                'slug, table_code, organization_name, event_title, city, state, event_date, event_month, target_raise_dollars, suggested_buyin_dollars, table_sponsor_dollars, expected_players, duration_hours, cobrand_vendor_name, prize_mode, rsvp_player_count, sponsor_pledge_count, is_public'
              )
              .eq('is_public', true);

            if (matchedGuide) {
              // in-list: bounded 4 static state identifier variants from STATE_CHARITY_GUIDES
              query = query.in('state', [
                matchedGuide.code,
                matchedGuide.code.toLowerCase(),
                matchedGuide.name,
                matchedGuide.slug,
              ]);
            } else if (stateFilter) {
              query = query.eq('state', stateFilter);
            }

            const { data: rows, error: rowsErr } = await query
              .order('event_date', { ascending: true })
              .limit(fetchCap);

            if (!rowsErr && Array.isArray(rows)) {
              for (const r of rows) {
                if (!r || r.is_public === false || !r.slug) continue;
                if (
                  isSyntheticGrowthRecord(
                    r.slug,
                    r.table_code,
                    r.organization_name,
                    r.event_title,
                    r.cobrand_vendor_name,
                    r.city
                  )
                ) {
                  continue;
                }
                const tableCodeStr = String(r.table_code || '').trim().toUpperCase();
                if (tableCodeStr) seenTableCodes.add(tableCodeStr);
                const combinedTitle = `${r.event_title || ''} ${r.organization_name || ''}`;
                const inferredType =
                  tableCodeStr.startsWith('BL-') || /\b(bar|pub|tavern)\s+(poker|league)\b/i.test(combinedTitle)
                    ? 'bar_league'
                    : 'charity';
                combined.push({
                  slug: r.slug,
                  tableCode: tableCodeStr || null,
                  organizationName: r.organization_name || null,
                  eventTitle: r.event_title || null,
                  city: r.city || null,
                  state: r.state || null,
                  eventDate: r.event_date || null,
                  eventMonth: r.event_month ?? null,
                  targetRaiseDollars: r.target_raise_dollars ?? null,
                  suggestedBuyinDollars: r.suggested_buyin_dollars ?? null,
                  tableSponsorDollars: r.table_sponsor_dollars ?? null,
                  expectedPlayers: r.expected_players ?? null,
                  durationHours: r.duration_hours ?? null,
                  cobrandVendorName: r.cobrand_vendor_name || null,
                  prizeMode: r.prize_mode || 'cash_split',
                  rsvpPlayerCount: Number(r.rsvp_player_count || 0),
                  sponsorPledgeCount: Number(r.sponsor_pledge_count || 0),
                  eventType: inferredType,
                  eventUrl: `${base}/charity/${encodeURIComponent(r.slug)}`,
                });
              }
            }
          } catch {
            /* non-fatal charity events lookup */
          }

          if (eventType !== 'charity') {
            try {
              const { data: clockRows, error: clockErr } = await client
                .from('growth_live_clocks')
                .select(
                  'table_code, vertical, event_title, cobrand_vendor_name, max_seats, game_mode, payout_structure, is_public_league, circuit_code, league_city, league_state, qualifying_spots, championship_date, qr_scans_count, updated_at'
                )
                .order('updated_at', { ascending: false })
                .limit(Math.min(200, Math.max(50, fetchCap * 2)));

              if (!clockErr && Array.isArray(clockRows)) {
                for (const row of clockRows) {
                  if (!row || typeof row !== 'object') continue;
                  const cleanTableCode = String(row.table_code || '').trim().toUpperCase();
                  if (!/^[A-Z0-9-]{3,24}$/.test(cleanTableCode) || seenTableCodes.has(cleanTableCode)) {
                    continue;
                  }
                  const rawMeta = Array.isArray(row.payout_structure)
                    ? row.payout_structure.find((x) => x && typeof x === 'object' && x.__clockMeta === true)
                    : null;
                  const meta = rawMeta && typeof rawMeta === 'object' ? rawMeta : {};
                  if (
                    isSyntheticGrowthRecord(
                      cleanTableCode,
                      row.event_title,
                      row.cobrand_vendor_name,
                      row.circuit_code,
                      meta.circuit_code,
                      row.league_city,
                      meta.league_city
                    )
                  ) {
                    continue;
                  }

                  const explicitlyOptedOut =
                    meta.is_public_league === false ||
                    meta.isPublicLeague === false ||
                    (row.is_public_league === false && meta.is_public_league !== true);
                  if (explicitlyOptedOut) continue;

                  const effectiveVertical = inferVerticalFromTableCode(cleanTableCode, row.vertical, meta);
                  const isPublicOptIn =
                    row.is_public_league === true ||
                    meta.is_public_league === true ||
                    effectiveVertical === 'bar_leagues' ||
                    row.vertical === 'bar_leagues';
                  if (!isPublicOptIn) continue;

                  const rawLeagueState = String(row.league_state ?? meta.league_state ?? '').trim();
                  const resolvedStateGuide = rawLeagueState ? getStateCharityGuide(rawLeagueState) : null;
                  const twoLetterLeagueState = !resolvedStateGuide && rawLeagueState
                    ? rawLeagueState.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2)
                    : '';
                  const normalizedLeagueState = resolvedStateGuide
                    ? resolvedStateGuide.code
                    : (twoLetterLeagueState.length === 2 ? twoLetterLeagueState : null);

                  if (stateFilter && normalizedLeagueState !== stateFilter) continue;

                  const qrScansTotal = Math.max(
                    Number.isFinite(Number(row.qr_scans_count)) ? Math.round(Number(row.qr_scans_count)) : 0,
                    Number.isFinite(Number(meta.qr_scans_total)) ? Math.round(Number(meta.qr_scans_total)) : 0
                  );
                  const resolvedCity = row.league_city ?? meta.league_city;
                  const resolvedChampDate = row.championship_date ?? meta.championship_date;
                  const rawRowCircuit = String(row.circuit_code ?? meta.circuit_code ?? '').trim().toUpperCase();
                  const cleanCircuitCode = /^[A-Z0-9_-]{2,32}$/.test(rawRowCircuit) ? rawRowCircuit : null;
                  const inferredClockEventType = effectiveVertical === 'charities' ? 'charity' : 'bar_league';

                  seenTableCodes.add(cleanTableCode);
                  combined.push({
                    slug: cleanTableCode.toLowerCase(),
                    tableCode: cleanTableCode,
                    organizationName: row.cobrand_vendor_name ? String(row.cobrand_vendor_name) : null,
                    eventTitle: row.event_title ? String(row.event_title) : 'Bar Poker League',
                    city: resolvedCity ? String(resolvedCity).trim() : null,
                    state: normalizedLeagueState,
                    eventDate: resolvedChampDate ? String(resolvedChampDate).trim() : null,
                    eventMonth: null,
                    targetRaiseDollars: null,
                    suggestedBuyinDollars: 0,
                    tableSponsorDollars: null,
                    expectedPlayers: Number.isFinite(Number(row.max_seats)) ? Number(row.max_seats) : null,
                    durationHours: null,
                    cobrandVendorName: row.cobrand_vendor_name ? String(row.cobrand_vendor_name) : null,
                    prizeMode: 'free_to_play_league',
                    rsvpPlayerCount: qrScansTotal,
                    sponsorPledgeCount: 0,
                    circuitCode: cleanCircuitCode,
                    vertical: effectiveVertical,
                    eventType: inferredClockEventType,
                    eventUrl: `${base}/league/${encodeURIComponent(cleanTableCode)}`,
                    leaderboardUrl: `${base}/league/${encodeURIComponent(cleanTableCode)}`,
                  });
                }
              }
            } catch {
              /* non-fatal live clocks lookup */
            }
          }

          events = (eventType === 'all'
            ? combined
            : combined.filter((ev) => ev.eventType === eventType)
          ).slice(0, limit);
        }
      } catch {
        events = [];
      }

      const stateGuidance = matchedGuide
        ? {
            code: matchedGuide.code,
            slug: matchedGuide.slug,
            name: matchedGuide.name,
            agencyName: matchedGuide.agencyName,
            agencyUrl: matchedGuide.agencyUrl,
            recommendedPrizeMode: matchedGuide.recommendedPrizeMode,
            summary: matchedGuide.summary,
            organizerChecklist: matchedGuide.organizerChecklist,
            guideUrl: `${base}/guides/charity-poker-by-state/${matchedGuide.slug}`,
            plannerUrl: `${base}/start/charity-poker?state=${matchedGuide.code}`,
            disclaimer: CHARITY_COMPLIANCE_DISCLAIMER,
          }
        : null;

      const payload = {
        totalFound: events.length,
        stateFilter,
        eventTypeFilter: eventType,
        directoryUrl: `${base}/charity`,
        leaguesDirectoryUrl: `${base}/leagues`,
        hostCharityUrl: `${base}/start/charity-poker`,
        hostBarLeagueUrl: `${base}/start/bar-league`,
        creatorKitUrl: `${base}/start/creator`,
        events,
        stateGuidance,
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }

    case 'get_poker_league_standings_and_embed_kit': {
      const rawCode = String(
        args?.code ?? args?.league_code ?? args?.leagueCode ?? args?.circuit_code ?? args?.circuitCode ?? ''
      )
        .trim()
        .toUpperCase();
      const cleanCode = /^[A-Z0-9-]{3,32}$/.test(rawCode) && !isSyntheticGrowthRecord(rawCode)
        ? rawCode
        : 'BL-SEASON';

      const parsedEntrants = Number(args?.entrants_sample ?? args?.entrantsSample);
      const entrantsSample = Number.isFinite(parsedEntrants)
        ? Math.max(4, Math.min(270, Math.round(parsedEntrants)))
        : 24;

      const parsedBounties = Number(args?.bounties_sample ?? args?.bountiesSample);
      const bountiesSample = Number.isFinite(parsedBounties)
        ? Math.max(0, Math.min(20, Math.round(parsedBounties)))
        : 2;

      let leagueTitle = `Smarter.Poker League (${cleanCode})`;
      let vertical = inferVerticalFromTableCode(cleanCode, 'bar_leagues');
      let standings = [];

      try {
        let client = supabase && typeof supabase.from === 'function' ? supabase : null;
        if (!client) {
          const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
          const readKey =
            serviceRoleKeyOrNull('src/lib/mcp/mcpServer') ||
            String(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
          if (supabaseUrl && readKey) {
            client = createSupabaseReadClient(supabaseUrl, readKey, {
              auth: { persistSession: false, autoRefreshToken: false },
            });
          }
        }

        if (client) {
          try {
            let clockQuery = client
              .from('growth_live_clocks')
              .select('table_code, event_title, vertical, circuit_code, payout_structure');
            clockQuery =
              typeof clockQuery.or === 'function'
                ? clockQuery.or(`table_code.eq.${cleanCode},circuit_code.eq.${cleanCode}`)
                : clockQuery.eq('table_code', cleanCode);
            const { data: clockRows, error: clockErr } = await clockQuery.limit(5);
            const validClocks = !clockErr && Array.isArray(clockRows)
              ? clockRows.filter(
                  (c) =>
                    c &&
                    !isSyntheticGrowthRecord(c.table_code, c.event_title, c.circuit_code)
                )
              : [];
            const clockRow =
              validClocks.find((c) => String(c.table_code || '').toUpperCase() === cleanCode) ||
              validClocks[0] ||
              null;
            if (clockRow) {
              const clockMeta = Array.isArray(clockRow.payout_structure)
                ? clockRow.payout_structure.find((x) => x && typeof x === 'object' && x.__clockMeta === true)
                : null;
              if (clockRow.event_title) {
                leagueTitle = String(clockRow.event_title);
              }
              vertical = inferVerticalFromTableCode(
                clockRow.table_code || cleanCode,
                clockRow.vertical,
                clockMeta
              );
            }
          } catch {
            /* non-fatal live clock title lookup */
          }

          let standingsQuery = client
            .from('growth_league_standings')
            .select(
              'league_code, circuit_code, season_label, player_key, display_name, season_points, games_played, wins_count, podiums_count, bounties_won, last_finish_place, last_played_at'
            );
          standingsQuery =
            typeof standingsQuery.or === 'function'
              ? standingsQuery.or(`league_code.eq.${cleanCode},circuit_code.eq.${cleanCode}`)
              : standingsQuery.eq('league_code', cleanCode);
          const { data: standingRows, error: standingErr } = await standingsQuery
            .order('season_points', { ascending: false })
            .order('wins_count', { ascending: false })
            .limit(25);

          if (!standingErr && Array.isArray(standingRows)) {
            const cleanStandingRows = standingRows.filter(
              (row) =>
                row &&
                !isSyntheticGrowthRecord(
                  row.league_code,
                  row.circuit_code,
                  row.player_key,
                  row.display_name,
                  row.season_label
                )
            );
            standings = cleanStandingRows.map((row, idx) => ({
              rank: idx + 1,
              playerKey: row.player_key || `player-${idx + 1}`,
              displayName: row.display_name || `Player ${idx + 1}`,
              playerName: row.display_name || `Player ${idx + 1}`,
              seasonLabel: row.season_label || '2027 Season 1',
              seasonPoints: Number(row.season_points ?? 0),
              totalPoints: Number(row.season_points ?? 0),
              gamesPlayed: Number(row.games_played ?? 0),
              winsCount: Number(row.wins_count ?? 0),
              wins: Number(row.wins_count ?? 0),
              podiumsCount: Number(row.podiums_count ?? 0),
              podiums: Number(row.podiums_count ?? 0),
              bountiesWon: Number(row.bounties_won ?? 0),
              lastFinishPlace: row.last_finish_place ?? null,
              lastPlayedAt: row.last_played_at || null,
            }));
          }
        }
      } catch {
        standings = [];
      }

      const seasonLabel = standings[0]?.seasonLabel || '2027 Season 1';
      const pointsScalePreview = BAR_LEAGUE_POINTS_SCALE.map((basePoints, idx) => {
        const place = idx + 1;
        const calc = calculateLeaguePoints({
          finishPlace: place,
          totalEntrants: entrantsSample,
          bountiesWon: place === 1 ? bountiesSample : 0,
        });
        return {
          place,
          baseScalePoints: basePoints,
          entrantsSample,
          participationPoints: calc.participationPoints,
          placementPoints: calc.placementPoints,
          bountiesWon: calc.bountiesWon,
          bountyPoints: calc.bountyPoints,
          totalPoints: calc.totalPoints,
        };
      });
      const firstPlacePreview = pointsScalePreview[0];

      const encodedCleanCode = encodeURIComponent(cleanCode);
      const urls = {
        leaderboardUrl: `${base}/league/${encodedCleanCode}`,
        recapUrl: `${base}/recap/${encodedCleanCode}`,
        markdownUrl: `${base}/league/${encodedCleanCode}?format=md`,
        embedWidgetUrl: `${base}/embed/league-standings?code=${encodedCleanCode}`,
        tableCheckInUrl: `${base}/table-scan/${encodedCleanCode}`,
        tvClockUrl: `${base}/tv/${encodedCleanCode}`,
        startBarLeagueUrl: `${base}/start/bar-league`,
      };
      const iframeEmbedHtml = `<iframe src="${base}/embed/league-standings?code=${encodedCleanCode}" title="Smarter.Poker Live Poker League Standings" width="100%" height="560" style="border:0;border-radius:12px;overflow:hidden;" loading="lazy"></iframe>`;
      const summary = `${leagueTitle} (${cleanCode} | ${seasonLabel}): ${standings.length} ranked player(s) loaded. Sample ${entrantsSample}-player night awards ${firstPlacePreview.totalPoints} total points for 1st place (${firstPlacePreview.placementPoints} placement + ${firstPlacePreview.participationPoints} attendance + ${firstPlacePreview.bountyPoints} for ${bountiesSample} knockout bounties). Live leaderboard: ${urls.leaderboardUrl} | Official recap: ${urls.recapUrl} | Markdown twin: ${urls.markdownUrl} | Zero-cookie embed: ${urls.embedWidgetUrl}`;

      const payload = {
        tool: 'Smarter.Poker Poker League Season Standings & Iframe Embed Kit',
        code: cleanCode,
        leagueTitle,
        vertical,
        seasonLabel,
        standingsCount: standings.length,
        standings,
        entrantsSample,
        bountiesSample,
        pointsScalePreview,
        urls,
        iframeEmbedHtml,
        summary,
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }

    case 'discover_public_poker_leagues_and_circuits': {
      const rawState = String(args?.state || '').trim();
      const matchedStateGuide = rawState ? getStateCharityGuide(rawState) : null;
      const cleanTwoLetter = !matchedStateGuide && rawState
        ? rawState.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2)
        : '';
      const stateFilter = matchedStateGuide
        ? matchedStateGuide.code
        : (cleanTwoLetter.length === 2 ? cleanTwoLetter : null);

      const rawVertical = String(args?.vertical || 'all').trim().toLowerCase();
      const verticalAliases = {
        bar_leagues: 'bar_leagues',
        bar_league: 'bar_leagues',
        college_corporate: 'college_corporate',
        creators: 'creators',
        creator: 'creators',
        charities: 'charities',
        charity: 'charities',
        poker_clubs: 'poker_clubs',
        poker_club: 'poker_clubs',
        all: 'all',
      };
      const verticalFilter = verticalAliases[rawVertical] || 'all';

      const rawCircuit = String(args?.circuit_code ?? args?.circuitCode ?? '').trim().toUpperCase();
      const circuitFilter = /^[A-Z0-9_-]{2,32}$/.test(rawCircuit) ? rawCircuit : '';

      const parsedLimit = Number(args?.limit);
      const limit = Number.isFinite(parsedLimit)
        ? Math.max(1, Math.min(50, Math.round(parsedLimit)))
        : 20;

      let leagues = [];
      try {
        let client = supabase && typeof supabase.from === 'function' ? supabase : null;
        if (!client) {
          const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
          const readKey =
            serviceRoleKeyOrNull('src/lib/mcp/mcpServer') ||
            String(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
          if (supabaseUrl && readKey) {
            client = createSupabaseReadClient(supabaseUrl, readKey, {
              auth: { persistSession: false, autoRefreshToken: false },
            });
          }
        }

        if (client) {
          const { data: rows, error: rowsErr } = await client
            .from('growth_live_clocks')
            .select(
              'table_code, vertical, event_title, cobrand_vendor_name, max_seats, game_mode, payout_structure, is_public_league, circuit_code, league_city, league_state, qualifying_spots, championship_date, qr_scans_count, updated_at'
            )
            .order('updated_at', { ascending: false })
            .limit(200);

          if (!rowsErr && Array.isArray(rows)) {
            const matched = [];
            for (const row of rows) {
              if (!row || typeof row !== 'object') continue;
              const cleanTableCode = String(row.table_code || '').trim().toUpperCase();
              if (!/^[A-Z0-9-]{3,24}$/.test(cleanTableCode)) continue;

              const rawMeta = Array.isArray(row.payout_structure)
                ? row.payout_structure.find((x) => x && typeof x === 'object' && x.__clockMeta === true)
                : null;
              const meta = rawMeta && typeof rawMeta === 'object' ? rawMeta : {};

              if (
                isSyntheticGrowthRecord(
                  cleanTableCode,
                  row.event_title,
                  row.cobrand_vendor_name,
                  row.circuit_code,
                  meta.circuit_code,
                  row.league_city,
                  meta.league_city
                )
              ) {
                continue;
              }

              const explicitlyOptedOut =
                meta.is_public_league === false ||
                meta.isPublicLeague === false ||
                (row.is_public_league === false && meta.is_public_league !== true);
              if (explicitlyOptedOut) continue;

              const effectiveVertical = inferVerticalFromTableCode(cleanTableCode, row.vertical, meta);

              const isPublicOptIn =
                row.is_public_league === true ||
                meta.is_public_league === true ||
                effectiveVertical === 'bar_leagues' ||
                row.vertical === 'bar_leagues';
              if (!isPublicOptIn) continue;

              if (verticalFilter !== 'all' && effectiveVertical !== verticalFilter) {
                continue;
              }

              const rawLeagueState = String(row.league_state ?? meta.league_state ?? '').trim();
              const resolvedStateGuide = rawLeagueState ? getStateCharityGuide(rawLeagueState) : null;
              const twoLetterLeagueState = !resolvedStateGuide && rawLeagueState
                ? rawLeagueState.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2)
                : '';
              const normalizedLeagueState = resolvedStateGuide
                ? resolvedStateGuide.code
                : (twoLetterLeagueState.length === 2 ? twoLetterLeagueState : null);

              if (stateFilter && normalizedLeagueState !== stateFilter) {
                continue;
              }

              const rawRowCircuit = String(row.circuit_code ?? meta.circuit_code ?? '').trim().toUpperCase();
              const cleanCircuitCode = /^[A-Z0-9_-]{2,32}$/.test(rawRowCircuit) ? rawRowCircuit : null;
              if (circuitFilter && cleanCircuitCode !== circuitFilter) {
                continue;
              }

              const qualifyingSpotsNum = Number(row.qualifying_spots ?? meta.qualifying_spots);
              const qualifyingSpots =
                Number.isFinite(qualifyingSpotsNum) && qualifyingSpotsNum > 0
                  ? Math.round(qualifyingSpotsNum)
                  : null;

              const qrScansTotal = Math.max(
                Number.isFinite(Number(row.qr_scans_count)) ? Math.round(Number(row.qr_scans_count)) : 0,
                Number.isFinite(Number(meta.qr_scans_total)) ? Math.round(Number(meta.qr_scans_total)) : 0
              );

              const resolvedCity = row.league_city ?? meta.league_city;
              const resolvedChampDate = row.championship_date ?? meta.championship_date;

              matched.push({
                tableCode: cleanTableCode,
                eventTitle: row.event_title ? String(row.event_title) : 'Poker League',
                vertical: effectiveVertical,
                cobrandVendorName: row.cobrand_vendor_name ? String(row.cobrand_vendor_name) : null,
                maxSeats: Number.isFinite(Number(row.max_seats)) ? Number(row.max_seats) : 9,
                gameMode: row.game_mode ? String(row.game_mode) : 'tournament',
                circuitCode: cleanCircuitCode,
                city: resolvedCity ? String(resolvedCity).trim() : null,
                state: normalizedLeagueState,
                qualifyingSpots,
                championshipDate: resolvedChampDate ? String(resolvedChampDate).trim() : null,
                qrScansTotal,
                updatedAt: row.updated_at ? String(row.updated_at) : null,
                leaderboardUrl: `${base}/league/${encodeURIComponent(cleanTableCode)}`,
                checkInUrl: `${base}/table-scan/${encodeURIComponent(cleanTableCode)}`,
                embedWidgetUrl: `${base}/embed/league-standings?code=${encodeURIComponent(cleanTableCode)}`,
              });

              if (matched.length >= limit) break;
            }
            leagues = matched;
          }
        }
      } catch {
        leagues = [];
      }

      const directoryUrls = {
        leaguesDirectoryUrl: stateFilter
          ? `${base}/leagues?state=${encodeURIComponent(stateFilter)}`
          : `${base}/leagues`,
        leaguesMarkdownUrl: `${base}/leagues?format=md`,
        startBarLeagueUrl: `${base}/start/bar-league`,
        startCampusLeagueUrl: `${base}/start/campus-league`,
        startCreatorLeagueUrl: `${base}/start/creator`,
      };

      const obsOverlayGuide = {
        compactUrlTemplate: `${base}/tv/BL-SEASON?obs=1`,
        bannerUrlTemplate: `${base}/tv/BL-SEASON?obs=banner`,
      };

      const payload = {
        leaguesCount: leagues.length,
        stateFilter,
        verticalFilter,
        circuitCodeFilter: circuitFilter || null,
        leagues,
        directoryUrls,
        obsOverlayGuide,
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }

    case 'generate_recurring_game_night_kit': {
      const rawVertical = String(args?.vertical || 'home_games').trim().toLowerCase();
      const verticalAliases = {
        home_game: 'home_games',
        'home-game': 'home_games',
        bar_league: 'bar_leagues',
        'bar-league': 'bar_leagues',
        charity: 'charities',
        'charity-poker': 'charities',
        poker_club: 'poker_clubs',
        'poker-club': 'poker_clubs',
        campus_league: 'college_corporate',
        'campus-league': 'college_corporate',
        casino_vendor: 'casino_vendors',
        'casino-vendor': 'casino_vendors',
        creator: 'creators',
        online_player: 'online_players',
        'play-online': 'online_players',
      };
      const resolvedVertical = ALLOWED_VERTICALS.includes(rawVertical)
        ? rawVertical
        : (verticalAliases[rawVertical] || 'home_games');
      const cfg = VERTICAL_CONFIG[resolvedVertical] || VERTICAL_CONFIG.home_games;

      const rawRecurrence = String(args?.recurrence || 'weekly').trim().toLowerCase();
      const cleanRecurrence = ['weekly', 'biweekly', 'monthly'].includes(rawRecurrence)
        ? rawRecurrence
        : 'weekly';

      const rawDay = String(args?.dayOfWeek ?? args?.day_of_week ?? '').trim();
      const dayLookup = {
        monday: 'Monday',
        mon: 'Monday',
        tuesday: 'Tuesday',
        tue: 'Tuesday',
        tues: 'Tuesday',
        wednesday: 'Wednesday',
        wed: 'Wednesday',
        thursday: 'Thursday',
        thu: 'Thursday',
        thur: 'Thursday',
        thurs: 'Thursday',
        friday: 'Friday',
        fri: 'Friday',
        saturday: 'Saturday',
        sat: 'Saturday',
        sunday: 'Sunday',
        sun: 'Sunday',
      };
      const cleanDayOfWeek = dayLookup[rawDay.toLowerCase()] || (rawDay ? rawDay.slice(0, 24) : 'Thursday');

      const rawNames = Array.isArray(args?.playerNames ?? args?.player_names)
        ? (args.playerNames ?? args.player_names)
        : [];
      const cleanedPlayerNames = rawNames
        .map((n) => String(n ?? '').replace(/[\u2013\u2014]/g, '-').trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 500);

      const parsedExpected = Number(args?.expectedPlayers ?? args?.expected_players);
      const baseExpected = Number.isFinite(parsedExpected)
        ? Math.max(2, Math.min(500, Math.round(parsedExpected)))
        : 9;
      const expectedPlayers = Math.max(baseExpected, Math.min(500, cleanedPlayerNames.length || baseExpected));

      const parsedMaxSeats = Number(args?.maxSeatsPerTable ?? args?.max_seats_per_table);
      const maxSeatsPerTable = Number.isFinite(parsedMaxSeats)
        ? Math.max(6, Math.min(10, Math.round(parsedMaxSeats)))
        : 9;

      const parsedBuyIn = Number(args?.buyInDollars ?? args?.buy_in_dollars);
      const buyInDollars = Number.isFinite(parsedBuyIn)
        ? Math.max(0, Math.min(10000, Math.round(parsedBuyIn)))
        : (resolvedVertical === 'bar_leagues' ? 0 : 40);

      const rawCode = String(args?.tableCode ?? args?.table_code ?? '').trim().toUpperCase();
      const validExistingCode = /^(?:HG|PC|CH|CP|OP|CV|VN|CC|CM|BL|CR)-[A-Z0-9]{4,16}$/i.test(rawCode)
        ? rawCode
        : '';
      const resolvedTableCode = validExistingCode || generateTableCode(resolvedVertical);

      const rawTitle = String(args?.gameTitle ?? args?.game_title ?? '')
        .replace(/[\u2013\u2014]/g, '-')
        .trim()
        .slice(0, 120);
      const recurrenceLabel =
        cleanRecurrence === 'biweekly'
          ? 'Biweekly'
          : cleanRecurrence === 'monthly'
            ? 'Monthly'
            : 'Weekly';
      const gameTitle = rawTitle || `${recurrenceLabel} ${cleanDayOfWeek} ${cfg.label} (${resolvedTableCode})`;

      const targetHours =
        resolvedVertical === 'bar_leagues' ||
        resolvedVertical === 'college_corporate' ||
        resolvedVertical === 'creators' ||
        resolvedVertical === 'online_players'
          ? 2.5
          : 3.5;
      const smallestChip =
        buyInDollars >= 100 || resolvedVertical === 'charities' || resolvedVertical === 'poker_clubs'
          ? 100
          : 25;
      const planCalc = calculateHomeGamePlan({
        players: Math.min(180, expectedPlayers),
        buyIn: Math.max(5, buyInDollars || 20),
        durationHours: targetHours,
        smallestChip,
        rebuysExpected: buyInDollars > 0 ? Math.round(Math.min(180, expectedPlayers) * 0.3) : 0,
      });
      const tablesNeeded = Math.max(1, Math.ceil(expectedPlayers / maxSeatsPerTable));

      const initialAssignments = cleanedPlayerNames.map((displayName, idx) => ({
        playerKey: `player-${idx + 1}-${displayName.toLowerCase().replace(/[^a-z0-9]+/g, '') || idx + 1}`,
        displayName,
        tableNumber: Math.floor(idx / maxSeatsPerTable) + 1,
        seatNumber: (idx % maxSeatsPerTable) + 1,
      }));
      const seatDraw = assignAndBalanceMultiTableSeats({
        existingAssignments: initialAssignments,
        maxPerTable: maxSeatsPerTable,
      });

      const encodedCode = encodeURIComponent(resolvedTableCode);
      const icsSubscriptionUrl = `${base}/api/calendar/charity-event.ics?code=${encodedCode}&recurrence=${encodeURIComponent(cleanRecurrence)}`;
      const printable4UpTableTentUrl = `${base}/table-tent/${encodedCode}?layout=4up`;
      const rescueSeats = Math.max(2, Math.min(9, maxSeatsPerTable));
      const rainoutRescueClubArenaUrl = `${base}/hub/club-arena?rescue=1&table=${encodedCode}&auto=1&format=NLH&players=${rescueSeats}&horses=1${gameTitle ? `&title=${encodeURIComponent(gameTitle)}` : ''}`;
      const organizerLaunchUrl = `${base}${cfg.startPath}`;
      const tableCheckInUrl = `${base}/table-scan/${encodedCode}`;
      const tvClockUrl = `${base}/tv/${encodedCode}`;
      const leaderboardUrl = `${base}/league/${encodedCode}`;

      const buyInLabel = buyInDollars > 0 ? `$${buyInDollars} Buy-In` : 'No-Cost Entry';
      const rollCallBlastText = [
        `${gameTitle} (${recurrenceLabel} ${cleanDayOfWeek}s | ${buyInLabel})`,
        `Seats Open: ${expectedPlayers} (${tablesNeeded}x ${maxSeatsPerTable}-Max Balanced Table${tablesNeeded === 1 ? '' : 's'})`,
        `Claim Your Seat & Live Pocket Blind Clock: ${tableCheckInUrl}`,
        `Add ${recurrenceLabel} Calendar Reminder (.ics): ${icsSubscriptionUrl}`,
        `Weather / Travel Backup Online Table: ${rainoutRescueClubArenaUrl}`,
      ].join('\n');

      const blindStructurePreview = {
        targetDurationHours: targetHours,
        tablesNeeded,
        maxSeatsPerTable,
        startingStack: planCalc.startingStack,
        levelMinutes: planCalc.levelMinutes,
        chipsPerPlayer: planCalc.chipsPerPlayer,
        blindLevels: planCalc.blindLevels,
        projectedPrizePoolDollars: buyInDollars > 0 ? planCalc.totalPrizePool : 0,
        payouts: buyInDollars > 0 ? planCalc.payouts : [],
      };

      const urls = {
        organizerLaunchUrl,
        icsSubscriptionUrl,
        printable4UpTableTentUrl,
        rainoutRescueClubArenaUrl,
        tableCheckInUrl,
        tvClockUrl,
        leaderboardUrl,
      };

      const payload = {
        tool: 'Smarter.Poker Recurring Poker Game-Night Organizer Kit',
        vertical: resolvedVertical,
        verticalLabel: cfg.label,
        tableCode: resolvedTableCode,
        isPreviewCode: !validExistingCode,
        gameTitle,
        expectedPlayers,
        maxSeatsPerTable,
        tablesNeeded,
        buyInDollars,
        recurrence: cleanRecurrence,
        dayOfWeek: cleanDayOfWeek,
        blindStructurePreview,
        seatDraw,
        icsSubscriptionUrl,
        printable4UpTableTentUrl,
        rainoutRescueClubArenaUrl,
        organizerLaunchUrl,
        tableCheckInUrl,
        tvClockUrl,
        leaderboardUrl,
        urls,
        rollCallBlastText,
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }

    case 'plan_poker_club_migration_and_local_demand': {
      const rawPlatform = String(args?.sourcePlatform ?? args?.source_platform ?? 'other')
        .trim()
        .toLowerCase()
        .replace(/[\s_-]+/g, '');
      const platformAliases = {
        pokerrrr2: 'pokerrrr2',
        pokerrrr: 'pokerrrr2',
        clubgg: 'clubgg',
        pokerbros: 'pokerbros',
        pokernow: 'pokernow',
        meetup: 'meetup',
        pokeratlas: 'pokeratlas',
        tablecaptain: 'pokeratlas',
        bravo: 'pokeratlas',
        excel: 'excel',
        csv: 'excel',
        tsv: 'excel',
        googlesheets: 'excel',
        spreadsheet: 'excel',
        other: 'other',
      };
      const sourcePlatform = platformAliases[rawPlatform] || 'other';

      const rawVertical = String(args?.vertical || 'home_games').trim().toLowerCase();
      const verticalRouteMap = {
        home_games: { key: 'home_games', configKey: 'home_games', startPath: '/start/home-game', label: 'Home Game Host Kit' },
        home_game: { key: 'home_games', configKey: 'home_games', startPath: '/start/home-game', label: 'Home Game Host Kit' },
        'home-game': { key: 'home_games', configKey: 'home_games', startPath: '/start/home-game', label: 'Home Game Host Kit' },
        bar_leagues: { key: 'bar_leagues', configKey: 'bar_leagues', startPath: '/start/bar-league', label: 'Bar & Pub Poker League Suite' },
        bar_league: { key: 'bar_leagues', configKey: 'bar_leagues', startPath: '/start/bar-league', label: 'Bar & Pub Poker League Suite' },
        'bar-league': { key: 'bar_leagues', configKey: 'bar_leagues', startPath: '/start/bar-league', label: 'Bar & Pub Poker League Suite' },
        poker_clubs: { key: 'poker_clubs', configKey: 'poker_clubs', startPath: '/start/poker-club', label: 'Poker Club & Cardroom Floor Suite' },
        poker_club: { key: 'poker_clubs', configKey: 'poker_clubs', startPath: '/start/poker-club', label: 'Poker Club & Cardroom Floor Suite' },
        'poker-club': { key: 'poker_clubs', configKey: 'poker_clubs', startPath: '/start/poker-club', label: 'Poker Club & Cardroom Floor Suite' },
        charities: { key: 'charities', configKey: 'charities', startPath: '/start/charity-poker', label: 'Charity Poker Gala & Sponsor Suite' },
        charity: { key: 'charities', configKey: 'charities', startPath: '/start/charity-poker', label: 'Charity Poker Gala & Sponsor Suite' },
        'charity-poker': { key: 'charities', configKey: 'charities', startPath: '/start/charity-poker', label: 'Charity Poker Gala & Sponsor Suite' },
        campus_clubs: { key: 'campus_clubs', configKey: 'college_corporate', startPath: '/start/campus-league', label: 'Campus & Corporate Poker Club Suite' },
        campus_league: { key: 'campus_clubs', configKey: 'college_corporate', startPath: '/start/campus-league', label: 'Campus & Corporate Poker Club Suite' },
        college_corporate: { key: 'campus_clubs', configKey: 'college_corporate', startPath: '/start/campus-league', label: 'Campus & Corporate Poker Club Suite' },
        casino_vendors: { key: 'casino_vendors', configKey: 'casino_vendors', startPath: '/start/casino-vendor', label: 'Casino Event & Equipment Vendor Suite' },
        casino_vendor: { key: 'casino_vendors', configKey: 'casino_vendors', startPath: '/start/casino-vendor', label: 'Casino Event & Equipment Vendor Suite' },
        creators: { key: 'creators', configKey: 'creators', startPath: '/start/creator', label: 'Creator, Streamer & Dealer Ambassador Suite' },
        creator: { key: 'creators', configKey: 'creators', startPath: '/start/creator', label: 'Creator, Streamer & Dealer Ambassador Suite' },
      };
      const verticalMeta = verticalRouteMap[rawVertical] || verticalRouteMap.home_games;

      const cleanCity = String(args?.city || '')
        .replace(/[\u2013\u2014]/g, '-')
        .trim()
        .slice(0, 80);
      const rawState = String(args?.state || '').trim();
      const stateGuide = rawState ? getStateCharityGuide(rawState) : null;
      const twoLetterState = !stateGuide && rawState
        ? rawState.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2)
        : '';
      const cleanState = stateGuide
        ? stateGuide.code
        : (twoLetterState.length === 2 ? twoLetterState : '');

      const parsedPlayers = Number(args?.playerCount ?? args?.player_count);
      const playerCount = Number.isFinite(parsedPlayers)
        ? Math.max(2, Math.min(5000, Math.round(parsedPlayers)))
        : 18;
      const tablesNeeded = Math.max(1, Math.ceil(playerCount / 9));

      // 1. Live poker_venues + growth_venue_demand lookup with deterministic offline fallback
      let demandSource = 'deterministic_offline_fallback';
      let liveVenuesCount = 0;
      let unclaimedVenuesCount = 0;
      let verifiedDemandSignals = 0;
      let claimAlertReadyRooms = 0;
      let matchedVenuesSample = [];

      try {
        let client = supabase && typeof supabase.from === 'function' ? supabase : null;
        if (!client) {
          const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
          const readKey =
            serviceRoleKeyOrNull('src/lib/mcp/mcpServer') ||
            String(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
          if (supabaseUrl && readKey) {
            client = createSupabaseReadClient(supabaseUrl, readKey, {
              auth: { persistSession: false, autoRefreshToken: false },
            });
          }
        }

        if (client) {
          let vQuery = client
            .from('poker_venues')
            .select('id, name, slug, city, state, venue_type, poker_tables, is_claimed, commander_enabled');
          if (typeof vQuery.eq === 'function') vQuery = vQuery.eq('is_active', true);
          if (cleanState && typeof vQuery.eq === 'function') vQuery = vQuery.eq('state', cleanState);
          if (cleanCity && typeof vQuery.ilike === 'function') vQuery = vQuery.ilike('city', `%${cleanCity}%`);
          if (typeof vQuery.limit === 'function') vQuery = vQuery.limit(100);

          const vRes = await Promise.race([
            Promise.resolve(vQuery).catch(() => ({ data: null, error: true })),
            new Promise((resolve) => setTimeout(() => resolve({ data: null, error: true }), 2500)),
          ]);

          if (!vRes?.error && Array.isArray(vRes?.data)) {
            demandSource = 'live_supabase';
            const cityLower = cleanCity.toLowerCase();
            const filteredVenues = vRes.data.filter((v) => {
              if (!v || typeof v !== 'object') return false;
              if (isSyntheticGrowthRecord(v.name, v.slug, v.city)) return false;
              if (cleanState && String(v.state || '').toUpperCase() !== cleanState) return false;
              if (cityLower && !String(v.city || '').toLowerCase().includes(cityLower)) return false;
              return true;
            });
            liveVenuesCount = filteredVenues.length;
            unclaimedVenuesCount = filteredVenues.filter((v) => !v.is_claimed && !v.commander_enabled).length;
            matchedVenuesSample = filteredVenues.slice(0, 5).map((v) => ({
              id: v.id ?? null,
              name: v.name || 'Listed Poker Venue',
              slug: v.slug || null,
              city: v.city || cleanCity || null,
              state: v.state || cleanState || null,
              pokerTables: Number(v.poker_tables) > 0 ? Number(v.poker_tables) : null,
              isClaimed: Boolean(v.is_claimed || v.commander_enabled),
            }));

            const venueKeys = filteredVenues
              .map((v) => (v.slug ? `venue:${String(v.slug).toLowerCase()}` : ''))
              .filter(Boolean)
              .slice(0, 50);

            let dQuery = client
              .from('growth_venue_demand')
              .select('venue_key, venue_name, venue_slug, city, state, player_request_count, claim_alert_ready');
            if (venueKeys.length > 0 && typeof dQuery.in === 'function') {
              // in-list: bounded to <= 50 venue keys (.slice(0, 50) above and inline)
              dQuery = dQuery.in('venue_key', venueKeys.slice(0, 50));
            } else if (cleanState && typeof dQuery.eq === 'function') {
              dQuery = dQuery.eq('state', cleanState);
            }
            if (typeof dQuery.limit === 'function') dQuery = dQuery.limit(100);

            const dRes = await Promise.race([
              Promise.resolve(dQuery).catch(() => ({ data: null, error: true })),
              new Promise((resolve) => setTimeout(() => resolve({ data: null, error: true }), 2000)),
            ]);

            if (!dRes?.error && Array.isArray(dRes?.data)) {
              const venueKeySet = new Set(venueKeys);
              for (const d of dRes.data) {
                if (!d || typeof d !== 'object') continue;
                if (isSyntheticGrowthRecord(d.venue_key, d.venue_name, d.venue_slug, d.city)) continue;
                const matchesKey = venueKeySet.size > 0 && venueKeySet.has(String(d.venue_key || ''));
                const matchesGeo =
                  (!cleanState || String(d.state || '').toUpperCase() === cleanState) &&
                  (!cityLower || String(d.city || '').toLowerCase().includes(cityLower));
                if (matchesKey || (venueKeySet.size === 0 && matchesGeo)) {
                  const reqCount = Number(d.player_request_count || 0);
                  if (Number.isFinite(reqCount) && reqCount > 0) verifiedDemandSignals += reqCount;
                  if (d.claim_alert_ready) claimAlertReadyRooms += 1;
                }
              }
            }
          }
        }
      } catch {
        demandSource = 'deterministic_offline_fallback';
      }

      const HIGH_VOLUME_STATES = new Set(['TX', 'CA', 'FL', 'NV', 'PA', 'IL', 'MI', 'NJ', 'OH', 'OK', 'AZ', 'WA']);
      if (demandSource !== 'live_supabase') {
        const baseStateRooms = cleanState
          ? (HIGH_VOLUME_STATES.has(cleanState) ? 24 : 8)
          : 500;
        liveVenuesCount = cleanCity ? Math.max(1, Math.round(baseStateRooms * 0.25)) : baseStateRooms;
        unclaimedVenuesCount = Math.max(1, Math.round(liveVenuesCount * 0.65));
      }
      const baselineDemandFloor = Math.max(6, Math.round(playerCount * 1.5) + liveVenuesCount * 2);
      const estimatedLocalDemandSignals = verifiedDemandSignals > 0 ? verifiedDemandSignals : baselineDemandFloor;

      // 2. Parse optional rawStandingsSample CSV/TSV lines into normalized standings + championship cutline
      const rawSample = String(args?.rawStandingsSample ?? args?.raw_standings_sample ?? '').trim();
      const parsedStandingsRows = [];
      if (rawSample) {
        const lines = rawSample
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(0, 250);

        for (let idx = 0; idx < lines.length; idx += 1) {
          const line = lines[idx];
          const delim = line.includes('\t')
            ? '\t'
            : line.includes(',')
              ? ','
              : line.includes(';')
                ? ';'
                : line.includes('|')
                  ? '|'
                  : ',';
          const cols = line.split(delim).map((c) => c.replace(/^["']|["']$/g, '').trim());
          if (cols.length < 2) continue;

          // Detect [Rank, Name, Points, Games?] vs [Name, Points, Games?]
          let nameCol = cols[0];
          let pointsCol = cols[1];
          let gamesCol = cols[2] ?? '';
          if (/^\d+\.?$/.test(cols[0]) && cols.length >= 3 && !/^\d+(\.\d+)?$/.test(cols[1])) {
            nameCol = cols[1];
            pointsCol = cols[2];
            gamesCol = cols[3] ?? '';
          }

          const cleanPoints = Number(String(pointsCol || '').replace(/[^0-9.-]/g, ''));
          if (
            idx === 0 &&
            (!Number.isFinite(cleanPoints) || /^(?:points|pts|score|total|chips)$/i.test(String(pointsCol || '')))
          ) {
            continue;
          }
          const playerName = String(nameCol || '').replace(/[\u2013\u2014]/g, '-').trim().slice(0, 64);
          if (!playerName || !Number.isFinite(cleanPoints) || isSyntheticGrowthRecord(playerName)) continue;

          const parsedGames = Number(String(gamesCol || '').replace(/[^0-9]/g, ''));
          const eventsPlayed = Number.isFinite(parsedGames) && parsedGames > 0 ? Math.round(parsedGames) : 1;
          parsedStandingsRows.push({
            playerName,
            points: Math.round(cleanPoints * 100) / 100,
            eventsPlayed,
          });
        }
      }

      parsedStandingsRows.sort(
        (a, b) =>
          b.points - a.points ||
          b.eventsPlayed - a.eventsPlayed ||
          a.playerName.localeCompare(b.playerName)
      );

      const effectiveRosterCount = parsedStandingsRows.length > 0
        ? Math.max(parsedStandingsRows.length, playerCount)
        : playerCount;
      const qualifyingSpots = parsedStandingsRows.length > 0
        ? Math.max(1, Math.min(parsedStandingsRows.length, Math.min(18, Math.ceil(parsedStandingsRows.length * 0.4))))
        : Math.max(3, Math.min(18, Math.ceil(effectiveRosterCount * 0.25)));

      const standingsPreview = parsedStandingsRows.map((row, i) => ({
        rank: i + 1,
        playerName: row.playerName,
        points: row.points,
        eventsPlayed: row.eventsPlayed,
        qualifiedForChampionship: i + 1 <= qualifyingSpots,
        onBubble: i + 1 === qualifyingSpots + 1,
      }));

      const cutlineEntry = standingsPreview[qualifyingSpots - 1] || null;
      const bubbleEntry = standingsPreview[qualifyingSpots] || null;
      const championshipCutline = {
        qualifyingSpots,
        totalPlayersParsed: standingsPreview.length,
        cutlinePoints: cutlineEntry ? cutlineEntry.points : null,
        leaderName: standingsPreview[0]?.playerName || null,
        leaderPoints: standingsPreview[0]?.points ?? null,
        bubblePlayer: bubbleEntry ? bubbleEntry.playerName : null,
        bubblePointsGap:
          cutlineEntry && bubbleEntry
            ? Math.max(0, Math.round((cutlineEntry.points - bubbleEntry.points) * 100) / 100)
            : null,
      };

      // 3. Platform-specific migration steps & ready-to-open migration links
      const platformMigrationNotes = {
        pokerrrr2: {
          sourceLabel: 'Pokerrrr 2',
          keyUpgrade: 'Eliminate Per-Table Hosting Costs And Unlock Zero-Download Browser Play + Smart-TV Live Blind Clocks.',
        },
        clubgg: {
          sourceLabel: 'ClubGG',
          keyUpgrade: 'Pair Private Online Club Tables (18+ Play Credits) With Live In-Person QR Check-Ins And Printable Table-Tents.',
        },
        pokerbros: {
          sourceLabel: 'PokerBros',
          keyUpgrade: 'Run Instant Browser Private Club Tables Without App-Store Friction Plus Built-In Hand Replay And GTO Study Tools.',
        },
        pokernow: {
          sourceLabel: 'PokerNow',
          keyUpgrade: 'Upgrade Ephemeral Table Links To Persistent Club Rosters, Season Points Leaderboards, And Full-Screen TV Clocks.',
        },
        meetup: {
          sourceLabel: 'Meetup',
          keyUpgrade: 'Replace Paid Monthly Organizer Subscriptions With $0 Two-Way SMS Waitlists, TV Blind Timers, And QR Table-Tents.',
        },
        pokeratlas: {
          sourceLabel: 'PokerAtlas / Legacy Floor Hardware',
          keyUpgrade: 'Run Podium Waitlists And 4K TV Clocks On Standard iPads And Smart TVs Plus Capture Local Reverse-Demand Signals.',
        },
        excel: {
          sourceLabel: 'Excel / Google Sheets Standings',
          keyUpgrade: 'Import CSV/TSV Standings Directly Into A Live Public Season Leaderboard With Zero-Cookie Website Embeds.',
        },
        other: {
          sourceLabel: 'Existing Group Chat Or Club Tool',
          keyUpgrade: 'Unify Live TV Blind Clocks, Mobile QR Seat Check-In, Season Standings, And Online Rainout Backup Tables At $0.',
        },
      };
      const platformGuide = platformMigrationNotes[sourcePlatform] || platformMigrationNotes.other;

      const startParams = new URLSearchParams();
      if (cleanCity) startParams.set('city', cleanCity);
      if (cleanState) startParams.set('state', cleanState);
      startParams.set('from', sourcePlatform);
      startParams.set('players', String(playerCount));
      const startMigrationUrl = `${base}${verticalMeta.startPath}?${startParams.toString()}`;

      const arenaPlayers = Math.max(2, Math.min(9, playerCount));
      const rawRescueTitle = String(
        args?.title ??
          args?.clubTitle ??
          args?.club_title ??
          args?.clubName ??
          args?.club_name ??
          args?.gameTitle ??
          args?.game_title ??
          (cleanCity ? `${cleanCity} ${verticalMeta.label}` : verticalMeta.label)
      )
        .replace(/[\u2013\u2014]/g, '-')
        .trim()
        .slice(0, 100);
      const clubArenaRescueUrl = `${base}/hub/club-arena?rescue=1&auto=1&format=NLH&players=${arenaPlayers}&horses=1${rawRescueTitle ? `&title=${encodeURIComponent(rawRescueTitle)}` : ''}`;
      const leaguesDirectoryUrl = cleanState
        ? `${base}/leagues?state=${encodeURIComponent(cleanState)}`
        : `${base}/leagues`;
      const embedState = cleanState || 'TX';
      const localPokerNightsEmbedUrl = `${base}/embed/local-poker-nights?state=${encodeURIComponent(embedState)}`;

      const migrationLinks = {
        startMigrationUrl,
        clubArenaRescueUrl,
        leaguesDirectoryUrl,
        localPokerNightsEmbedUrl,
      };

      const payload = {
        tool: 'Smarter.Poker Club Migration, Standings Import & Local Demand Planner',
        sourcePlatform,
        sourcePlatformLabel: platformGuide.sourceLabel,
        keyUpgrade: platformGuide.keyUpgrade,
        vertical: verticalMeta.key,
        verticalLabel: verticalMeta.label,
        city: cleanCity || null,
        state: cleanState || null,
        playerCount,
        tablesNeeded,
        localDemand: {
          source: demandSource,
          listedVenuesCount: liveVenuesCount,
          unclaimedVenuesCount,
          verifiedDemandSignals,
          estimatedLocalDemandSignals,
          claimAlertReadyRooms,
          matchedVenuesSample,
        },
        standingsPreview,
        championshipCutline,
        migrationLinks,
        startMigrationUrl,
        clubArenaRescueUrl,
        leaguesDirectoryUrl,
        localPokerNightsEmbedUrl,
      };

      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }

    case 'plan_charity_gala_with_nonprofit_benchmarks': {
      const organizationName =
        String(args?.organization_name ?? args?.organizationName ?? '501(c)(3) Nonprofit Gala')
          .replace(/[\u2013\u2014]/g, '-')
          .trim()
          .slice(0, 120) || '501(c)(3) Nonprofit Gala';
      const cleanCity = String(args?.city || '')
        .replace(/[\u2013\u2014]/g, '-')
        .trim()
        .slice(0, 80);

      const rawState = String(args?.state || '').trim();
      const matchedStateGuide = rawState ? getStateCharityGuide(rawState) : null;
      const cleanTwoLetter = !matchedStateGuide && rawState
        ? rawState.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2)
        : '';
      const effectiveGuide =
        matchedStateGuide ||
        (cleanTwoLetter ? getStateCharityGuide(cleanTwoLetter) : null) ||
        getStateCharityGuide('TX');
      const resolvedStateCode = matchedStateGuide
        ? matchedStateGuide.code
        : cleanTwoLetter.length === 2
          ? cleanTwoLetter
          : effectiveGuide.code;

      const govRegulatorFallbackByCode = {
        DC: 'https://otr.cfo.dc.gov/',
        MA: 'https://www.mass.gov/orgs/massachusetts-state-lottery-commission',
        MD: 'https://www.marylandattorneygeneral.gov/',
        NH: 'https://www.doj.nh.gov/bureaus/charitable-trusts',
      };
      const officialGovRegulatorUrl = String(effectiveGuide.agencyUrl || '').includes('.gov')
        ? effectiveGuide.agencyUrl
        : govRegulatorFallbackByCode[effectiveGuide.code] || effectiveGuide.agencyUrl;

      const rawExpectedPlayers = Number(args?.expected_players ?? args?.expectedPlayers);
      const expectedPlayers = Number.isFinite(rawExpectedPlayers)
        ? Math.max(10, Math.min(2000, Math.round(rawExpectedPlayers)))
        : 72;
      const tablesNeeded = Math.max(1, Math.ceil(expectedPlayers / 9));

      const rawSponsors = args?.table_sponsors_count ?? args?.tableSponsorsCount;
      const parsedSponsors = rawSponsors !== undefined && rawSponsors !== null ? Number(rawSponsors) : NaN;
      const tableSponsorsCount = Number.isFinite(parsedSponsors)
        ? Math.max(0, Math.min(250, Math.round(parsedSponsors)))
        : tablesNeeded;

      const rawTargetRaise = Number(args?.target_raise_dollars ?? args?.targetRaiseDollars);
      const hasTargetRaise = Number.isFinite(rawTargetRaise) && rawTargetRaise > 0;
      const targetRaiseInput = hasTargetRaise
        ? Math.max(500, Math.min(1000000, Math.round(rawTargetRaise)))
        : null;

      const rebuyRate = 0.45;
      const rebuyAddonMultiplier = 1.45;
      const prizeMode = effectiveGuide.recommendedPrizeMode || 'prize_in_kind';
      const entryRetainFraction = prizeMode === 'prize_in_kind' ? 1.0 : 0.6;

      const tableSponsorPricingTiers = [
        {
          id: 'silver_table',
          tier: 'Silver Table Sponsor',
          priceDollars: 250,
          includes: 'Branded 4-Up QR Table Tent Logo And 1 Complimentary Gala Player Seat',
        },
        {
          id: 'gold_felt',
          tier: 'Gold Felt Sponsor',
          priceDollars: 500,
          includes: 'Full Table Felt And Smart TV Clock Sponsor Banner Plus 2 Complimentary VIP Seats',
        },
        {
          id: 'presenting_title',
          tier: 'Presenting Title Gala Sponsor',
          priceDollars: 1500,
          includes: 'Headline Logo On Live TV Blind Clock, Event Flyer And Full 9-Seat VIP Table',
        },
      ];

      const recommendedTableSponsorDollars = targetRaiseInput && targetRaiseInput >= 15000 ? 500 : 350;
      const projectedSponsorRevenueDollars = tableSponsorsCount * recommendedTableSponsorDollars;

      let recommendedBuyInDollars = 100;
      if (targetRaiseInput !== null) {
        const neededFromEntries = Math.max(0, targetRaiseInput - projectedSponsorRevenueDollars);
        if (neededFromEntries === 0) {
          recommendedBuyInDollars = 75;
        } else {
          const rawBuyIn =
            neededFromEntries / Math.max(1, expectedPlayers * rebuyAddonMultiplier * entryRetainFraction);
          recommendedBuyInDollars = Math.max(25, Math.min(2500, Math.ceil(rawBuyIn / 5) * 5));
        }
      }

      const baseCharityPlan = calculateCharityPlan({
        expectedPlayers,
        buyIn: recommendedBuyInDollars,
        durationHours: 3.5,
        rebuyRate,
        tableSponsorPrice: recommendedTableSponsorDollars,
        charityRetainPct: Math.round(entryRetainFraction * 100),
        prizeMode,
      });

      const dealersNeeded =
        Number(baseCharityPlan?.dealersNeeded) > 0
          ? Number(baseCharityPlan.dealersNeeded)
          : tablesNeeded + Math.max(1, Math.ceil(tablesNeeded / 4));
      const grossEntryAndRebuyDollars = Math.round(
        expectedPlayers * recommendedBuyInDollars * rebuyAddonMultiplier
      );
      const prizePoolDollars =
        prizeMode === 'prize_in_kind'
          ? 0
          : Math.round(grossEntryAndRebuyDollars * (1 - entryRetainFraction));
      const netFromEntriesDollars = grossEntryAndRebuyDollars - prizePoolDollars;
      const projectedNetCharityRaiseDollars = netFromEntriesDollars + projectedSponsorRevenueDollars;
      const projectedGrossReceiptsDollars = grossEntryAndRebuyDollars + projectedSponsorRevenueDollars;
      const netToCharityPct =
        projectedGrossReceiptsDollars > 0
          ? Math.round((projectedNetCharityRaiseDollars / projectedGrossReceiptsDollars) * 1000) / 10
          : 100;

      let upcomingPublicCharityEvents = [];
      let eventsSource = 'deterministic_offline_fallback';
      try {
        let client = supabase && typeof supabase.from === 'function' ? supabase : null;
        if (!client) {
          const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
          const readKey =
            serviceRoleKeyOrNull('src/lib/mcp/mcpServer') ||
            String(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
          if (supabaseUrl && readKey) {
            client = createSupabaseReadClient(supabaseUrl, readKey, {
              auth: { persistSession: false, autoRefreshToken: false },
            });
          }
        }

        if (client) {
          let cQuery = client
            .from('growth_charity_events')
            .select(
              'slug, table_code, organization_name, event_title, city, state, event_date, event_month, target_raise_dollars, suggested_buyin_dollars, table_sponsor_dollars, expected_players, prize_mode, rsvp_player_count, sponsor_pledge_count, cobrand_vendor_name, is_public'
            );
          if (typeof cQuery.eq === 'function') cQuery = cQuery.eq('is_public', true);
          if (matchedStateGuide && typeof cQuery.in === 'function') {
            const stateVariants = [
              matchedStateGuide.code,
              matchedStateGuide.code.toLowerCase(),
              matchedStateGuide.name,
              matchedStateGuide.slug,
            ];
            // in-list: bounded 4 static state identifier variants from STATE_CHARITY_GUIDES
            cQuery = cQuery.in('state', stateVariants.slice(0, 4));
          } else if (rawState && cleanTwoLetter.length === 2 && typeof cQuery.eq === 'function') {
            cQuery = cQuery.eq('state', cleanTwoLetter);
          }
          if (typeof cQuery.order === 'function') cQuery = cQuery.order('event_date', { ascending: true });
          if (typeof cQuery.limit === 'function') cQuery = cQuery.limit(25);

          const cRes = await Promise.race([
            Promise.resolve(cQuery).catch(() => ({ data: null, error: true })),
            new Promise((resolve) => setTimeout(() => resolve({ data: null, error: true }), 2500)),
          ]);

          if (!cRes?.error && Array.isArray(cRes?.data)) {
            eventsSource = 'live_supabase';
            const todayIso = new Date().toISOString().slice(0, 10);
            upcomingPublicCharityEvents = cRes.data
              .filter((r) => {
                if (!r || r.is_public === false || !r.slug) return false;
                if (
                  isSyntheticGrowthRecord(
                    r.slug,
                    r.table_code,
                    r.organization_name,
                    r.event_title,
                    r.cobrand_vendor_name,
                    r.city
                  )
                ) {
                  return false;
                }
                if (r.event_date && /^\d{4}-\d{2}-\d{2}/.test(String(r.event_date))) {
                  if (String(r.event_date).slice(0, 10) < todayIso) return false;
                }
                return true;
              })
              .slice(0, 10)
              .map((r) => ({
                slug: r.slug,
                tableCode: r.table_code || null,
                organizationName: r.organization_name || '501(c)(3) Fundraiser',
                eventTitle: r.event_title || r.organization_name || 'Charity Poker Fundraiser',
                city: r.city || null,
                state: r.state || resolvedStateCode,
                eventDate: r.event_date || null,
                eventMonth: r.event_month || null,
                suggestedBuyInDollars: Number(r.suggested_buyin_dollars) || null,
                targetRaiseDollars: Number(r.target_raise_dollars) || null,
                expectedPlayers: Number(r.expected_players) || null,
                prizeMode: r.prize_mode || prizeMode,
                eventUrl: `${base}/charity/${encodeURIComponent(String(r.slug))}`,
                flyerUrl: `${base}/api/og/event-flyer?code=${encodeURIComponent(String(r.table_code || 'CH-EXAMPLE'))}`,
              }));
          }
        }
      } catch {
        eventsSource = 'deterministic_offline_fallback';
      }

      const launchUrl = `${base}/start/charity-poker?org=${encodeURIComponent(organizationName)}&city=${encodeURIComponent(cleanCity)}&state=${encodeURIComponent(resolvedStateCode)}&players=${encodeURIComponent(String(expectedPlayers))}`;
      const printableFlyerUrlPattern = `${base}/api/og/event-flyer?code=CH-EXAMPLE`;
      const clubJaqkLiveSampleFloorUrl = `${base}/commander/demo`;
      const clubCommanderSandboxUrl = `${base}/club-commander/demo`;
      const stateComplianceGuideUrl = `${base}/guides/charity-poker-by-state/${effectiveGuide.slug}`;

      const payload = {
        tool: 'Smarter.Poker IRS 501(c)(3) Charity Gala & Nonprofit Benchmarks Planner',
        organizationName,
        organization_name: organizationName,
        city: cleanCity || null,
        state: resolvedStateCode,
        galaSizingAndProjection: {
          irsClassification: '501(c)(3) Nonprofit Charitable Gala Benchmark',
          expectedPlayers,
          tablesNeeded,
          dealersNeeded,
          recommendedBuyInDollars,
          rebuyAddonMultiplier,
          tableSponsorsCount,
          recommendedTableSponsorDollars,
          tableSponsorPricingTiers,
          prizeMode,
          grossEntryAndRebuyDollars,
          projectedSponsorRevenueDollars,
          prizePoolDollars,
          projectedGrossReceiptsDollars,
          projectedNetCharityRaiseDollars,
          targetRaiseDollars: targetRaiseInput ?? projectedNetCharityRaiseDollars,
          netToCharityPct,
          targetDurationHours: 3.5,
          blindLevels: baseCharityPlan?.blindLevels || [],
        },
        recommended_buy_in: recommendedBuyInDollars,
        rebuy_addon_multiplier: rebuyAddonMultiplier,
        table_sponsor_pricing_tiers: tableSponsorPricingTiers,
        net_to_charity_percentage: netToCharityPct,
        tables_needed: tablesNeeded,
        dealers_needed: dealersNeeded,
        stateCompliance: {
          matchedRequestedState: Boolean(matchedStateGuide || !rawState),
          requestedState: rawState || null,
          state: effectiveGuide.name,
          code: effectiveGuide.code,
          slug: effectiveGuide.slug,
          recommendedPrizeMode: effectiveGuide.recommendedPrizeMode,
          agencyName: effectiveGuide.agencyName,
          agencyUrl: effectiveGuide.agencyUrl,
          officialGovRegulatorUrl,
          quickSummary: effectiveGuide.summary,
          organizerChecklist: effectiveGuide.organizerChecklist,
          guideUrl: stateComplianceGuideUrl,
          disclaimer: CHARITY_COMPLIANCE_DISCLAIMER,
        },
        upcomingPublicCharityEvents: {
          source: eventsSource,
          stateFilter: rawState ? resolvedStateCode : null,
          count: upcomingPublicCharityEvents.length,
          events: upcomingPublicCharityEvents,
        },
        launchUrl,
        launch_url: launchUrl,
        printableFlyerUrlPattern,
        printable_flyer_url_pattern: printableFlyerUrlPattern,
        clubJaqkLiveSampleFloorUrl,
        club_jaqk_live_sample_floor_url: clubJaqkLiveSampleFloorUrl,
        canonical_url: `${base}/start/charity-poker`,
        urls: {
          launchUrl,
          printableFlyerUrlPattern,
          clubJaqkLiveSampleFloorUrl,
          clubCommanderSandboxUrl,
          stateComplianceGuideUrl,
          charityDirectoryUrl: `${base}/charity`,
          blindStructureTemplateUrl: `${base}/templates/charity-poker-blind-structure`,
        },
        disclaimer: CHARITY_COMPLIANCE_DISCLAIMER,
      };

      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }

    case 'calculate_poker_room_software_roi_and_demo': {
      const cleanOrg = String(args?.organizationName ?? args?.organization_name ?? '')
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .replace(/[\u2013\u2014]/g, '-')
        .trim()
        .slice(0, 100);
      const cleanCity = String(args?.city ?? '')
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .replace(/[\u2013\u2014]/g, '-')
        .trim()
        .slice(0, 80);
      const rawState = String(args?.state ?? '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z]/g, '')
        .slice(0, 2);
      const cleanState = rawState.length === 2 ? rawState : '';

      const rawTables = args?.pokerTables ?? args?.poker_tables;
      const parsedTables =
        rawTables !== undefined && rawTables !== null && rawTables !== ''
          ? Number(rawTables)
          : NaN;
      const pokerTables = Number.isFinite(parsedTables)
        ? Math.max(1, Math.min(150, Math.round(parsedTables)))
        : 12;

      const rawWeekly = args?.weeklyTournaments ?? args?.weekly_tournaments;
      const parsedWeekly =
        rawWeekly !== undefined && rawWeekly !== null && rawWeekly !== ''
          ? Number(rawWeekly)
          : NaN;
      const weeklyTournaments = Number.isFinite(parsedWeekly)
        ? Math.max(0, Math.min(84, Math.round(parsedWeekly)))
        : 3;

      const rawFee =
        args?.legacyPerTableMonthlyFee ?? args?.legacy_per_table_monthly_fee;
      const parsedFee =
        rawFee !== undefined && rawFee !== null && rawFee !== ''
          ? Number(rawFee)
          : NaN;
      const legacyPerTableMonthlyFee = Number.isFinite(parsedFee)
        ? Math.max(0, Math.min(500, Math.round(parsedFee)))
        : 85;

      const legacyMonthlySoftwareCostDollars = pokerTables * legacyPerTableMonthlyFee;
      const legacyAnnualSoftwareCostDollars = legacyMonthlySoftwareCostDollars * 12;
      const clubCommanderMonthlyCostDollars = pokerTables <= 5 ? 199 : 299;
      const clubCommanderAnnualCostDollars = clubCommanderMonthlyCostDollars * 12;
      const projectedAnnualSavingsDollars = Math.max(
        0,
        legacyAnnualSoftwareCostDollars - clubCommanderAnnualCostDollars
      );
      const projectedThreeYearSavingsDollars = projectedAnnualSavingsDollars * 3;

      const includedCapabilities = [
        'Live Waitlist Desk',
        'TDA Tournament Clocks',
        '4K Lobby TVs',
        'Table iPads',
        'Cashier Cage',
        'Player Kiosk',
        'Poker Near Me Live Sync',
      ];

      const dailyEventsEquivalent =
        weeklyTournaments > 0
          ? Math.max(1, Math.min(12, Math.round(weeklyTournaments / 7) || 1))
          : 0;

      const roiParams = new URLSearchParams();
      if (cleanOrg) roiParams.set('org', cleanOrg);
      if (cleanCity) roiParams.set('city', cleanCity);
      if (cleanState) roiParams.set('state', cleanState);
      roiParams.set('tables', String(pokerTables));
      roiParams.set('events', String(dailyEventsEquivalent));
      roiParams.set('fee', String(Math.max(20, Math.min(250, legacyPerTableMonthlyFee))));
      const interactiveRoiCalculatorUrl = `${base}/club-commander/poker-room-roi-calculator?${roiParams.toString()}`;

      const sandboxParams = new URLSearchParams();
      if (cleanOrg) sandboxParams.set('org', cleanOrg);
      if (cleanCity) sandboxParams.set('city', cleanCity);
      if (cleanState) sandboxParams.set('state', cleanState);
      sandboxParams.set('tables', String(pokerTables));
      sandboxParams.set('from', 'mcp_roi_tool');
      const live24x7ClubJaqkSandboxUrl = `${base}/commander/demo?${sandboxParams.toString()}`;

      const trialParams = new URLSearchParams();
      trialParams.set('tier', 'club');
      if (cleanOrg) trialParams.set('org', cleanOrg);
      if (cleanCity) trialParams.set('city', cleanCity);
      if (cleanState) trialParams.set('state', cleanState);
      trialParams.set('tables', String(pokerTables));
      trialParams.set('from', 'mcp_roi_tool');
      const selfServe14DayTrialUrl = `${base}/commander/register?${trialParams.toString()}`;

      const payload = {
        tool: 'Smarter.Poker Club Commander Poker Room Software ROI & Live Demo Calculator',
        organizationName: cleanOrg || null,
        city: cleanCity || null,
        state: cleanState || null,
        pokerTables,
        weeklyTournaments,
        legacyPerTableMonthlyFee,
        legacyMonthlySoftwareCostDollars,
        legacyAnnualSoftwareCostDollars,
        clubCommanderMonthlyCostDollars,
        clubCommanderAnnualCostDollars,
        projectedAnnualSavingsDollars,
        projectedThreeYearSavingsDollars,
        includedCapabilities,
        interactiveRoiCalculatorUrl,
        live24x7ClubJaqkSandboxUrl,
        selfServe14DayTrialUrl,
        canonical_url: `${base}/club-commander/poker-room-roi-calculator`,
      };

      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }

    default:
      throw new Error(`Unknown MCP tool: ${name}`);
  }
}

/**
 * Handles incoming JSON-RPC 2.0 messages for Model Context Protocol.
 */
export async function handleMcpRpc(requestBody, { origin = SITE_ORIGIN, venueStats = null, supabase = null } = {}) {
  const isArray = Array.isArray(requestBody);
  const requests = isArray ? requestBody : [requestBody];
  const responses = [];

  for (const req of requests) {
    if (!req || typeof req !== 'object') {
      responses.push({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Invalid Request: Expected Object' },
      });
      continue;
    }

    const { id, method, params } = req;

    // Handle notifications (no id)
    if (id === undefined || id === null) {
      // e.g. "notifications/initialized"
      continue;
    }

    switch (method) {
      case 'initialize':
        responses.push({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2024-11-05',
            capabilities: {
              tools: { listChanged: false },
              prompts: { listChanged: false },
              resources: { subscribe: false, listChanged: false },
            },
            serverInfo: MCP_SERVER_INFO,
            instructions: MCP_INSTRUCTIONS,
          },
        });
        break;

      case 'prompts/list':
        responses.push({
          jsonrpc: '2.0',
          id,
          result: {
            prompts: MCP_PROMPTS,
          },
        });
        break;

      case 'prompts/get': {
        const promptName = String(params?.name || '');
        const promptArgs = params?.arguments || {};
        const promptResult = getMcpPrompt(promptName, promptArgs);
        if (!promptResult) {
          responses.push({
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: `Unknown prompt: ${promptName}` },
          });
          break;
        }
        responses.push({
          jsonrpc: '2.0',
          id,
          result: promptResult,
        });
        break;
      }

      case 'resources/templates/list':
        responses.push({
          jsonrpc: '2.0',
          id,
          result: {
            resourceTemplates: MCP_RESOURCE_TEMPLATES,
          },
        });
        break;

      case 'resources/read': {
        const uri = params?.uri || '';
        const resourceResult = await readMcpResource(uri, { origin, venueStats });
        responses.push({
          jsonrpc: '2.0',
          id,
          result: resourceResult,
        });
        break;
      }

      case 'ping':
        responses.push({
          jsonrpc: '2.0',
          id,
          result: {},
        });
        break;

      case 'tools/list':
        responses.push({
          jsonrpc: '2.0',
          id,
          result: {
            tools: MCP_TOOLS,
          },
        });
        break;

      case 'tools/call': {
        const toolName = params?.name;
        const toolArgs = params?.arguments || {};
        try {
          const toolResult = await executeMcpTool(toolName, toolArgs, { origin, venueStats, supabase });
          responses.push({
            jsonrpc: '2.0',
            id,
            result: toolResult,
          });
        } catch (toolErr) {
          responses.push({
            jsonrpc: '2.0',
            id,
            result: {
              content: [
                {
                  type: 'text',
                  text: `Error executing tool "${toolName}": ${toolErr.message}`,
                },
              ],
              isError: true,
            },
          });
        }
        break;
      }

      default:
        responses.push({
          jsonrpc: '2.0',
          id,
          error: {
            code: -32601,
            message: `Method not found: ${method}`,
          },
        });
        break;
    }
  }

  if (!isArray && responses.length === 1) {
    return responses[0];
  }
  return responses;
}
