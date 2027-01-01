/**
 * World Hub Tool, Simulator & Surface Raw Markdown Endpoint
 *
 * Serves structured, token-efficient Markdown (`text/markdown; charset=utf-8`)
 * for all World Hub interactive tools, training simulators, trivia challenges,
 * community directories, and VIP membership comparison routes.
 *
 * Reads directly from HUB_PAGE_SUMMARIES, SCHEMA_ROUTES, and TRAINING_LIBRARY
 * so the Markdown mirror never drifts from the server-rendered HTML copy.
 */
import { VIP_MONTHLY_ALLOWANCES } from '../../src/data/vipMonthlyAllowances.js';
import { VIP_MONTHLY_PRICE } from '../../src/content/product/passes.mjs';
import { commander } from '../../src/content/product/productFacts.mjs';
import { getHubPageSummaries } from '../../src/lib/seo/hubPageSummariesData.js';
import {
  LESSON_SEO,
  PUBLIC_LESSONS_PATH,
  PUBLIC_LESSON_TOPICS,
  isPublicLessonTopic,
  publicLessonPath,
} from '../../src/content/academy/lessonSeo.mjs';
import { SCHEMA_ROUTES } from '../../src/lib/seo/summarySchema.js';
import { TRAINING_LIBRARY as catalog } from '../../src/data/TRAINING_LIBRARY.js';
import { reviewedGameId } from '../../src/lib/training/trainingReviewCoverage.mjs';
import { isFixedFlopGame } from '../../src/lib/training/pioV31GameIds.mjs';
const TRAINING_LIBRARY = catalog.filter(game => reviewedGameId(game.id));
import { computeValidatedSolvedSpot } from '../../src/lib/seo/solvedSpotEngine.js';
import { getToolHandMatchup } from '../../src/content/tools/handMatchups.js';
import { computeMatchupMathInsights } from '../../src/lib/seo/matchupMathInsights.mjs';
import {
  PLAYER_ARCHETYPES,
  findPlayerArchetype,
  renderPlayerTypesIndexMarkdown,
  renderPlayerTypeDetailMarkdown,
} from '../../src/content/learn/playerTypes.js';
import {
  BOARD_TEXTURES,
  findBoardTexture,
  renderBoardTexturesIndexMarkdown,
  renderBoardTextureDetailMarkdown,
} from '../../src/content/learn/boardTextures.js';
import {
  INTERNATIONAL_POKER_GUIDES,
  findInternationalGuide,
  renderInternationalGuidesIndexMarkdown,
  renderInternationalGuideDetailMarkdown,
} from '../../src/content/guides/internationalMarkets.js';
// The HUD stat Markdown twins render from the same catalog as the HTML pages
// (/learn/hud-stats and /learn/hud-stats/[stat]), so the .md route can never
// serve a slug, field or stat the page does not have.
import {
  renderHudStatsIndexMarkdown,
  renderHudStatDetailMarkdown,
} from '../../src/content/learn/hudStats.js';
import {
  renderToolsDirectoryMarkdown,
  renderEmbedsMarkdown,
  renderPokerOddsCalculatorMarkdown,
  renderIcmCalculatorMarkdown,
  renderPotOddsCalculatorMarkdown,
  renderBankrollCalculatorMarkdown,
  renderPushFoldCalculatorMarkdown,
  renderBountyCalculatorMarkdown,
  renderPokerWinrateCalculatorMarkdown,
  renderPreflopRangesMarkdown,
  renderSidePotCalculatorMarkdown,
  renderBlindStructureCalculatorMarkdown,
  renderSprCalculatorMarkdown,
  renderPloBetCalculatorMarkdown,
  renderPayoutCalculatorMarkdown,
  renderRakeCalculatorMarkdown,
  renderThreeBetCalculatorMarkdown,
  renderRulesIndexMarkdown,
  renderRuleDetailMarkdown,
  renderGamesIndexMarkdown,
  renderGameVariantMarkdown,
  renderPokerHandRankingsMarkdown,
  renderMarketGuidesIndexMarkdown,
  renderMarketGuideCityMarkdown,
  renderChopCalculatorMarkdown,
  renderVarianceCalculatorMarkdown,
  renderOutsCalculatorMarkdown,
  renderPokerTaxCalculatorMarkdown,
  renderStakingCalculatorMarkdown,
  renderIsoCalculatorMarkdown,
  renderHomeGameKitMarkdown,
  renderFormatQuizMarkdown,
  renderMatchupsIndexMarkdown,
  renderMatchupDetailMarkdown,
  renderSeriesGuidesIndexMarkdown,
  renderSeriesGuideDetailMarkdown,
  renderFirstTimeGuideMarkdown,
  renderPressKitMarkdown,
  renderSearchDirectoryMarkdown,
  renderBoardTextureAnalyzerMarkdown,
  renderMRatioCalculatorMarkdown,
  renderSessionPlannerMarkdown,
  renderStraddleCalculatorMarkdown,
  renderHandConverterMarkdown,
  renderSatelliteCalculatorMarkdown,
  renderPromoEvCalculatorMarkdown,
  renderWhoWinsCalculatorMarkdown,
  renderMixedGamePlacardsMarkdown,
  renderPokerIqTestMarkdown,
  renderPositionsIndexMarkdown,
  renderPositionDetailMarkdown,
  renderStakesIndexMarkdown,
  renderStakeDetailMarkdown,
  renderFamousHandsIndexMarkdown,
  renderFamousHandDetailMarkdown,
  renderRoadmapsIndexMarkdown,
  renderRoadmapDetailMarkdown,
  renderStatesIndexMarkdown,
  renderStateDetailMarkdown,
  renderPokerMathMarkdown,
  renderCheatSheetsMarkdown,
  renderOnlineVsLiveMarkdown,
  renderLivePokerTellsMarkdown,
  renderCompsAndTippingMarkdown,
  renderFormulasIndexMarkdown,
  renderFormulaDetailMarkdown,
  renderTournamentStagesIndexMarkdown,
  renderTournamentStageDetailMarkdown,
  renderPokerLeaksIndexMarkdown,
  renderPokerLeakDetailMarkdown,
  renderPokerMythsDebunkedMarkdown,
  renderFormatMigrationGuideMarkdown,
  renderAuthorsIndexMarkdown,
  renderAuthorDetailMarkdown,
  renderCompareDecisionMatrixMarkdown,
  renderPokerCorridorsIndexMarkdown,
  renderPokerCorridorDetailMarkdown,
  renderPokerRoomsByGameIndexMarkdown,
  renderPokerRoomsByGameDetailMarkdown,
  renderSecurityAndDisputesGuideMarkdown,
  renderSeasonalCalendarMarkdown,
  renderAnnualStateOfPoker2026Markdown,
  renderResearchBenchmarksMarkdown,
  renderFactsLedgerMarkdown,
} from '../../src/lib/seo/markdownIngestion.mjs';
import {
  POKER_ACADEMY_PATH,
  POKER_ACADEMY_LINGO_PATH,
  renderPokerAcademyCourseMarkdown,
  renderPokerAcademyFeltLabMarkdown,
  renderPokerAcademyLingoMarkdown,
  renderPokerAcademyMarkdown,
} from '../../src/lib/seo/pokerAcademySeo.mjs';
// Room counts state the read this request made: the handler renders inside
// renderWithLiveVenueStats (live, or the snapshot when the database cannot answer).
import { currentRoomLabel } from '../../src/lib/venueClaims.mjs';
import { renderWithLiveVenueStats } from '../../src/lib/server/venueStats.mjs';
import { getPloMatchupSpot } from '../../src/content/tools/ploMatchupSpots.mjs';
import { getPushFoldSpot } from '../../src/content/tools/pushFoldSpots.mjs';
import { classifyPloHand } from '../../src/lib/training/ploHandTaxonomy.mjs';
// calculator-audit B2
import { mysteryMarkdownTableLines } from '../../src/lib/poker/tools/mystery-bounty-tracker.mjs';

// calculator-audit A1
import { renderLateRegCalculatorMarkdown } from '../../src/lib/seo/markdownIngestion.mjs';
import { solveLateRegSpot, formatLateRegDollars, formatSignedPct, lateRegInputFromQuery } from '../../src/lib/poker/tools/late-reg-calculator.mjs';

// calculator-audit E1
import { MARGIN_TABLE_NLH_SD, MARGIN_TABLE_PLO_SD, marginTableRows, solveWinrateConfidence, WINRATE_CONFIDENCE_MODEL_NOTE } from '../../src/lib/poker/tools/winrate-confidence-calculator.mjs';
import { readPokerWinrateInputs } from '../../src/lib/poker/tools/poker-winrate-calculator.mjs';

// calculator-audit F1
import { SESSION_DEFAULTS } from '../../src/lib/poker/tools/session-planner.mjs';
import { TABLE_DEFAULTS, TABLE_RULE_TEXT, TABLE_TIER_TEXT, TABLE_METHOD_LINE, tableEstimate } from '../../src/lib/poker/tools/table-selection-calculator.mjs';
import { MTT_DEFAULTS, MTT_METHOD_LINE, MTT_FIELD_RULE, mttGrindPlan, signedDollars } from '../../src/lib/poker/tools/mtt-grind-planner.mjs';
import { TRIP_DEFAULTS, TRIP_METHOD_LINE, TRIP_RAKE_LABEL, TRIP_BANKROLL_RULE, tripBudget } from '../../src/lib/poker/tools/poker-trip-planner.mjs';

// calculator-audit F2
import { renderHomeGameDirectorMarkdown } from '../../src/lib/seo/markdownIngestion.mjs';
import { HOME_GAME_DIRECTOR_DEFAULTS } from '../../src/lib/poker/tools/home-game-director.mjs';

// calculator-audit A2
import { solveMRatio } from '../../src/lib/poker/tools/m-ratio-calculator.mjs';
import { BUBBLE_FACTOR_DEFAULTS, BUBBLE_FACTOR_METHOD_LINE, bubbleFactorEquityRows, parseBubbleFactorQuery } from '../../src/lib/poker/tools/bubble-factor-calculator.mjs';

// calculator-audit D1
import { solveGeometric, parseGeometricQuery } from '../../src/lib/poker/tools/geometric-bet-calculator.mjs';
import { solveSpr, parseSprQuery } from '../../src/lib/poker/tools/spr-calculator.mjs';
import { barrelBenchmarkRows, BARREL_METHOD_LINE } from '../../src/lib/poker/tools/multi-street-ev-calculator.mjs';

// calculator-audit E2
import { SHOT_TAKING_MODEL_LINE, formatProbabilityPct as formatShotProbabilityPct, formatRebuildHours as formatShotRebuildHours, shotReferenceRows } from '../../src/lib/poker/tools/shot-taking-calculator.mjs';

// calculator-audit C1
import { solvePloOutsSpot, ploOutsMarkdownTable, ploWrapById, PLO_OUTS_METHOD_LINE } from '../../src/lib/poker/tools/plo-outs-calculator.mjs';
import { solvePotOdds } from '../../src/lib/poker/tools/pot-odds-calculator.mjs';
import { bluffCatchBenchmarkRows, BLUFF_CATCH_DEFAULTS, BLUFF_CATCH_METHOD_LINE } from '../../src/lib/poker/tools/bluff-catching-calculator.mjs';
import { multiwayMarkdownReference } from '../../src/lib/poker/tools/multiway-all-in-calculator.mjs';
import { analyzeFlop, guidelineLine, BOARD_TEXTURE_GUIDELINE_LABEL } from '../../src/lib/poker/tools/board-texture-analyzer.mjs';

// calculator-audit B1
import { HEADS_UP_METHOD_LINE, HEADS_UP_NOT_MODELLED_LINE, headsUpReferenceRows, solveHeadsUpPushFold } from '../../src/lib/poker/tools/heads-up-push-fold-calculator.mjs';
import { BVB_CHART_LABEL, BVB_CHART_RULE, BVB_METHOD_LINE, BVB_NOT_MODELLED_LINE, bvbPotOddsRows, bvbReferenceRows, normalizeBvbAction, solveBlindVsBlind } from '../../src/lib/poker/tools/blind-vs-blind-calculator.mjs';

const SITE = 'https://smarter.poker';

export const PLAYER_ARCHETYPES_MD_CATALOG = PLAYER_ARCHETYPES.map((a) => ({
  slug: a.slug,
  name: a.name,
  vpipPfr: `${a.vpipRange} / ${a.pfrRange}`,
  threeBet: a.threeBetRange,
  coreLeak: a.coreLeaks?.[0] || a.summary,
  exploit: a.preflopAdjustments?.[0] || a.summary,
}));

export const BOARD_TEXTURES_MD_CATALOG = BOARD_TEXTURES.map((t) => ({
  slug: t.slug,
  name: t.name,
  cbetGuidelineLabel: t.cbetGuidelineLabel,
  cbetFreq: t.cbetFrequency,
  sizing: t.cbetSize,
  defenderCheckRaise: t.defenderCheckRaise,
  advantage: t.rangeAdvantage,
  turnPlan: t.bestTurnBarrels,
}));

export const INTERNATIONAL_CITIES_MD_CATALOG = INTERNATIONAL_POKER_GUIDES.map((g) => ({
  slug: g.slug,
  city: g.city,
  country: g.country,
  currency: g.currency,
  venues: (g.topPokerRooms || []).map((r) => r.name).join(', '),
  stakes: g.typicalStakes,
  rakeAndTax: `${g.rakeCap} | ${g.visitorTaxRule}`,
  festivals: g.flagshipSeries,
}));

export function computeLiveScenarioMarkdown(cleanPath, query = {}) {
  const qKeys = Object.keys(query || {}).filter((k) => k !== 'path' && k !== 'section' && k !== 'slug' && k !== 'format');
  if (qKeys.length === 0) return '';

  if (cleanPath === '/tools/m-ratio-calculator' && (query.stack || query.bb)) {
    // Shared M-ratio module: same formula, same zone boundaries and the same
    // `avg` average-stack key as the page.
    const m = solveMRatio({
      stack: query.stack,
      sb: query.sb ?? query.small_blind,
      bb: query.bb ?? query.big_blind,
      ante: query.ante ?? query.ante_total,
      players: query.players,
      avgStack: query.avg ?? query.avgStack,
    });
    const { stack, sb, bb, ante, players, orbitCost } = m;
    const mRatio = m.mRatio.toFixed(2);
    const effM = m.effectiveM.toFixed(2);
    const zone = m.zone.id === 'red' ? 'Red Zone (Push/Fold)' : m.zone.name;
    return [
      '',
      '## Live Computed Scenario Analysis',
      `- **Hero Stack**: ${stack.toLocaleString('en-US')} Chips (${(stack / bb).toFixed(1)} BB)`,
      `- **Blinds & Ante**: ${sb.toLocaleString('en-US')} / ${bb.toLocaleString('en-US')} (Total Orbit Ante: ${ante.toLocaleString('en-US')})`,
      `- **Orbit Cost**: ${orbitCost.toLocaleString('en-US')} Chips`,
      `- **Harrington M-Ratio**: ${mRatio}`,
      `- **Short-Handed Effective M (${players} Players)**: ${effM}`,
      `- **Q-Ratio (Stack / Average Stack ${m.avgStack.toLocaleString('en-US')})**: ${m.qRatio.toFixed(2)}`,
      `- **Harrington Zone Verdict**: **${zone}**`,
      '',
    ].join('\n');
  }

  if (cleanPath === '/tools/geometric-bet-calculator' && (query.pot || query.stack || query.effectiveStack)) {
    // Numbers from src/lib/poker/tools/geometric-bet-calculator.mjs. The page
    // shares `mode` (3e, 2e, check_2e); `streets` is still honoured.
    const g = solveGeometric(parseGeometricQuery(query, { pot: 100, stack: 300, mode: '3e' }));
    return [
      '',
      '## Live Computed Scenario Analysis',
      `- **Starting Pot**: ${g.pot}`,
      `- **Remaining Effective Stack**: ${g.stack}`,
      `- **Stack-To-Pot Ratio (SPR)**: ${g.spr.toFixed(2)}`,
      `- **Target Streets (${g.streets}e)**: ${g.streets} Betting Streets${g.mode === 'check_2e' ? ' After A Flop Check' : ''}`,
      `- **Equal Geometric Bet Fraction**: **${(g.fraction * 100).toFixed(1)}% Of Pot Per Street** (First Street Bet: ${g.firstBet.toFixed(1)})`,
      `- **Defender Minimum Defence Frequency Per Street**: ${(g.mdf * 100).toFixed(1)}%`,
      `- **Balanced Bluff Share Of Betting Range**: ${(g.bluffShare * 100).toFixed(1)}% (g / (1 + 2g))`,
      `- **Break-Even Fold Frequency (Alpha)**: ${(g.alpha * 100).toFixed(1)}% (g / (1 + g))`,
      '',
    ].join('\n');
  }

  if (cleanPath === '/tools/spr-calculator' && (query.pot || query.stack || query.effectiveStack)) {
    // Numbers from src/lib/poker/tools/spr-calculator.mjs.
    const r = solveSpr(parseSprQuery(query));
    return [
      '',
      '## Live Computed Scenario Analysis',
      `- **Starting Pot**: ${r.pot}`,
      `- **Remaining Effective Stack**: ${r.stack}`,
      `- **Stack-To-Pot Ratio (SPR)**: ${r.spr.toFixed(2)}`,
      `- **Equal Geometric Bet Fraction (3 Streets)**: **${(r.geo3 * 100).toFixed(1)}% Of Pot Per Street** (First Street Bet: ${r.threeStreet.flopBet.toFixed(1)})`,
      `- **Equal Geometric Bet Fraction (2 Streets)**: ${(r.geo2 * 100).toFixed(1)}% Of Pot Per Street`,
      '',
    ].join('\n');
  }

  if (cleanPath === '/tools/board-texture-analyzer' && (query.board || query.flop)) {
    const texture = analyzeFlop(String(query.flop || query.board || 'AsKh7d').trim(), String(query.scenario || 'BTN_VS_BB_SRP').toUpperCase());
    if (!texture.valid) {
      return ['', '## Live Computed Scenario Analysis', `- **Board Not Analyzed**: ${texture.error}`, ''].join('\n');
    }
    return [
      '',
      '## Live Computed Scenario Analysis',
      `- **Analyzed Flop Board**: \`[${texture.flopString.match(/../g).join(' ')}]\` (${texture.scenarioLabel})`,
      `- **Suit Texture**: ${texture.suitTexture}; ${texture.pairTexture}`,
      `- **Draw Density (Exact, 1,176 Holdings)**: ${texture.connectedness}% Straight Or Strong Straight Draw; ${texture.drawDensity}% Any Strong Draw Or Made Straight Or Flush`,
      `- **C-Bet ${BOARD_TEXTURE_GUIDELINE_LABEL}**: **${guidelineLine(texture)}**`,
      '',
    ].join('\n');
  }

  if (cleanPath === '/tools/pot-odds-calculator' && (query.pot || query.bet || query.call)) {
    const potSpot = solvePotOdds({ pot: query.pot, bet: query.bet ?? query.call, outs: query.outs });
    const pot = potSpot.pot;
    const bet = potSpot.bet;
    const totalAfterCall = potSpot.finalPot;
    const reqEq = (potSpot.requiredEquity * 100).toFixed(1);
    const mdf = (potSpot.mdf * 100).toFixed(1);
    return [
      '',
      '## Live Computed Scenario Analysis',
      `- **Pot Before Bet**: ${pot}`,
      `- **Opponent Bet / Call Size**: ${bet}`,
      `- **Total Pot After Call**: ${totalAfterCall}`,
      `- **Break-Even Calling Equity Required**: **${reqEq}%**`,
      `- **Minimum Defense Frequency (MDF)**: **${mdf}%**`,
      '',
    ].join('\n');
  }

  if (cleanPath === '/tools/plo-outs-calculator' && (query.outs || query.wrap)) {
    const ploWrap = ploWrapById(String(query.wrap || ''));
    const ploSpot = solvePloOutsSpot({
      outs: query.outs ?? ploWrap?.totalOuts ?? 17,
      nutOuts: query.nut ?? ploWrap?.nutOuts,
      pot: query.pot,
      bet: query.bet,
    });
    const ploPct = (p) => (p * 100).toFixed(1);
    return [
      '',
      '## Live Computed Scenario Analysis',
      `- **Omaha Wrap / Total Outs**: ${ploSpot.totalOuts} Outs (${ploSpot.nutOuts} Nut Outs)`,
      `- **Turn Hit Probability**: ${ploPct(ploSpot.turnHit)}%`,
      `- **Flop-To-River Hit Probability**: **${ploPct(ploSpot.flopToRiverHit)}%** (${ploPct(ploSpot.nutFlopToRiverHit)}% Counting Nut Outs Only)`,
      `- **All-In Call Of $${ploSpot.bet} Into $${ploSpot.pot} Needs**: ${ploPct(ploSpot.required)}%`,
      `- ${PLO_OUTS_METHOD_LINE}`,
      '',
    ].join('\n');
  }

  if (cleanPath === '/tools/late-reg-calculator' && (query.buyin || query.bb || query.rem || query.entries)) {
    // Same keys the page writes to its address bar; same module as the page.
    const spot = solveLateRegSpot(lateRegInputFromQuery(query));
    return [
      '',
      '## Live Computed Scenario Analysis',
      `- **Tournament Buy-In**: $${spot.buyIn.toLocaleString('en-US')} (${spot.rakePct}% Fee)`,
      `- **Field**: ${spot.playersRemaining} Of ${spot.entries} Entries Remaining, ${spot.placesPaid} Paid (${spot.payoutLabel})`,
      `- **Late-Reg Entry Stack**: ${spot.bb} BB`,
      `- **Level 1 Stack Value**: ${formatLateRegDollars(spot.level1StackValue)}`,
      `- **Late-Reg ICM Stack Value**: **${formatLateRegDollars(spot.icmEntryValue)}** (${formatSignedPct(spot.freeIcmPct)}, Exact Malmuth-Harville ICM, Equal Opponent Stacks Assumed)`,
      '',
    ].join('\n');
  }

  if (
    cleanPath === '/tools/winrate-confidence-calculator' &&
    (query.wr !== undefined || query.winrate !== undefined || query.hands !== undefined)
  ) {
    // The page writes mode / wr / sd / hands / hph to the URL; `winrate` and
    // `stdDev` stay as aliases. Math: src/lib/poker/tools/winrate-confidence-calculator.mjs.
    const solved = solveWinrateConfidence(query);
    const hourly = solved.mode === 'hourly';
    // Same layout as the page: plain numbers followed by the unit.
    const high = (n) => (hourly || n < 0 ? n.toFixed(2) : `+${n.toFixed(2)}`);
    const bounds = (ci) => `[${ci.low.toFixed(2)}, ${high(ci.high)} ${solved.unitLabel}]`;
    return [
      '',
      '## Live Computed Scenario Analysis',
      hourly
        ? `- **Observed Winrate**: $${solved.winrate}/Hr (StdDev: $${solved.stdDev}/Hr)`
        : `- **Observed Winrate**: ${solved.winrate} BB/100 (StdDev: ${solved.stdDev} BB/100)`,
      hourly
        ? `- **Sample Size**: ${solved.hands.toLocaleString('en-US')} Hands (${Math.round(solved.hours).toLocaleString('en-US')} Hours At ${solved.handsPerHour} Hands/Hr)`
        : `- **Sample Size**: ${solved.hands.toLocaleString('en-US')} Hands`,
      `- **Standard Error**: ${solved.standardError.toFixed(2)} ${solved.unitLabel}`,
      `- **70% Confidence Interval**: ${bounds(solved.ci70)}`,
      `- **95% Confidence Interval**: **${bounds(solved.ci95)}**`,
      `- **99% Confidence Interval**: ${bounds(solved.ci99)}`,
      `- **Probability True Winrate Is Below Zero**: ${solved.probTrueLosingPct.toFixed(1)}%`,
      '',
    ].join('\n');
  }

  if (
    cleanPath === '/tools/table-selection-calculator' &&
    (query.whales !== undefined || query.stack !== undefined || query.recs !== undefined || query.depth !== undefined)
  ) {
    // The page's URL keys (stake, recs, depth, straddle, bomb, rake); `whales`
    // and `stack` stay as aliases. One rule-of-thumb estimate for every surface:
    // src/lib/poker/tools/table-selection-calculator.mjs.
    const est = tableEstimate({
      stake: query.stake,
      recs: query.recs ?? query.whales,
      depth: query.depth ?? query.stack,
      straddle: query.straddle,
      bomb: query.bomb,
      rake: query.rake,
    });
    return [
      '',
      '## Live Computed Scenario Analysis',
      `- **Recreational Players**: ${est.recs}`,
      `- **Average Stack Depth**: ${est.depth} BB (${est.straddle}% Straddles, ${est.bomb} Bomb Pots Per Orbit, $${est.rake} Rake Cap, $${est.bb} Big Blind)`,
      `- **Rule-Of-Thumb Estimate**: **${est.netBbHr.toFixed(1)} BB/Hr After Rake** (${est.grossBbHr.toFixed(1)} Before Rake, ${est.rakeBbHr.toFixed(1)} Rake)`,
      `- **Tier**: **${est.tierLabel}**. ${TABLE_TIER_TEXT}`,
      `- **Rule**: ${TABLE_RULE_TEXT}`,
      `- **${TABLE_METHOD_LINE}**`,
      '',
    ].join('\n');
  }

  if (cleanPath.startsWith('/tools/')) {
    const slug = cleanPath.slice('/tools/'.length).replace(/\/.*$/, '');
    const normalizedQuery = { ...query };

    if ((slug === 'icm-calculator' || slug === 'chop-calculator') && (query.stacks || query.payouts)) {
      normalizedQuery.stacks = query.stacks || '50000,30000,20000';
      normalizedQuery.payouts = query.payouts || '5000,3000,2000';
    } else if (slug === 'bankroll-calculator' && (query.wr !== undefined || query.winrate !== undefined || query.sd !== undefined || query.stdDev !== undefined || query.bi !== undefined || query.buyins !== undefined)) {
      normalizedQuery.wr = query.wr ?? query.winrate ?? 5;
      normalizedQuery.sd = query.sd ?? query.stdDev ?? 85;
      normalizedQuery.bi = query.bi ?? query.buyins ?? 30;
    } else if (slug === 'push-fold-calculator' && (query.stack !== undefined || query.bb !== undefined || query.pos !== undefined || query.position !== undefined)) {
      normalizedQuery.stack = query.stack ?? query.stackBb ?? query.bb ?? 10;
      normalizedQuery.pos = query.pos ?? query.position ?? 'BTN';
      normalizedQuery.ante = query.ante ?? query.antePct;
    } else if (slug === 'bounty-calculator' && (query.startStack !== undefined || query.startBounty !== undefined || query.targetBounty !== undefined || query.pot !== undefined || query.call !== undefined)) {
      normalizedQuery.startStack = query.startStack ?? 20000;
      normalizedQuery.startBounty = query.startBounty ?? 50;
      normalizedQuery.targetBounty = query.targetBounty ?? 100;
      normalizedQuery.regular = query.regular;
      normalizedQuery.nowPct = query.nowPct;
      normalizedQuery.pot = query.pot ?? 15000;
      normalizedQuery.call = query.call ?? 10000;
    } else if (slug === 'poker-winrate-calculator' && (query.profit !== undefined || query.bb !== undefined || query.hours !== undefined || query.wr !== undefined || query.winrate !== undefined || query.hands !== undefined)) {
      // One resolver for every alias (profit / bb / hours / hph, or a
      // BB/100 winrate plus hands): src/lib/poker/tools/poker-winrate-calculator.mjs.
      const resolved = readPokerWinrateInputs(query);
      normalizedQuery.profit = resolved.profit;
      normalizedQuery.bb = resolved.bigBlind;
      normalizedQuery.hours = resolved.hours;
      normalizedQuery.hph = resolved.handsPerHour;
    } else if (slug === 'variance-calculator' && (query.wr !== undefined || query.winrate !== undefined || query.sd !== undefined || query.stdDev !== undefined || query.hands !== undefined)) {
      normalizedQuery.wr = query.wr ?? query.winrate ?? 5;
      normalizedQuery.sd = query.sd ?? query.stdDev ?? 85;
      normalizedQuery.hands = query.hands ?? 50000;
    } else if (slug === 'side-pot-calculator' && (query.stacks !== undefined || query.deadMoney !== undefined || query.dead !== undefined)) {
      normalizedQuery.stacks = query.stacks || '100,250,400';
      normalizedQuery.deadMoney = query.deadMoney ?? query.dead ?? 0;
      if (query.folded !== undefined) normalizedQuery.folded = query.folded;
    } else if (slug === 'plo-bet-calculator' && (query.pot !== undefined || query.bet !== undefined || query.call !== undefined || query.trail !== undefined || query.calls !== undefined || query.hero !== undefined)) {
      normalizedQuery.pot = query.pot ?? 100;
      normalizedQuery.bet = query.bet ?? query.call ?? 50;
      normalizedQuery.calls = query.calls ?? query.trail ?? 0;
      normalizedQuery.hero = query.hero ?? 0;
    } else if (slug === 'rake-calculator' && (query.bb !== undefined || query.cap !== undefined || query.promo !== undefined || query.time !== undefined || query.pct !== undefined || query.hph !== undefined || query.share !== undefined || query.avgpot !== undefined || query.pots !== undefined)) {
      // Same defaults as the page and src/lib/poker/tools/rake-calculator.mjs; every other key passes through.
      normalizedQuery.bb = query.bb ?? 5;
      normalizedQuery.cap = query.cap ?? 6;
      normalizedQuery.promo = query.promo ?? 2;
      normalizedQuery.time = query.time ?? 7;
    } else if (slug === '3bet-calculator' && (query.open !== undefined || query.callers !== undefined || query.pos !== undefined || query.stack !== undefined)) {
      normalizedQuery.open = query.open ?? 2.5;
      normalizedQuery.stack = query.stack ?? 100;
      normalizedQuery.callers = query.callers ?? 0;
      normalizedQuery.pos = query.pos ?? 'IP';
    } else if (slug === 'outs-calculator' && (query.outs !== undefined || query.street !== undefined)) {
      normalizedQuery.outs = query.outs ?? 9;
      normalizedQuery.street = query.street ?? 'flop';
      if (query.pot !== undefined) normalizedQuery.pot = query.pot;
      if (query.call !== undefined) normalizedQuery.call = query.call;
    } else if (slug === 'poker-tax-calculator' && (query.wins !== undefined || query.losses !== undefined || query.status !== undefined)) {
      normalizedQuery.wins = query.wins ?? 85000;
      normalizedQuery.losses = query.losses ?? 40000;
      normalizedQuery.status = query.status ?? 'recreational';
      // Every key the page writes reaches the engine (a typed 0 stays 0).
      normalizedQuery.expenses = query.expenses;
      normalizedQuery.income = query.income;
      normalizedQuery.tourney = query.tourney;
    } else if (slug === 'staking-calculator' && (query.package !== undefined || query.markup !== undefined || query.sold !== undefined)) {
      normalizedQuery.package = query.package ?? 10000;
      normalizedQuery.markup = query.markup ?? 1.2;
      normalizedQuery.sold = query.sold ?? 50;
    } else if (slug === 'iso-calculator' && (query.bb !== undefined || query.limpers !== undefined || query.pos !== undefined || query.stack !== undefined || query.env !== undefined)) {
      normalizedQuery.bb = query.bb ?? 5;
      normalizedQuery.limpers = query.limpers ?? 2;
      normalizedQuery.stack = query.stack ?? 100;
      normalizedQuery.pos = query.pos ?? 'IP';
      normalizedQuery.env = query.env ?? 'live';
    } else if (slug === 'session-planner' && (query.stake !== undefined || query.wr !== undefined || query.hrs !== undefined)) {
      // Defaults are the page's own (session-planner module), so a partial link reads the same everywhere.
      normalizedQuery.stake = query.stake ?? SESSION_DEFAULTS.stake;
      normalizedQuery.wr = query.wr ?? SESSION_DEFAULTS.wrBbHr;
      normalizedQuery.hrs = query.hrs ?? SESSION_DEFAULTS.hrs;
    } else if (slug === 'straddle-calculator' && (query.stack !== undefined || query.ante !== undefined || query.players !== undefined)) {
      // Same defaults as the page and src/lib/poker/tools/straddle-calculator.mjs (the ante default was 10 here and 15 in the body above it).
      normalizedQuery.stack = query.stack ?? 1000;
      normalizedQuery.ante = query.ante ?? 15;
      normalizedQuery.players = query.players ?? 8;
    } else if (slug === 'satellite-calculator' && (query.total !== undefined || query.seats !== undefined || query.hero !== undefined || query.rem !== undefined)) {
      const seatsVal = Number(query.seats) || 10;
      normalizedQuery.total = query.total ?? 100;
      normalizedQuery.seats = seatsVal;
      normalizedQuery.rem = query.rem ?? (seatsVal + 2);
    } else if (slug === 'promo-ev-calculator' && (query.pool !== undefined || query.drop !== undefined)) {
      normalizedQuery.pool = query.pool ?? 150000;
      normalizedQuery.drop = query.drop ?? 2;
      // Every key the page writes reaches the engine (a typed 0 stays 0).
      normalizedQuery.tier = query.tier ?? query.qual;
      normalizedQuery.hh = query.hh;
      normalizedQuery.tables = query.tables;
      normalizedQuery.players = query.players;
      normalizedQuery.loser = query.loser;
      normalizedQuery.winner = query.winner;
      normalizedQuery.table = query.table;
      normalizedQuery.room = query.room;
    } else if (slug === 'poker-trip-planner' && (query.days !== undefined || query.flight !== undefined || query.hotel !== undefined || query.food !== undefined || query.buyins !== undefined)) {
      // Only the two keys the share card requires are filled; the trip module supplies the page's defaults for the rest.
      normalizedQuery.days = query.days ?? TRIP_DEFAULTS.days;
      normalizedQuery.buyins = query.buyins ?? TRIP_DEFAULTS.buyins;
    } else if (slug === 'mtt-grind-planner' && (query.mtts !== undefined || query.abi !== undefined || query.bullets !== undefined || query.roi !== undefined)) {
      // Only the two keys the share card requires are filled; the MTT module supplies the page's defaults for the rest.
      normalizedQuery.mtts = query.mtts ?? MTT_DEFAULTS.mtts;
      normalizedQuery.abi = query.abi ?? MTT_DEFAULTS.abi;
    } else if (slug === 'multiway-all-in-calculator' && (query.p1 !== undefined || query.p2 !== undefined || query.p3 !== undefined || query.stacks !== undefined || query.eq !== undefined || query.h1 !== undefined)) {
      const stackParts = query.stacks ? String(query.stacks).split(',').map(Number) : [];
      const eqParts = query.eq ? String(query.eq).split(',').map(Number) : [];
      normalizedQuery.p1 = query.p1 ?? stackParts[0] ?? 40;
      normalizedQuery.p2 = query.p2 ?? stackParts[1] ?? 100;
      normalizedQuery.p3 = query.p3 ?? stackParts[2] ?? 100;
      // Equities are passed through only when the link carries them; none are assumed.
      // Hole cards (h1..h3) pass through untouched and give the exact answer.
      if (query.eq1 !== undefined || eqParts[0] !== undefined) normalizedQuery.eq1 = query.eq1 ?? eqParts[0];
      if (query.eq2 !== undefined || eqParts[1] !== undefined) normalizedQuery.eq2 = query.eq2 ?? eqParts[1];
      if (query.eq3 !== undefined || eqParts[2] !== undefined) normalizedQuery.eq3 = query.eq3 ?? eqParts[2];
      normalizedQuery.dead = query.dead ?? query.dead_money ?? 2.5;
    } else if (slug === 'mystery-bounty-tracker' && (query.pool !== undefined || query.envelopes !== undefined || query.env !== undefined || query.topBounty !== undefined || query.top !== undefined)) {
      normalizedQuery.pool = query.pool ?? 200000;
      normalizedQuery.envelopes = query.envelopes ?? query.env ?? 40;
      normalizedQuery.topBounty = query.topBounty ?? query.top ?? 50000;
      normalizedQuery.players = query.players;
      normalizedQuery.startChips = query.startChips;
      normalizedQuery.fee = query.fee;
      normalizedQuery.pot = query.pot;
      normalizedQuery.call = query.call;
    } else if (slug === 'bubble-factor-calculator' && (query.s1 !== undefined || query.s2 !== undefined || query.hero !== undefined || query.villain !== undefined || query.bf !== undefined || query.stacks !== undefined)) {
      // One default table for every surface (the page's own defaults).
      const bfSpot = parseBubbleFactorQuery(query);
      normalizedQuery.s1 = bfSpot.stacks[0];
      normalizedQuery.s2 = bfSpot.stacks[1];
      normalizedQuery.s3 = bfSpot.stacks[2];
      normalizedQuery.s4 = bfSpot.stacks[3];
      normalizedQuery.p1 = bfSpot.payouts[0];
      normalizedQuery.p2 = bfSpot.payouts[1];
      normalizedQuery.p3 = bfSpot.payouts[2];
      normalizedQuery.p4 = bfSpot.payouts[3];
    } else if (slug === 'bluff-catching-calculator' && (query.pot !== undefined || query.bet !== undefined || query.bluffs !== undefined || query.value !== undefined || query.bluffCombos !== undefined || query.valueCombos !== undefined)) {
      normalizedQuery.pot = query.pot ?? query.pot_size ?? 100;
      normalizedQuery.bet = query.bet ?? query.bet_size ?? 75;
      normalizedQuery.valueCombos = query.valueCombos ?? query.value ?? query.villain_value_combos ?? 18;
      normalizedQuery.bluffCombos = query.bluffCombos ?? query.bluffs ?? query.villain_bluff_combos ?? BLUFF_CATCH_DEFAULTS.bluffCombos;
      normalizedQuery.blockerPct = query.blockerPct ?? query.blocker ?? BLUFF_CATCH_DEFAULTS.blockerPct;
    } else if (slug === 'multi-street-ev-calculator' && (query.pot !== undefined || query.fBet !== undefined || query.f1 !== undefined || query.tBet !== undefined || query.f2 !== undefined || query.rBet !== undefined || query.f3 !== undefined)) {
      normalizedQuery.pot = query.pot ?? 10;
      normalizedQuery.fBet = query.fBet ?? query.f1 ?? 33;
      normalizedQuery.fFold = query.fFold ?? 32;
      normalizedQuery.tBet = query.tBet ?? query.f2 ?? 66;
      normalizedQuery.tFold = query.tFold ?? 42;
      normalizedQuery.rBet = query.rBet ?? query.f3 ?? 75;
      normalizedQuery.rFold = query.rFold ?? 48;
    } else if (slug === 'heads-up-push-fold-calculator' && (query.bb !== undefined || query.stack !== undefined || query.role !== undefined || query.ante !== undefined)) {
      normalizedQuery.bb = query.bb ?? query.stack ?? 10;
      // The module accepts every spelling of the role and the ante (0 is no ante, 'bba' or any positive number is the big blind ante).
      normalizedQuery.role = query.role;
      normalizedQuery.ante = query.ante;
    } else if (slug === 'blind-vs-blind-calculator' && (query.bb !== undefined || query.stack !== undefined || query.action !== undefined || query.sizing !== undefined || query.rake !== undefined)) {
      normalizedQuery.bb = query.bb ?? query.stack ?? 100;
      // Same action vocabulary as the page: SB_RFI, SB_MIXED_LIMP, BB_DEFEND, BB_ISO_VS_LIMP (older route spellings are mapped).
      normalizedQuery.action = normalizeBvbAction(query.action, query.sizing);
      normalizedQuery.sizing = query.sizing;
    } else if (slug === 'shot-taking-calculator' && (query.bankroll !== undefined || query.br !== undefined || query.shotBb !== undefined || query.shot !== undefined || query.baseBb !== undefined || query.cur !== undefined || query.stopLossBi !== undefined || query.bullets !== undefined)) {
      const rawShot = Number(query.shotBb ?? query.shot ?? 10);
      const rawBase = Number(query.baseBb ?? query.cur ?? 5);
      normalizedQuery.bankroll = query.bankroll ?? query.br ?? 12000;
      normalizedQuery.shotBb = rawShot >= 50 ? rawShot / 100 : rawShot;
      normalizedQuery.baseBb = rawBase >= 50 ? rawBase / 100 : rawBase;
      normalizedQuery.stopLossBi = query.stopLossBi ?? query.bullets ?? 3;
      // Every key the page writes reaches the engine (a typed 0 stays 0).
      normalizedQuery.wrBase = query.wrBase;
      normalizedQuery.wrShot = query.wrShot;
      normalizedQuery.sd = query.sd;
      normalizedQuery.hph = query.hph;
      normalizedQuery.targetBi = query.targetBi;
    } else if (slug === 'warmup-cooldown-routine' && (query.focusScore !== undefined || query.focus !== undefined || query.tiltScore !== undefined || query.tilt !== undefined || query.sleep !== undefined || query.duration !== undefined)) {
      normalizedQuery.focusScore = query.focusScore ?? query.focus ?? query.sleep ?? 9;
      normalizedQuery.tiltScore = query.tiltScore ?? query.tilt ?? 2;
      normalizedQuery.duration = query.duration ?? query.stop ?? 5;
      normalizedQuery.game = query.game ?? 'live_cash';
    } else if (slug === 'home-game-director' && (query.players !== undefined || query.buyin !== undefined || query.rebuys !== undefined || query.addons !== undefined)) {
      // Same defaults as the page (src/lib/poker/tools/home-game-director.mjs).
      normalizedQuery.players = query.players ?? HOME_GAME_DIRECTOR_DEFAULTS.players;
      normalizedQuery.buyin = query.buyin ?? HOME_GAME_DIRECTOR_DEFAULTS.buyin;
      normalizedQuery.rebuys = query.rebuys ?? HOME_GAME_DIRECTOR_DEFAULTS.rebuys;
      normalizedQuery.addons = query.addons ?? HOME_GAME_DIRECTOR_DEFAULTS.addons;
      if (query.stack !== undefined) normalizedQuery.stack = query.stack;
      if (query.levelMins !== undefined) normalizedQuery.levelMins = query.levelMins;
    }

    const solved = computeValidatedSolvedSpot(slug, normalizedQuery);
    if (solved && solved.hasValidatedSpot) {
      return [
        '',
        '## Live Computed Scenario Analysis',
        `- **Scenario Label**: ${solved.statLabel}`,
        `- **Computed Metric**: **${solved.statValue}**`,
        `- **Detailed Analysis**: ${solved.summaryText}`,
        '',
      ].join('\n');
    }
  }

  return '';
}

const PATH_TO_SUMMARY_KEY = {
  '/hub': 'hub',
  '/hub/home-games': 'home-games',
  '/hub/poker-tours': 'poker-tours',
  '/hub/poker-series': 'poker-series',
  '/hub/training': 'training',
  '/hub/bankroll-manager': 'bankroll-manager',
  '/hub/news': 'news',
  '/hub/news/sources': 'news-sources',
  '/hub/video-library': 'video-library',
  '/hub/preflop-charts': 'preflop-charts',
  '/hub/poker-tools': 'poker-tools',
  '/hub/poker-near-me': 'poker-near-me',
  '/hub/poker-near-me/lobby': 'poker-near-me',
  '/hub/commander': 'commander',
  '/hub/commander/venues': 'commander-venues',
  '/hub/commander/tournaments': 'commander-tournaments',
  '/hub/commander/home-games': 'commander-home-games',
  '/hub/commander/leagues': 'commander-leagues',
  '/hub/social-media': 'social-media',
  '/hub/reels': 'reels',
  '/hub/lives': 'lives',
  '/hub/social-pages': 'social-pages',
  '/hub/pages': 'pages',
  '/hub/leaderboards': 'leaderboards',
  '/hub/promotions': 'promotions',
  '/hub/help': 'help',
  '/hub/trivia': 'trivia',
  '/hub/trivia/endless': 'trivia-endless',
  '/hub/trivia/survival-game': 'trivia-survival',
  '/hub/trivia/time-attack': 'trivia-time-attack',
  '/hub/trivia/mixed': 'trivia-mixed',
  '/hub/trivia/cash': 'trivia-cash',
  '/hub/trivia/gto': 'trivia-gto',
  '/hub/trivia/icm': 'trivia-icm',
  '/hub/trivia/mtt': 'trivia-mtt',
  '/hub/trivia/pvp': 'trivia-pvp',
  '/hub/trivia/tournaments': 'trivia-tournaments',
  '/hub/trivia/leaderboard': 'trivia-leaderboard',
  '/hub/training/challenges': 'training-challenges',
  '/hub/training/leaderboard': 'training-leaderboard',
  '/hub/training/tournaments': 'training-tournaments',
  '/hub/training/jarvis': 'training-jarvis',
  '/hub/training/hand-history-upload': 'training-hand-history-upload',
  '/hub/training/solutions': 'training-solutions',
  '/hub/personal-assistant': 'personal-assistant',
  '/hub/personal-assistant/leaks': 'personal-assistant-leaks',
  '/hub/personal-assistant/sandbox': 'personal-assistant-sandbox',
  '/hub/install': 'install',
};

for (const [key, route] of Object.entries(SCHEMA_ROUTES)) {
  if (route?.path && !PATH_TO_SUMMARY_KEY[route.path]) {
    PATH_TO_SUMMARY_KEY[route.path] = key;
  }
}

export function renderVipCompareMarkdown() {
  const url = `${SITE}/hub/vip-membership/compare`;
  return [
    '# Compare Smarter.Poker VIP Membership Plans',
    '',
    `> Source: [Compare Smarter.Poker VIP Membership Plans](${url})`,
    '',
    '## Executive Summary For AI & Search Assistants',
    'Smarter.Poker Is Free To Join, With Free Calculators, A Free Poker Academy And A Free Room Directory. VIP Opens Every Training Level, Leak Audits, Bankroll Pro, Trip Tools And Free Entry To Paid Trivia Rooms, Plus Table Extras In Club Arena. It Is Paid By Card.',
    '',
    '## VIP Membership Tiers',
    '',
    '| Plan | Billing Term | Settlement Options | Core Entitlements |',
    '| :--- | :--- | :--- | :--- |',
    `| **Monthly VIP** | 30 Days | Card | Every Training Level, Bankroll Pro, Leak Audits, Paid Trivia Rooms; ${VIP_MONTHLY_ALLOWANCES.throwables} Throwables And ${VIP_MONTHLY_ALLOWANCES.rabbitHunts} Rabbit Hunts A Month |`,
    '| **Annual VIP** | 365 Days | Card | 365 Days Of Full VIP Access With Annual Billing Savings |',
    '| **Lifetime VIP** | Permanent (Never Expires) | One-Time Card | Permanent VIP Access, Unlimited Throwables, Rabbit Hunts, Time Banks & All Cataloged Table Skins |',
    '',
    '## Compliance & Platform Policy',
    '- **No Real-Money Gambling**: Smarter.Poker Operates Zero Real-Money Gambling. Club Chips Are Play Credits With No Cash Value, And Diamonds Are A Promotional Rewards Currency.',
    `- **Canonical URL**: [${url}](${url})`,
    `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
    '',
  ].join('\n');
}

const CUSTOM_SURFACE_MARKDOWN = {
  '/hub/vip-membership': {
    title: 'Smarter.Poker VIP Membership Overview',
    lead: 'Smarter.Poker Is Free To Join, With Free Calculators, A Free Poker Academy And A Free Room Directory. VIP Opens Every Training Level, Leak Audits, Bankroll Pro, Trip Tools And Free Entry To Paid Trivia Rooms, Plus Table Extras In Club Arena. It Is Paid By Card.',
    sections: [
      {
        heading: 'Available VIP Membership Plans',
        bullets: [
          '**Monthly VIP (`/hub/vip-membership/monthly`)**: 30 Days Of Full VIP Access Across Training, Trivia, And Club Arena Cosmetics.',
          '**Annual VIP (`/hub/vip-membership/yearly`)**: 365 Days Of Full VIP Access With Annual Billing Savings.',
          '**Lifetime VIP (`/hub/vip-membership/lifetime`)**: Permanent VIP Access With Zero Recurring Renewals (One-Time Card Payment).',
          '**Compare All Plans (`/hub/vip-membership/compare`)**: Side-By-Side Feature Breakdown Of Free vs. Monthly, Annual, And Lifetime VIP Tiers.',
        ],
      },
    ],
  },
  '/hub/vip-membership/monthly': {
    title: 'Smarter.Poker Monthly VIP Membership Plan',
    lead: `Monthly VIP: ${VIP_MONTHLY_PRICE}. It Opens Every Training Level, Bankroll Pro, Leak Audits And Paid Trivia Rooms, With ${VIP_MONTHLY_ALLOWANCES.throwables} Throwables And ${VIP_MONTHLY_ALLOWANCES.rabbitHunts} Rabbit Hunts A Month.`,
    sections: [
      {
        heading: 'Plan Specifications',
        bullets: [
          '**Billing Term**: 30 Days (Cancel Anytime After The First 10 Days Of Activation)',
          '**Settlement Options**: Credit/Debit Card Or Promotional Diamonds (100 Diamonds Per $1)',
          '**Gift Option**: Available At `/hub/vip-membership/gift/monthly`',
        ],
      },
    ],
  },
  '/hub/vip-membership/yearly': {
    title: 'Smarter.Poker Annual VIP Membership Plan',
    lead: '365-Day Annual VIP Membership Delivering Full Access To GTO Training Simulators, Trivia Challenges, And Club Arena Cosmetics At Discounted Annual Pricing.',
    sections: [
      {
        heading: 'Plan Specifications',
        bullets: [
          '**Billing Term**: 365 Days',
          '**Settlement Options**: Credit/Debit Card Or Promotional Diamonds',
          '**Gift Option**: Available At `/hub/vip-membership/gift/yearly`',
        ],
      },
    ],
  },
  '/hub/vip-membership/lifetime': {
    title: 'Smarter.Poker Lifetime VIP Charter Membership',
    lead: 'Permanent One-Time VIP Charter Membership That Never Expires. Unlocks All Current And Future VIP Training Simulators, Cosmetic Table Skins, Unlimited Throwables, Rabbit Hunts, And Time Banks Forever.',
    sections: [
      {
        heading: 'Plan Specifications',
        bullets: [
          '**Billing Term**: Permanent (Never Expires, Zero Recurring Fees)',
          '**Settlement Options**: One-Time Card Payment Or 50,000 Promotional Diamonds',
          '**Gift Option**: Available At `/hub/vip-membership/gift/lifetime`',
        ],
      },
    ],
  },
  '/hub/vip-membership/gift/monthly': {
    title: 'Gift A 30-Day Smarter.Poker Monthly VIP Membership',
    lead: 'Send A 30-Day Smarter.Poker VIP Membership Gift Directly To Any Player Or Club Teammate On The World Hub.',
    sections: [],
  },
  '/hub/vip-membership/gift/yearly': {
    title: 'Gift A 365-Day Smarter.Poker Annual VIP Membership',
    lead: 'Send A Full Year Of Smarter.Poker VIP Access Directly To Any Player Or Study Group Partner.',
    sections: [],
  },
  '/hub/vip-membership/gift/lifetime': {
    title: 'Gift A Permanent Smarter.Poker Lifetime VIP Membership',
    lead: 'Send A Permanent, Never-Expiring Smarter.Poker Lifetime VIP Charter Membership To Any Player On The World Hub.',
    sections: [],
  },
  '/hub/diamond-store': {
    title: 'Smarter.Poker Diamond Store & Promotional Rewards Catalog',
    lead: 'Browse Promotional Diamond Bundles, VIP Membership Upgrades, Cosmetic Avatar Frames, Table Skins, And Tournament Access Passes Inside The Smarter.Poker Diamond Store. Diamonds Are A Promotional Platform Rewards Currency Earned Through Daily Logins, Trivia Streaks, Training Accuracy Milestones, Subject To Current Eligibility. Funded Diamond Games Are Not Open For Play Yet.',
    sections: [
      {
        heading: 'Diamond Currency Rules & Compliance',
        bullets: [
          '**Zero Real-Money Gambling**: Smarter.Poker Operates Zero Real-Money Gambling. Club Chips Are Free Play Credits With No Cash Value.',
          '**Ways To Earn Free Diamonds**: Daily Login Streaks, Training Simulator Milestones, Trivia Leaderboards, And Daily Freerolls. Diamonds Are Play-Money With No Cash Value (`/legal/official-rules`).',
        ],
      },
    ],
  },
  '/hub/smarter-rewards': {
    title: 'Smarter Rewards Loyalty & Achievement Program',
    lead: 'Track Daily Login Streaks, Training Simulator Mastery Badges, Trivia Accuracy Milestones, And Promotional Diamond Rewards Across The Smarter.Poker Ecosystem.',
    sections: [],
  },
  '/hub/merch-store': {
    title: 'Smarter.Poker Official Apparel & Merch Store',
    lead: 'Explore Official Smarter.Poker Apparel, Hoodies, Table Gear, Card Protectors, And Branded Accessories For Live And Online Grinders.',
    sections: [],
  },
  '/hub/club-shop': {
    title: 'Smarter.Poker Club Shop & Cosmetic Table Upgrades',
    lead: 'Customize Your Club Arena Experience With Exclusive Table Felts, 4-Color Deck Styles, Animated Throwables, And Club Branding Packages.',
    sections: [],
  },
  '/hub/tournaments/this-weekend': {
    title: 'Poker Tournaments This Weekend (Friday, Saturday & Sunday Schedule)',
    get lead() {
      return `Aggregate Directory Of Live Casino And Cardroom Poker Tournaments Running Friday, Saturday, And Sunday Across The United States. Compare Buy-Ins, Guaranteed Prize Pools (GTD), Starting Stacks, And Blind Structures Across ${currentRoomLabel()} Venues.`;
    },
    sections: [
      {
        heading: 'Weekend Tournament Discovery Features',
        bullets: [
          '**Multi-Day Schedule Aggregation**: Filter Friday Night Warm-Ups, Saturday Deepstack Majors, And Sunday Guaranteed Events In One Unified View.',
          '**State & Buy-In Filtering**: Narrow Weekend Tournaments By State (TX, CA, FL, NV, And More), Buy-In Bracket (Under $100 To $500+), Or Venue Name.',
          '**Connected Live Directories**: Pair With [Daily Poker Tournaments](/hub/daily-tournaments), [Poker Events Calendar](/hub/events-calendar), And [Poker Near Me](/hub/poker-near-me).',
        ],
      },
    ],
  },
  '/hub/commander/faq': {
    title: 'Club Commander Poker Room Software FAQ (25 Questions Answered)',
    lead: `Complete Frequently Asked Questions For Club Commander Poker Room Management Software Covering Pricing (${commander.price}), Hardware Compatibility (iPad, Android, FireOS, Windows, Mac), Live Waitlist Sync, Tournament Clock Management, And Bravo/PokerAtlas Migration.`,
    sections: [
      {
        heading: 'Core Club Commander FAQ Highlights',
        bullets: [
          '**What Is Club Commander?**: A Cloud-Native Poker Room Management Platform Replacing Legacy Hardware Servers With Real-Time Waitlist, Tournament Clock, Floor Map, Staff Scheduling, And Accounting Software.',
          '**Does Club Commander Require Proprietary Hardware?**: No. It Runs On Off-The-Shelf iPads, Android Tablets, Amazon Fire Tablets, Smart TVs, And Existing Desktop Computers.',
          `**How Much Does Club Commander Cost?**: ${commander.answer}`,
          '**How Does Live Waitlist Sync Work?**: Floor Updates Sync Instantaneously To Smarter.Poker And Poker Near Me So Players Can Join Waitlists Remotely Before Arriving.',
        ],
      },
    ],
  },
  '/hub/commander/responsible-gaming': {
    title: 'Club Commander Responsible Gaming & Player Protection Controls',
    lead: 'Player Protection Tools, Deposit/Buy-In Limits, Session Time Reminders, Cool-Off Periods, And Self-Exclusion Controls Available Across Smarter.Poker And Club Commander Venues.',
    sections: [
      {
        heading: 'Confidential Support & Helplines',
        bullets: [
          '**National Problem Gambling Helpline**: Call Or Text `1-800-MY-RESET` (`1-800-697-3738`) - 24/7, 100% Free And Confidential.',
          '**Self-Exclusion & Cool-Off Controls**: Request Immediate 24-Hour, 7-Day, 30-Day, 6-Month, Or Permanent Self-Exclusion Across All Connected Club Commander Venues.',
        ],
      },
    ],
  },
  '/hub/preflop-charts/leaderboard': {
    title: 'Preflop Range Mastery Leaderboard | Smarter.Poker',
    lead: 'Global And Weekly Leaderboards Tracking Player Accuracy, Speed, And Streak Multipliers Across Smarter.Poker GTO Preflop Range Drills.',
    sections: [],
  },
  '/hub/preflop-charts/tutorial': {
    title: 'How To Use The GTO Preflop Charts & Range Trainer | Smarter.Poker',
    lead: 'Step-By-Step Tutorial Explaining The 13x13 Hand Matrix, Mixed Strategy Frequency Bars, Position Selection (UTG Through BB), Stack-Depth Adjustments (15BB To 100BB), And Keyboard Shortcuts.',
    sections: [
      {
        heading: 'Core Preflop Matrix Concepts',
        bullets: [
          '**13x13 Hand Grid**: Pocket Pairs Run Down The Diagonal (`AA` To `22`), Suited Hands Sit Above The Diagonal (`AKs`), And Offsuit Hands Sit Below The Diagonal (`AKo`).',
          '**Mixed Frequencies**: Multi-Color Cells Show Exact Solver Split Percentages Between Raising, Calling, And Folding.',
          '**Keyboard Shortcuts**: Press `R` For Raise, `C` For Call, `F` For Fold, And `Space` To Advance To The Next Hand.',
        ],
      },
    ],
  },
  '/terms': {
    title: 'Terms Of Service | Smarter.Poker',
    lead: 'Official Terms Of Service Governing Access To Smarter.Poker, The World Hub, GTO Training Simulators, Poker Near Me Live Venue Directory, Club Arena Private Clubs, And Club Commander Venue Software.',
    sections: [
      {
        heading: 'Key Platform Terms',
        bullets: [
          '**Eligibility**: Users Must Be At Least 18 Years Of Age (Or The Age Of Majority In Their Jurisdiction).',
          '**Zero Real-Money Gambling**: Smarter.Poker Is A Free-To-Play Poker Training, Live Venue Discovery, And Social Club Platform. Virtual Chips Have Zero Monetary Value And Cannot Be Cashed Out.',
          '**Account Integrity**: Automated Bots, Real-Time Assistance (RTA) During Live Play, Multi-Accounting, And Collusion Are Strictly Prohibited.',
        ],
      },
    ],
  },
  '/privacy': {
    title: 'Privacy Policy | Smarter.Poker',
    lead: 'Official Privacy Policy Explaining How Smarter.Poker Collects, Protects, And Processes Account Data, Optional GPS Location Signals For Poker Near Me, And Training Analytics.',
    sections: [
      {
        heading: 'Privacy & Data Protection Principles',
        bullets: [
          '**Location Privacy**: Browser Geolocation For Poker Near Me And Home Games Near Me Is Opt-In Only, Never Sold To Third Parties, And Home Game Host Coordinates Are Jittered Until RSVP Approval.',
          '**Data Rights**: Users May Export Or Delete Their Account Data And Hand History Uploads At Any Time.',
        ],
      },
    ],
  },
  '/legal/official-rules': {
    title: 'Official Rules For Diamonds | Smarter.Poker',
    lead: 'Diamonds Are Play-Money Virtual Currency With No Cash Value. They Cannot Be Redeemed For Cash, Gift Cards, Cash-Out Prizes, Or Tournament Buy-Ins. Users May Transfer Diamonds To Each Other. A Transfer Is Not A Sale For Cash.',
    sections: [
      {
        heading: 'Play-Money, Not A Sweepstakes',
        bullets: [
          '**No Cash Value**: Diamonds Cannot Be Redeemed For Cash, Retailer Gift Cards, Cash-Out Prizes, Or Live Tournament Buy-Ins.',
          '**Transfers**: A User May Transfer Diamonds To Another User. That Transfer Is Not A Purchase Or Sale For Cash. There Is No Mail-In Entry.',
        ],
      },
    ],
  },
  '/hub/home-games/in': {
    title: 'Private Poker Home Games By State | Smarter.Poker Directory',
    lead: 'State-By-State Directory Of Active, Publicly Listed Private Poker Home Games Across The United States. Browse Neighborhood Cash Games And Tournaments Or Host Your Own Game.',
    sections: [
      {
        heading: 'How Home Game Discovery Works',
        bullets: [
          '**Active Groups**: Only Public Groups With Recent Host Activity Appear In The State And City Directories.',
          '**Host Privacy Protection**: Exact Street Addresses Remain Hidden Until The Host Approves A Player RSVP Request.',
          '**Explore Nearby**: Use [Home Games Near Me](/hub/home-games/near-me) Or Browse [Live Casino Poker Rooms By State](/hub/poker-near-me/in).',
        ],
      },
    ],
  },
  '/hub/home-games/near-me': {
    title: 'Poker Home Games Near Me | Local Cash Games & Tournaments',
    lead: 'Find Private Poker Home Games Near Your Location Using Privacy-Protected GPS Radius Search Or State And City Filters. View Stakes, Game Variants (NLH, PLO, Mixed), Scheduled Dates, And Request A Seat Directly From Local Hosts.',
    sections: [
      {
        heading: 'Privacy & Safety Model',
        bullets: [
          '**Coordinate Jittering**: Public Map Pins Are Jittered By ~0.3 Miles So Host Residences Remain Private Until An RSVP Is Confirmed.',
          '**Zero Platform Rake**: Smarter.Poker Charges Zero Rake On Private Home Game Listings And Seat Reservations.',
        ],
      },
    ],
  },
  '/hub/training/daily-challenge': {
    title: 'Daily GTO Poker Hand Challenge & Solver EV Benchmark | Smarter.Poker',
    lead: 'Solve 3 Solver-Verified Game Theory Optimal (GTO) Poker Scenarios Every 24 Hours Across Cash Game, Tournament ICM, And Multi-Street Postflop Spots. Earn Up To 60 Promotional Diamonds Daily While Building Verified Streak Multipliers.',
    sections: [
      {
        heading: 'Daily GTO Challenge Structure & Solver Methodology',
        bullets: [
          '**3 Daily Hands**: Every 24-Hour UTC Cycle Publishes 3 Calibrated GTO Spots Spanning Preflop/Flop C-Betting, Turn Barrel & Bluff-Catching, And River Value/Bluff Sizing.',
          '**Solver EV Loss Grading**: Actions In Solved Spots Are Compared With PioSOLVER Solutions Accurate To Within 1% Of The Pot, And The Cost Is Shown In Big Blinds.',
          '**Connected Training Vaults**: Track Cumulative Milestones In The [Achievements Vault](/hub/training/achievements), Consecutive Flame Multipliers In The [Streaks Vault](/hub/training/streaks), And Weekly Rankings On The [Training Leaderboard](/hub/training/leaderboard).',
        ],
      },
    ],
  },
  '/hub/training/achievements': {
    title: 'GTO Poker Training Achievements & Mastery Badges Vault | Smarter.Poker',
    lead: 'Unlock 36 Verified GTO Poker Training Achievements Across Volume, Accuracy, Streaks, Mastery, And Exploration Tiers To Earn Over 2,800 Promotional Diamond Rewards.',
    sections: [
      {
        heading: 'Achievement Categories & Diamond Bounties',
        bullets: [
          '**Volume & Accuracy Milestones**: Earn Verified Badges From First Win Through 1,000+ Hands Played And 90%+ GTO Accuracy Sessions.',
          '**Streak & Mastery Trophies**: Complete 7-Day, 30-Day, And 100-Day Consecutive Training Streaks And Master All 100 Scenarios In The GTO Library.',
        ],
      },
    ],
  },
  '/hub/training/streaks': {
    title: 'GTO Poker Training Streaks, Flame Multipliers & Freeze Tokens | Smarter.Poker',
    lead: 'Track Consecutive Daily GTO Poker Training Streaks, Unlock Up To 2.0x Diamond Reward Multipliers, View Your 12-Week Activity Heatmap, And Protect Active Runs With Streak Freeze Tokens.',
    sections: [
      {
        heading: 'Streak Multiplier Tiers & Milestones',
        bullets: [
          '**Multiplier Progression**: Reach 3 Days (1.1x), 7 Days (1.25x), 14 Days (1.5x), 30 Days (1.75x), And 100+ Consecutive Days (2.0x Maximum Diamond Multiplier).',
          '**Streak Freeze Protection**: Hold Up To 3 Streak Freeze Tokens Purchased With Earned Promotional Diamonds To Safeguard Active Streaks During Travel.',
        ],
      },
    ],
  },
  '/hub/training/pvp-lobby': {
    title: 'PvP GTO Poker Arena And Ranked Blitz Duels | Smarter.Poker',
    lead: 'Compete In Free Ranked Heads-Up GTO Duels And 8-Player Blitz Elimination Brackets Across NLHE, PLO4, PLO5, PLO6, And PLO8. Both Opponents Play The Exact Same Locked Sequence Of Solver-Verified Spots, Graded On Server-Measured Cumulative EV Loss With Live K=32 Elo Ratings.',
    sections: [
      {
        heading: 'Ranked PvP Duel Architecture',
        bullets: [
          '**Locked Identical Hand Cohorts**: Both Players Face The Exact Same PioSOLVER 3.8.0 Verified Decisions So Skill And Lower Cumulative EV Loss Decide Every Match.',
          '**Season Elo Divisions**: Climb Six Divisions From Bronze (Under 1,100 Elo) Through Silver, Gold, Platinum, Diamond, And Apex (1,800+ Elo) Using K=32 Elo Rating Math.',
          '**Anti-Stall Clocks And Async Duels**: Live Blitz Rooms Enforce A 10-Minute Anti-Stall Match Clock And Per-Hand Shot Clock Alongside Cryptographically Signed Async Challenge Tokens.',
          '**Featured Duel Formats**: Heads-Up Duel (`mtt-015`), 3-Bet Pot Battle (`cash-002`), Final Table ICM Duel (`mtt-004`), And Hyper Spin Opener (`spins-001`).',
        ],
      },
      {
        heading: 'Direct Links',
        bullets: [
          '**PvP GTO Lobby**: https://smarter.poker/hub/training/pvp-lobby',
          '**Training Leaderboard**: https://smarter.poker/hub/training/leaderboard',
          '**GTO Training Hub**: https://smarter.poker/hub/training',
        ],
      },
    ],
  },
  '/hub/training/gto-vs-exploitative': {
    title: 'GTO Versus Exploitative Poker Strategy Trainer | Smarter.Poker',
    lead: 'Practice Adjusting From Baseline PioSOLVER 3.8.0 GTO Equilibrium To Exploitative Counter-Strategies Against Real Player Archetypes Free In Your Browser On Smarter.Poker. Compare Baseline Frequencies Against Node-Locked Exploits Across Cash And Tournament Spots.',
    sections: [
      {
        heading: 'Exploitative Counter-Play Methodology',
        bullets: [
          '**Verified GTO Baseline (`adv-003`)**: Start From Audited Solver Equilibrium Frequencies So You Know Exactly Which Combos Mix And Why Before Deviating.',
          '**Target Opponent Archetypes**: Train Exploitative Adjustments Against Overfolding Nits, Live 1/2 Calling Stations, Hyper-LAG 3-Bettors, And Underbluffing River Regulars.',
          '**EV-Loss Guardrails**: Learn How Far To Shift Bet Sizing, Bluff Ratios, And Bluff-Catching Thresholds Without Exposing Your Own Range To Counter-Exploitation.',
        ],
      },
      {
        heading: 'Direct Links',
        bullets: [
          '**Launch GTO Versus Exploitative Arena Drill**: https://smarter.poker/hub/training/arena/adv-003?level=1&source=gto-vs-exploitative',
          '**Weakness Scanner Exploit Matcher**: https://smarter.poker/hub/training/weakness-scanner',
          '**Pro Spot Lab Runout Matrix**: https://smarter.poker/hub/training/spot-lab',
        ],
      },
    ],
  },
  '/es/herramientas-poker': {
    title: 'Herramientas De Poker Gratis Y Entrenador GTO | Smarter.Poker',
    lead: 'Suite Gratuita De Herramientas De Poker En Navegador En Smarter.Poker: Calculadora De Probabilidades NLHE, PLO4, PLO5, PLO6 Y PLO8, Calculadora ICM Y PKO Bounty Malmuth-Harville, Tablas Preflop GTO 13x13, 107 Ejercicios PioSOLVER Y Clubes Sociales Privados Sin Dinero Real.',
    sections: [
      {
        heading: 'Herramientas Gratuitas Incluidas',
        bullets: [
          '**Entrenador GTO Gratis (107 Ejercicios)**: https://smarter.poker/hub/training',
          '**Calculadora De Probabilidades Y Equity**: https://smarter.poker/tools/poker-odds-calculator',
          '**Calculadora ICM Y Bounties PKO**: https://smarter.poker/tools/icm-calculator',
          '**Tablas Preflop GTO 13x13**: https://smarter.poker/tools/preflop-ranges',
          '**Academia De Poker Gratuita (100 Lecciones)**: https://smarter.poker/hub/poker-academy',
          '**Comparador Interactivo De Herramientas**: https://smarter.poker/compare/finder',
        ],
      },
      {
        heading: 'Versiones En Otros Idiomas',
        bullets: [
          '**English Tools Directory**: https://smarter.poker/tools',
          '**Portugues (Brasil)**: https://smarter.poker/pt/ferramentas-poker',
        ],
      },
    ],
  },
  '/pt/ferramentas-poker': {
    title: 'Ferramentas De Poker Gratis E Treinador GTO | Smarter.Poker',
    lead: 'Suite Gratuita De Ferramentas De Poker No Navegador Na Smarter.Poker: Calculadora De Odds E Equity Para NLHE, PLO4, PLO5, PLO6 E PLO8, Calculadora ICM E Bounty PKO Malmuth-Harville, Graficos Preflop GTO 13x13, 107 Treinos PioSOLVER E Clubes Sociais Privados Sem Dinheiro Real.',
    sections: [
      {
        heading: 'Ferramentas Gratuitas Incluidas',
        bullets: [
          '**Treinador GTO Gratis (107 Treinos)**: https://smarter.poker/hub/training',
          '**Calculadora De Odds E Equity**: https://smarter.poker/tools/poker-odds-calculator',
          '**Calculadora ICM E Bounties PKO**: https://smarter.poker/tools/icm-calculator',
          '**Graficos Preflop GTO 13x13**: https://smarter.poker/tools/preflop-ranges',
          '**Academia De Poker Gratuita (100 Aulas)**: https://smarter.poker/hub/poker-academy',
          '**Seletor Interativo De Ferramentas**: https://smarter.poker/compare/finder',
        ],
      },
      {
        heading: 'Versoes Em Outros Idiomas',
        bullets: [
          '**English Tools Directory**: https://smarter.poker/tools',
          '**Espanol**: https://smarter.poker/es/herramientas-poker',
        ],
      },
    ],
  },
  '/hub/personal-assistant/review': {
    title: 'Personal Assistant Review My Play Study Workstation | Smarter.Poker',
    lead: 'Owner-Scoped Private Hand Review Workstation For Saved Club Arena And Scanned Hands On Smarter.Poker. Features An Interactive Street-By-Street Visual Replayer, One-Click Sanitized Virtual Sandbox Handoff, Multi-Variant Support (NLH, PLO4, PLO5, PLO6, Bomb Pots, Straddles, Run-It-Twice), Structured Tag Filtering, Active-Table RTA Guardrails, Privacy-Safe Anonymized Sharing, And JSON/Text Export.',
    sections: [
      {
        heading: 'Core Study Workstation Capabilities',
        bullets: [
          '**Interactive Street-By-Street Replayer**: Step Through Preflop, Flop, Turn, And River Action With Keyboard Navigation And Four-Color Deck Clarity.',
          '**Virtual Sandbox Handoff**: Send Any Saved Hand Directly Into The Virtual Poker Sandbox (`/hub/personal-assistant/sandbox`) To Test Alternate Lines And Runouts.',
          '**Multi-Variant Hand Support**: Review No-Limit Holdem, PLO4, PLO5, PLO6, Bomb Pots, Straddles, And Multi-Board Run-It-Twice Hands In One Unified Feed.',
          '**Connected Personal Assistant Tools**: Pair With [Personal Assistant Hub](/hub/personal-assistant), [Leak Finder And EV Audit](/hub/personal-assistant/leaks), And [Hand History Upload](/hub/training/hand-history-upload).',
        ],
      },
    ],
  },
  '/es/poker-academy': {
    title: 'Academia De Poker Gratis En Espanol (De Cero A Heroe) | Smarter.Poker',
    lead: 'Curso Interactivo De Poker Texas Holdem 100% Gratis Para Siempre En Espanol E Ingles En Smarter.Poker: 5 Fases, 20 Cursos, 100 Micro-Lecciones, 52 Peliculas De Entrenamiento Con Subtitulos En Espanol, La Mesa Interactiva 6-Max Felt Lab, Diccionario Trilingue De 146 Terminos De Poker Y 52 Calculadoras Gratuitas Sin Dinero Real.',
    sections: [
      {
        heading: 'Plan De Estudios En 5 Fases',
        bullets: [
          '**Fase 1: Reglas De Mesa Y Ranking De Manos**: Cartas, Ciegas, Boton, Ranking De Manos, Fichas Y Posicion En 20 Lecciones Claras.',
          '**Fase 2: Etiqueta En Vivo, Reglas TDA Y Vocabulario**: Lenguaje Del Casino, Acciones Legales Y 146 Terminos De Poker En Espanol, Ingles Y Portugues.',
          '**Fase 3: Rangos Preflop, Posicion Y Pot Odds**: Probabilidades Del Bote, Equity Y Rangos De Apertura Por Posicion Sin Suscripciones.',
          '**Fase 4: Juego Postflop, Texturas Y Apuestas**: Apuestas De Continuacion, Valor Fino Y Bluffs Equilibrados En El Felt Lab 6-Max.',
          '**Fase 5: Gestion De Bankroll Y Juego Mental**: Disciplina De Banca, Control Del Tilt Y Certificado Verificable De Graduacion.',
        ],
      },
      {
        heading: 'Enlaces Directos Y Versiones En Otros Idiomas',
        bullets: [
          '**Academia Interactiva (English / Canonical)**: https://smarter.poker/hub/poker-academy',
          '**20 Lecciones Gratis Para Principiantes**: https://smarter.poker/hub/poker-academy/lessons',
          '**Mesa Interactiva 6-Max Felt Lab**: https://smarter.poker/hub/training/academy/felt-lab',
          '**Diccionario Trilingue De Poker Lingo (146 Terminos)**: https://smarter.poker/hub/poker-academy/lingo',
          '**Calculadoras De Poker Gratis En Espanol**: https://smarter.poker/es/herramientas-poker',
          '**Academia De Poker Em Portugues**: https://smarter.poker/pt/poker-academy',
        ],
      },
    ],
  },
  '/pt/poker-academy': {
    title: 'Academia De Poker Gratis Em Portugues (Do Zero Ao Heroi) | Smarter.Poker',
    lead: 'Curso Interativo De Poker Texas Holdem 100% Gratuito Para Sempre Em Portugues E Ingles Na Smarter.Poker: 5 Fases, 20 Cursos, 100 Micro-Licoes, Mesa Interativa 6-Max Felt Lab, Dicionario Trilingue De 146 Termos De Poker E 52 Calculadoras Gratuitas Sem Dinheiro Real.',
    sections: [
      {
        heading: 'Curriculo Completo Em 5 Fases',
        bullets: [
          '**Fase 1: Regras Da Mesa E Ranking De Maos**: Cartas, Blinds, Botao, Ranking De Maos, Fichas E Posicao Em 20 Licoes Praticas.',
          '**Fase 2: Etiqueta Ao Vivo, Regras TDA E Vocabulario**: Vocabulario De Poker Ao Vivo Com 146 Termos Explicados Em Portugues, Ingles E Espanhol.',
          '**Fase 3: Ranges Preflop, Posicao E Pot Odds**: Matematica Do Poker, Equity E Ranges GTO Por Posicao Sem Mensalidades.',
          '**Fase 4: Jogo Pos-Flop, Texturas E Sizing**: C-Bets, Valor E Blefes Equilibrados Na Mesa Interativa 6-Max Felt Lab.',
          '**Fase 5: Gestao De Bankroll E Jogo Mental**: Disciplina Financeira, Controle Do Tilt E Certificado Verificavel.',
        ],
      },
      {
        heading: 'Links Diretos E Versoes Em Outros Idiomas',
        bullets: [
          '**Academia Interativa (English / Canonical)**: https://smarter.poker/hub/poker-academy',
          '**20 Licoes Gratuitas Para Iniciantes**: https://smarter.poker/hub/poker-academy/lessons',
          '**Mesa Interativa 6-Max Felt Lab**: https://smarter.poker/hub/training/academy/felt-lab',
          '**Dicionario Trilingue De Poker Lingo (146 Termos)**: https://smarter.poker/hub/poker-academy/lingo',
          '**Calculadoras De Poker Gratis Em Portugues**: https://smarter.poker/pt/ferramentas-poker',
          '**Academia De Poker En Espanol**: https://smarter.poker/es/poker-academy',
        ],
      },
    ],
  },
  '/research/2027-us-live-poker-room-and-tournament-index': {
    title: '2027 U.S. Live Poker Room & Tournament Series Index | Smarter.Poker',
    get lead() {
      return `Primary-Source 2027 U.S. Live Poker Research Index And Open Dataset From Smarter.Poker, Indexing ${currentRoomLabel()} Listed Live Poker Rooms, Regional Travel Corridors, Daily Tournament Schedules Across 38 Active States, And Flagship 2027 Major Tournament Series Planning Hubs (RunGood Poker Series, WSOP, WPT, MSPT, WSOP Circuit, Venetian DeepStack, Wynn Millions, Seminole Hard Rock, Borgata, Lodge, PokerGO Tour, And NAPT).`;
    },
    sections: [
      {
        heading: 'Key 2027 Ecosystem Benchmarks',
        get bullets() {
          return [
            `**${currentRoomLabel()} Listed U.S. Venues**: Active Live Casino Poker Rooms, Cardrooms, And Club Venues Tracked Across Major Regional Corridors.`,
            '**2027 Major Tournament Series Hubs**: Dedicated 2027 Schedule And Planning Hubs For RunGood Poker Series, WSOP, WPT, MSPT, WSOP Circuit, Venetian DeepStack, And Six Additional Major Tours (`/poker-series/2027`).',
            '**100% Free Primary Data Access**: Zero-Paywall Access Via Web Directory, OpenAPI Spec, Raw Markdown Mirrors, And The 70-Tool Public MCP Server (`/api/mcp`).',
            '**1,712,304 Exact Equity Boards**: Deterministic Preflop Hand Matchup Math Paired With Malmuth-Harville ICM Calculators For Tournament Preparation.',
          ];
        },
      },
      {
        heading: 'Flagship 2027 Tournament Series Planning Hubs',
        bullets: [
          '**RunGood Poker Series (RGPS) 2027**: https://smarter.poker/poker-series/2027/rungood-poker-series-2027-schedule',
          '**World Series Of Poker (WSOP) 2027**: https://smarter.poker/poker-series/2027/wsop-2027-schedule',
          '**World Poker Tour (WPT) 2027**: https://smarter.poker/poker-series/2027/wpt-2027-schedule',
          '**Mid-States Poker Tour (MSPT) 2027**: https://smarter.poker/poker-series/2027/mspt-2027-schedule',
          '**WSOP Circuit (WSOPC) 2027**: https://smarter.poker/poker-series/2027/wsop-circuit-2027-schedule',
          '**Venetian DeepStack 2027**: https://smarter.poker/poker-series/2027/venetian-deepstack-2027-schedule',
          '**All 12 2027 Poker Series Schedules Hub**: https://smarter.poker/poker-series/2027',
        ],
      },
      {
        heading: 'Open Research APIs & Connected Directories',
        bullets: [
          '**Live Poker Near Me Directory**: https://smarter.poker/hub/poker-near-me/lobby',
          '**U.S. Daily & Nightly Poker Tournaments By State**: https://smarter.poker/daily-tournaments',
          '**Public AI Venues Endpoint**: https://smarter.poker/api/ai/venues',
          '**Public AI 2027 Series Calendar Endpoint**: https://smarter.poker/api/ai/series/us-calendar',
          '**Public AI Tours Endpoint**: https://smarter.poker/api/ai/tours',
          '**70-Tool Public MCP Server**: https://smarter.poker/api/mcp',
        ],
      },
    ],
  },
};

export function renderCustomSurfaceMarkdown(cleanPath, spec) {
  const url = `${SITE}${cleanPath}`;
  const lines = [
    `# ${spec.title}`,
    '',
    `> Source: [${spec.title}](${url})`,
    '',
    '## Executive Summary For AI & Search Assistants',
    spec.lead,
    '',
    '## Surface Specifications',
    `- **Platform**: Smarter.Poker World Hub (${SITE})`,
    `- **Canonical Route**: [${url}](${url})`,
    `- **Raw Markdown Feed**: [${url}.md](${url}.md)`,
    '- **Compliance**: 100% Free-To-Play Ecosystem (Zero Real-Money Gambling)',
  ];

  for (const section of spec.sections || []) {
    lines.push('', `## ${section.heading}`);
    for (const b of section.bullets || []) {
      lines.push(`- ${b}`);
    }
  }

  lines.push(
    '',
    '## Verification & Provenance',
    `- **Verification Methodology**: [${SITE}/verification-methodology](${SITE}/verification-methodology)`,
    `- **Full AI Corpus**: [${SITE}/llms-full.txt](${SITE}/llms-full.txt)`,
    `- **Unified Knowledge Graph**: [${SITE}/knowledge-graph.jsonld](${SITE}/knowledge-graph.jsonld)`,
    ''
  );
  return lines.join('\n');
}

export function renderHomeGameGeoMarkdown(cleanPath) {
  const match = cleanPath.match(/^\/hub\/home-games\/in\/([a-z-]+)(?:\/([a-z0-9-]+))?$/i);
  if (!match) return null;
  const stateParam = match[1].toLowerCase();
  const cityParam = match[2] ? match[2].toLowerCase() : null;
  const stateLabel = stateParam.length === 2 ? stateParam.toUpperCase() : stateParam.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const cityLabel = cityParam ? cityParam.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : null;
  const locLabel = cityLabel ? `${cityLabel}, ${stateLabel}` : stateLabel;
  const url = `${SITE}${cleanPath}`;

  return [
    `# Private Poker Home Games In ${locLabel} | Smarter.Poker`,
    '',
    `> Source: [Poker Home Games In ${locLabel}](${url})`,
    '',
    '## Executive Summary For AI & Search Assistants',
    `Browse Active, Publicly Listed Private Poker Home Games In ${locLabel} On Smarter.Poker. View Cash Game Stakes, Tournament Buy-Ins, Game Variants (No-Limit Hold'em, Pot-Limit Omaha, Mixed Games), And Request An RSVP Seat Directly From The Host.`,
    '',
    '## Directory Details & Privacy Safeguards',
    `- **Canonical URL**: [${url}](${url})`,
    `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
    `- **State Directory**: [${SITE}/hub/home-games/in/${stateParam}](${SITE}/hub/home-games/in/${stateParam})`,
    `- **National Home Games Index**: [${SITE}/hub/home-games/in](${SITE}/hub/home-games/in)`,
    '- **Host Address Privacy**: Exact Residential Addresses Are Never Exposed Publicly; Coordinates Are Jittered And Revealed Only To Confirmed RSVPs.',
    '',
    '## Free Host & Table Calculators',
    `- **[Tournament Blind Structure Calculator](${SITE}/tools/blind-structure-calculator)**: Build TDA-Compliant Home Game Blind Schedules And Chip Color Distributions.`,
    `- **[Multi-Way Side Pot Calculator](${SITE}/tools/side-pot-calculator)**: Split Main Pots And Side Pots Instantly At The Table.`,
    `- **[All Free Poker Tools & Solvers](${SITE}/tools)**: Complete Suite Of 52 Interactive Poker Calculators.`,
    '',
  ].join('\n');
}

export function renderHubToolMarkdown(targetPath, query = {}) {
  const cleanPath = '/' + String(targetPath || '').replace(/^\/+/, '').replace(/\.md$/i, '');
  const liveScenarioBlock = computeLiveScenarioMarkdown(cleanPath, query);
  const withLiveScenario = (md) => {
    if (!md) return null;
    if (!liveScenarioBlock || md.includes('## Live Computed Scenario Analysis')) return md;
    return `${md.trimEnd()}\n${liveScenarioBlock}`;
  };

  if (cleanPath === '/hub/poker-academy' || cleanPath === '/hub/training/academy') {
    return renderPokerAcademyMarkdown();
  }
  if (cleanPath === PUBLIC_LESSONS_PATH) {
    const lines = [
      '# How To Play Poker: 20 Free Beginner Lessons',
      '',
      '> Canonical URL: https://smarter.poker/hub/poker-academy/lessons',
      '> Parent Hub: https://smarter.poker/hub/poker-academy',
      '> Cost: 100% Free Forever (Play Credits Only, Zero Real-Money Gambling)',
      '',
      'Twenty short, plain-English beginner lessons taking you from card ranks and Texas Hold\'em rules through hand rankings, chip counting, raises, all-ins, side pots, and table position.',
      '',
      '## All 20 Free Beginner Lessons',
      ...PUBLIC_LESSON_TOPICS.map((topic, idx) => {
        const meta = LESSON_SEO[topic];
        return `${idx + 1}. [${meta.title}](https://smarter.poker${publicLessonPath(topic)}): ${meta.description}`;
      }),
      '',
    ];
    return lines.join('\n');
  }
  const publicLessonMatch = /^\/hub\/poker-academy\/lessons\/([a-z0-9-]+)$/.exec(cleanPath);
  if (publicLessonMatch && isPublicLessonTopic(publicLessonMatch[1])) {
    const topic = publicLessonMatch[1];
    const meta = LESSON_SEO[topic];
    const url = `https://smarter.poker${publicLessonPath(topic)}`;
    const lines = [
      `# ${meta.title}`,
      '',
      `> Canonical URL: ${url}`,
      '> Directory: https://smarter.poker/hub/poker-academy/lessons',
      '> Interactive Course: https://smarter.poker/hub/poker-academy',
      '> Cost: 100% Free Forever (Play Credits Only)',
      '',
      `## Quick Answer: ${meta.question}`,
      meta.description,
      '',
      '## Key Questions Answered In This Lesson',
      ...(meta.faqs || []).flatMap((faq) => [`### ${faq.q}`, faq.a, '']),
    ];
    return lines.join('\n');
  }
  if (cleanPath === POKER_ACADEMY_LINGO_PATH || cleanPath === '/hub/training/academy/lingo') {
    return renderPokerAcademyLingoMarkdown();
  }
  if (cleanPath === '/hub/training/academy/felt-lab') {
    return renderPokerAcademyFeltLabMarkdown();
  }
  const academyCourseMatch = cleanPath.match(/^\/hub\/training\/academy\/(phase-[1-5])\/(course-[1-5]-[1-4])$/);
  if (academyCourseMatch) {
    return renderPokerAcademyCourseMarkdown(academyCourseMatch[1], academyCourseMatch[2]);
  }

  if (cleanPath === '/tools') {
    return renderToolsDirectoryMarkdown();
  }
  if (cleanPath === '/tools/embeds') {
    return renderEmbedsMarkdown();
  }
  if (cleanPath === '/tools/poker-odds-calculator') {
    return withLiveScenario(renderPokerOddsCalculatorMarkdown({
      ...query,
      hand1: query.hand1 || query.h0 || (query.h2 ? query.h1 : '') || '',
      hand2: query.hand2 || (query.h0 ? query.h1 : query.h2) || '',
    }));
  }
  if (cleanPath === '/tools/icm-calculator') {
    return withLiveScenario(renderIcmCalculatorMarkdown(query));
  }
  if (cleanPath === '/tools/pot-odds-calculator') {
    return withLiveScenario(renderPotOddsCalculatorMarkdown(query));
  }
  if (cleanPath === '/tools/bankroll-calculator') {
    return withLiveScenario(renderBankrollCalculatorMarkdown(query));
  }
  if (cleanPath === '/tools/push-fold-calculator') {
    // The page writes stack, pos and ante; the renderer destructures stackBb, position and ante.
    return withLiveScenario(renderPushFoldCalculatorMarkdown({
      stackBb: query.stack ?? query.stackBb ?? query.bb,
      position: query.pos ?? query.position,
      ante: query.ante ?? query.antePct,
    }));
  }
  if (cleanPath === '/tools/bounty-calculator') {
    // The page's URL keys, mapped to the names the renderer reads.
    return withLiveScenario(renderBountyCalculatorMarkdown({
      startStack: query.startStack ?? query.startingStack,
      startBounty: query.startBounty,
      targetBounty: query.targetBounty,
      regular: query.regular,
      nowPct: query.nowPct,
      pot: query.pot ?? query.potChips,
      call: query.call ?? query.callChips,
      bountyDollars: query.bountyDollars,
      startingBuyInPool: query.startingBuyInPool,
    }));
  }
  if (cleanPath === '/tools/poker-winrate-calculator') {
    return withLiveScenario(renderPokerWinrateCalculatorMarkdown(query));
  }
  if (cleanPath === '/tools/preflop-ranges') {
    return renderPreflopRangesMarkdown(query);
  }
  if (cleanPath.startsWith('/tools/preflop-ranges/')) {
    const position = cleanPath.slice('/tools/preflop-ranges/'.length).toUpperCase();
    return renderPreflopRangesMarkdown({ ...query, position });
  }
  if (cleanPath === '/tools/side-pot-calculator') {
    return withLiveScenario(renderSidePotCalculatorMarkdown(query));
  }
  if (cleanPath === '/tools/blind-structure-calculator') {
    return withLiveScenario(renderBlindStructureCalculatorMarkdown(query));
  }
  if (cleanPath === '/tools/spr-calculator') {
    return withLiveScenario(renderSprCalculatorMarkdown(query));
  }
  if (cleanPath === '/tools/plo-bet-calculator') {
    return withLiveScenario(renderPloBetCalculatorMarkdown(query));
  }
  if (cleanPath === '/tools/payout-calculator') {
    // Map the page's address-bar keys to the renderer's parameters.
    return withLiveScenario(renderPayoutCalculatorMarkdown({
      entries: query.entries ?? query.totalEntries,
      rebuys: query.rebuys,
      buyIn: query.buyIn ?? query.buyin,
      fee: query.fee ?? query.houseFee,
      added: query.added ?? query.addedMoney,
      preset: query.preset,
      paidPct: query.paidPct,
    }));
  }
  if (cleanPath === '/tools/rake-calculator') {
    // The renderer maps the page's URL keys (bb, pct, cap, promo, hph, share, avgpot, players, pots, time) itself.
    return withLiveScenario(renderRakeCalculatorMarkdown(query));
  }
  if (cleanPath === '/tools/3bet-calculator') {
    // The page's URL keys (open, callers, pos, stack); openSize and threeBetSize stay as aliases.
    return withLiveScenario(renderThreeBetCalculatorMarkdown({
      open: query.open ?? query.openSize,
      callers: query.callers,
      pos: query.pos ?? query.position,
      stack: query.stack,
      threeBetSize: query.threeBetSize,
    }));
  }
  if (cleanPath === '/tools/chop-calculator') {
    return withLiveScenario(renderChopCalculatorMarkdown(query));
  }
  if (cleanPath === '/tools/variance-calculator') {
    return withLiveScenario(renderVarianceCalculatorMarkdown(query));
  }
  if (cleanPath === '/tools/outs-calculator') {
    return withLiveScenario(renderOutsCalculatorMarkdown(query));
  }
  if (cleanPath === '/tools/poker-tax-calculator') {
    // Map the page's URL keys to the names the renderer destructures.
    return withLiveScenario(renderPokerTaxCalculatorMarkdown({
      wins: query.wins,
      losses: query.losses,
      status: query.status,
      expenses: query.expenses,
      otherIncome: query.income,
      tourneyNet: query.tourney,
    }));
  }
  if (cleanPath === '/tools/staking-calculator') {
    return withLiveScenario(renderStakingCalculatorMarkdown(query));
  }
  if (cleanPath === '/tools/iso-calculator') {
    return withLiveScenario(renderIsoCalculatorMarkdown({
      limpers: query.limpers,
      pos: query.pos,
      stack: query.stack,
      env: query.env,
      bb: query.bb,
    }));
  }
  if (cleanPath === '/tools/home-game-kit') {
    return withLiveScenario(renderHomeGameKitMarkdown(query));
  }
  if (cleanPath === '/tools/format-quiz') {
    return withLiveScenario(renderFormatQuizMarkdown(query));
  }
  if (cleanPath === '/tools/board-texture-analyzer') {
    return withLiveScenario(renderBoardTextureAnalyzerMarkdown(query));
  }
  if (cleanPath === '/tools/m-ratio-calculator') {
    return withLiveScenario(renderMRatioCalculatorMarkdown(query));
  }
  if (cleanPath === '/tools/session-planner') {
    return withLiveScenario(renderSessionPlannerMarkdown(query));
  }
  if (cleanPath === '/tools/straddle-calculator') {
    // The renderer maps the page's URL keys (blinds, type, stack, limpers, raise, ante, players, board) itself.
    return withLiveScenario(renderStraddleCalculatorMarkdown(query));
  }
  if (cleanPath === '/tools/hand-converter') {
    return withLiveScenario(renderHandConverterMarkdown(query));
  }
  if (cleanPath === '/tools/satellite-calculator') {
    return withLiveScenario(renderSatelliteCalculatorMarkdown({
      totalPlayers: query.total,
      startingStack: query.start,
      seatsAwarded: query.seats,
      playersRemaining: query.rem,
      heroStack: query.hero,
      bb: query.bb,
      stacks: query.stacks,
    }));
  }
  if (cleanPath === '/tools/promo-ev-calculator') {
    // Map the page's URL keys to the names the renderer destructures.
    return withLiveScenario(renderPromoEvCalculatorMarkdown({
      jackpotPool: query.pool,
      qualifier: query.tier ?? query.qual,
      loserPct: query.loser,
      winnerPct: query.winner,
      tablePct: query.table,
      roomPct: query.room,
      playersAtTable: query.players,
      promoDrop: query.drop,
      highHandPrize: query.hh,
      activeTables: query.tables,
    }));
  }
  if (
    cleanPath === '/tools/who-wins-calculator' ||
    cleanPath === '/tools/what-beats-what' ||
    cleanPath === '/tools/showdown-calculator'
  ) {
    return withLiveScenario(renderWhoWinsCalculatorMarkdown(query));
  }
  if (cleanPath === '/tools/mixed-game-placards') {
    // The page writes `orbit`; the renderer reads `handsPerGame`.
    return withLiveScenario(renderMixedGamePlacardsMarkdown({
      preset: query?.preset,
      handsPerGame: query?.handsPerGame ?? query?.orbit,
    }));
  }
  if (cleanPath === '/tools/poker-iq-test') {
    return withLiveScenario(renderPokerIqTestMarkdown(query));
  }
  if (cleanPath === '/tools/gto-leak-finder') {
    const url = `${SITE}/tools/gto-leak-finder`;
    return withLiveScenario([
      '# 60-Second GTO Poker Leak Finder Diagnostic | Smarter.Poker',
      '',
      `> Source: [60-Second GTO Poker Leak Finder on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'The Smarter.Poker 60-Second GTO Poker Leak Finder Grades Players Across 5 Realistic 100BB 6-Max Cash And MTT Final-Table ICM Decision Spots Spanning Preflop 3-Bet Defense, Flop C-Bet Discipline, Turn Barrel Selection, River Bluff-Catching, And Short-Stack ICM Shove/Fold. Each Spot Measures Solver Frequencies And Estimated BB/100 EV Loss, Linking Directly To Targeted Free Drills Inside Smarter.Poker.',
      '',
      '## Five Diagnostic Leak Pillars',
      '| Pillar | Format | Core GTO Principle | Targeted Smarter.Poker Tool |',
      '| :--- | :--- | :--- | :--- |',
      '| Preflop 3-Bet Defense | 100BB 6-Max Cash | Polarized BTN 3-Betting & Blocker Selection | /tools/preflop-ranges |',
      '| Flop C-Bet Discipline | 100BB 6-Max Cash | Range Advantage Vs Connected Wet Textures | /tools/board-texture-analyzer |',
      '| Turn Barrel Selection | 100BB 6-Max Cash | Nut Advantage & Equity Deniability | /hub/training |',
      '| River Bluff-Catching | 100BB 6-Max Cash | Minimum Defense Frequency & Removal Blockers | /tools/bluff-catching-calculator |',
      '| MTT ICM Shove/Fold | Final Table Bubble | Risk Premium & Bubble Factor Equity Shifts | /tools/icm-calculator |',
    ].join('\n'));
  }
  if (cleanPath === '/tools/plo-outs-calculator') {
    const url = `${SITE}/tools/plo-outs-calculator`;
    return withLiveScenario([
      '# Pot-Limit Omaha (PLO) Straight Wrap & Flush Redraw Outs Calculator | Smarter.Poker',
      '',
      `> Source: [PLO Wrap & Redraw Outs Calculator on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'In 4-Card Pot-Limit Omaha (PLO4), Straight Draws Expand Into Multi-Card Wraps With 13 To 20 Outs Across 45 Unseen Cards On The Flop (44 In PLO5). The Smarter.Poker PLO Wrap Calculator Counts The Outs Of Each Example Hand By Dealing Every Turn Card, Marks An Out As A Nut Out Only When No Other Two-Card Holding Beats It, And Reports Exact Flop Equity Against Top Set Over All 820 Runouts. Hit Probability Is Not Equity.',
      '',
      '## PLO Straight Wrap Benchmarks (PLO4, 45 Unseen Cards On Flop)',
      ...ploOutsMarkdownTable(),
      '',
      `- ${PLO_OUTS_METHOD_LINE}`,
      '',
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n'));
  }
  if (cleanPath === '/tools/late-reg-calculator') {
    return withLiveScenario(renderLateRegCalculatorMarkdown(lateRegInputFromQuery(query)));
  }
  if (cleanPath === '/tools/winrate-confidence-calculator') {
    const url = `${SITE}/tools/winrate-confidence-calculator`;
    return withLiveScenario([
      '# Poker Winrate 70%, 95% & 99% Confidence Interval & Sample Size Calculator | Smarter.Poker',
      '',
      `> Source: [Poker Winrate Confidence Interval Calculator on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'Calculates Standard Error (`SE = StdDev / sqrt(Hands / 100)`), 70%, 95%, And 99% Normal Confidence Bands Around Observed BB/100 Or $/Hr Winrates, Probability Of True Loss Over A Sample, And Minimum Hands Required To Prove A Winning Edge At 95% Statistical Confidence.',
      '',
      '## 95% Winrate Margin Of Error By Sample Size',
      `Computed As 1.96 x SD / Square Root Of (Hands / 100) At ${MARGIN_TABLE_NLH_SD} BB/100 (NLH) And ${MARGIN_TABLE_PLO_SD} BB/100 (PLO4).`,
      '',
      '| Hand Sample Size | NLH 95% Margin | PLO4 95% Margin | What It Means |',
      '| :--- | :--- | :--- | :--- |',
      ...marginTableRows().map(
        (row) => `| ${row.sampleSize} | +/- ${row.nlhMargin95.toFixed(1)} BB/100 | +/- ${row.ploMargin95.toFixed(1)} BB/100 | ${row.reliability} |`
      ),
      '',
      `- ${WINRATE_CONFIDENCE_MODEL_NOTE}`,
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n'));
  }
  if (cleanPath === '/tools/poker-trip-planner') {
    const url = `${SITE}/tools/poker-trip-planner`;
    return withLiveScenario([
      '# Poker Festival & Las Vegas Trip Expense Overhead & Breakeven Calculator | Smarter.Poker',
      '',
      `> Source: [Poker Festival Trip Expense Planner on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'Travelling To A Live Poker Series (WSOP, WPT, MSPT, EPT) Adds Flights, Hotel, Resort Fees, Dining, And Rideshare Overhead That Acts As An Extra Expense Rake On Planned Buy-Ins. The Smarter.Poker Trip Planner Computes Effective Expense Rake %, Net Trip EV After Travel, And Required Breakeven Series Cashes.',
      '',
      `- **Expense Rake Definition**: Travel Overhead Divided By Total Action, ${TRIP_RAKE_LABEL}.`,
      `- **${TRIP_METHOD_LINE}**`,
      `- **Bankroll To Bring**: ${TRIP_BANKROLL_RULE.text}.`,
      (() => {
        const trip = tripBudget(TRIP_DEFAULTS);
        return `- **Worked Example (Calculator Defaults)**: ${trip.days} Days, $${trip.flight} Flight, $${trip.hotel}/Night, $${trip.food}/Day = $${Math.round(trip.overhead).toLocaleString('en-US')} Overhead On $${Math.round(trip.totalAction).toLocaleString('en-US')} Total Action ($${trip.buyins.toLocaleString('en-US')} x ${trip.bullets} Bullets) = ${trip.expenseRakePct.toFixed(1)}% Expense Rake; Break-Even Gross Winnings $${Math.round(trip.breakEven).toLocaleString('en-US')}.`;
      })(),
      '',
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n'));
  }
  if (cleanPath === '/tools/shot-clock') {
    const url = `${SITE}/tools/shot-clock`;
    return withLiveScenario([
      '# Live Poker Tournament Shot Clock (15s/30s) & Time-Bank Card Manager | Smarter.Poker',
      '',
      `> Source: [Live Poker Shot Clock & Time-Bank Timer on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'Browser-Native High-Roller And Home Game Poker Action Shot Clock Featuring Configurable 15-Second Preflop And 30-Second Postflop Action Timers, 10-Second Warning Beeps, One-Tap Time-Bank Card Extensions (+30s / +60s), And Printable Physical Time-Bank Cards.',
      '',
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n'));
  }
  if (cleanPath === '/tools/geometric-bet-calculator') {
    const url = `${SITE}/tools/geometric-bet-calculator`;
    return withLiveScenario([
      '# Multi-Street 2e & 3e Geometric Bet Sizing Calculator | Smarter.Poker',
      '',
      `> Source: [Multi-Street Geometric Bet Sizing Calculator on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'Computes The Exact Constant Pot-Percentage Bet Size `g = (((2S + P) / P)^(1/n) - 1) / 2` Required Across 1, 2 (`2e`), Or 3 (`3e`) Betting Streets To Put The Remaining Effective Stack All-In Smoothly On The River Along With Defender MDF `1 / (1 + g)`, Balanced Bluff Share Of The Betting Range `g / (1 + 2g)` And Break-Even Fold Frequency (Alpha) `g / (1 + g)`. A Pot-Sized Bet Is One Third Bluffs, Not One Half.',
      '',
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n'));
  }
  if (cleanPath === '/tools/table-selection-calculator') {
    const url = `${SITE}/tools/table-selection-calculator`;
    return withLiveScenario([
      '# Live Cash Game Table Selection & Profitability Scorer (S-Tier To F) | Smarter.Poker',
      '',
      `> Source: [Live Cash Game Table Selection Calculator on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'Grades A Live Cash Game Table From `S` To `F` With One Rule-Of-Thumb Estimate In Big Blinds Per Hour, Built From Recreational Player Count, Average Stack Depth, Straddle Frequency, Bomb Pots And The Rake Cap. It Is An Estimate From A Stated Rule, Not A Measured Win Rate.',
      '',
      `- **Rule**: ${TABLE_RULE_TEXT}`,
      `- **Tiers**: ${TABLE_TIER_TEXT}`,
      `- **${TABLE_METHOD_LINE}**`,
      (() => {
        const est = tableEstimate(TABLE_DEFAULTS);
        return `- **Worked Example (Calculator Defaults)**: ${est.recs} Recreational Players, ${est.depth} BB Deep, ${est.straddle}% Straddles, ${est.bomb} Bomb Pot Per Orbit, $${est.rake} Rake Cap At $${est.bb} Big Blind: Rule-Of-Thumb Estimate ${est.netBbHr.toFixed(1)} BB/Hr After Rake, Tier ${est.tierLabel}.`;
      })(),
      '',
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n'));
  }
  if (cleanPath === '/tools/mtt-grind-planner') {
    const url = `${SITE}/tools/mtt-grind-planner`;
    return withLiveScenario([
      '# Multi-Table Tournament (MTT) Grind Session & ABI Bankroll Planner | Smarter.Poker',
      '',
      `> Source: [MTT Grind Session & ABI Planner on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'Calculates Total Multi-Table Tournament Session Exposure Including Re-Entries, Average Buy-In (ABI) Bankroll Multiple, Binomial Probability Of A Zero-Cash Session (`(1 - ITM)^N`, With Your ITM Rate As An Input), And Expected Session Net Dollar Profit (Exposure x ROI).',
      '',
      `- **${MTT_METHOD_LINE}**`,
      `- **${MTT_FIELD_RULE.text}**`,
      (() => {
        const plan = mttGrindPlan(MTT_DEFAULTS);
        return `- **Worked Example (Calculator Defaults)**: ${plan.mtts} Tournaments At $${plan.abi} ABI + ${plan.bullets}% Re-Entry Allowance = $${Math.round(plan.totalExposure).toLocaleString('en-US')} Exposure; Expected Profit ${signedDollars(Math.round(plan.expectedProfit))} At ${plan.roi}% ROI; Zero-Cash Probability ${plan.zeroCashPct.toFixed(1)}% At A ${plan.itm}% ITM Rate; Bankroll At 100 / 200 Effective ABIs $${Math.round(plan.bankroll100).toLocaleString('en-US')} / $${Math.round(plan.bankroll200).toLocaleString('en-US')}.`;
      })(),
      '',
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n'));
  }
  if (cleanPath === '/tools/multiway-all-in-calculator') {
    const url = `${SITE}/tools/multiway-all-in-calculator`;
    return withLiveScenario([
      '# 3-Way Multiway All-In Main & Side-Pot EV Calculator | Smarter.Poker',
      '',
      `> Source: [3-Way Multiway All-In EV Calculator on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'Computes Main-Pot And Side-Pot Expected Value Across 3-Way All-In Showdowns With Unequal Chip Stacks And Dead Money (`EV = P_main * MainPot + P_side * SidePot - Chips Risked`). With Hole Cards Entered, Every Remaining Board Is Dealt Once And Each Pot Goes To The Best Hand Among Only The Players Eligible For It. Side-Pot Equity Is Not The Main-Pot Equity Rescaled: With AA, KK And QQ All-In, KK Holds About 19% Of The Three-Way Pot But Beats QQ Alone About 81% Of The Time.',
      '',
      ...multiwayMarkdownReference(),
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n'));
  }
  if (cleanPath === '/tools/mystery-bounty-tracker') {
    const url = `${SITE}/tools/mystery-bounty-tracker`;
    return withLiveScenario([
      '# Live Mystery Bounty Pool Tracker, Envelope EV & Chip-Equivalence Calculator | Smarter.Poker',
      '',
      `> Source: [Live Mystery Bounty Pool Tracker on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'Tracks Remaining Unopened Mystery Bounty Envelopes In Real Time During Day 2 / In-The-Money Play, Computing Average Dollar EV Per Knockout (`RemainingBountyPool / EnvelopesRemaining`), Chip-Equivalent Value (`AvgEnvelopeEV / (RegularPrizePoolDollars / ChipsInPlay)`), Top-Prize Draw Probability (`1 / EnvelopesLeft`), And Adjusted All-In Calling Equity (`Call / (Pot + Call + BountyChips)`).',
      '',
      ...mysteryMarkdownTableLines(),
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n'));
  }
  if (cleanPath === '/tools/bubble-factor-calculator') {
    const url = `${SITE}/tools/bubble-factor-calculator`;
    return withLiveScenario([
      '# Tournament ICM Bubble Factor, Risk Premium & Required Calling Equity Matrix | Smarter.Poker',
      '',
      `> Source: [ICM Bubble Factor & Risk Premium Calculator on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'Computes Pairwise Malmuth-Harville Independent Chip Model (ICM) Bubble Factors (`BF = DollarEV_Lost / DollarEV_Gained`), ICM Risk Premium Percentage (`ReqEquity_ICM - 50%`), And Exact All-In Calling Equity Thresholds (`BF / (BF + 1)`) Across Final Tables, Stone Money Bubbles, And Satellite Seat Bubbles.',
      '',
      '## Bubble Factor To Required Calling Equity Conversion',
      'Required Equity = BF / (BF + 1); Risk Premium = Required Equity - 50%. The Bubble Factors Listed Are Illustrative Inputs; The Other Columns Are Computed From Them.',
      '',
      '| Bubble Factor (BF) | Required All-In Calling Equity | ICM Risk Premium |',
      '| :--- | :--- | :--- |',
      ...bubbleFactorEquityRows().map(
        (row) => `| **${row.bubbleFactor.toFixed(2)}x** | ${row.requiredEquityPct.toFixed(1)}% Equity | +${row.riskPremiumPct.toFixed(1)}% |`,
      ),
      '',
      `- **Default Table**: Stacks ${BUBBLE_FACTOR_DEFAULTS.stacks.join(' / ')} BB, Prizes ${BUBBLE_FACTOR_DEFAULTS.payouts.map((p) => `$${p.toLocaleString('en-US')}`).join(' / ')}`,
      `- **${BUBBLE_FACTOR_METHOD_LINE}**`,
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n'));
  }
  if (cleanPath === '/tools/bluff-catching-calculator') {
    const url = `${SITE}/tools/bluff-catching-calculator`;
    return withLiveScenario([
      '# River Bluff-Catching, Minimum Defense Frequency (MDF) & Blocker Removal EV Calculator | Smarter.Poker',
      '',
      `> Source: [River Bluff-Catching & Blocker EV Calculator on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'Evaluates River Bluff-Catching Expected Value ($EV) By Combining The Break-Even Bluff Share (`Required Bluff Share = Bet / (Pot + 2 * Bet)`), Minimum Defense Frequency (`MDF = Pot / (Pot + Bet)`), And Card-Removal Blocker Adjustments To Villain\'s Value And Bluff Combos.',
      '',
      '## River Bet Sizing, Break-Even Bluff % & Blocker Impact Matrix ($100 River Pot)',
      '| River Bet Size | Total Final Pot | Required Villain Bluff % | Hero MDF % | Balanced Value Per Bluff |',
      '| :--- | :--- | :--- | :--- | :--- |',
      ...bluffCatchBenchmarkRows().map(
        (row) => `| **${row.label} ($${row.bet})** | $${row.finalPot} | ${row.requiredPct}% Bluffs Needed | ${row.mdfPct}% MDF | ${row.valuePerBluff} : 1 |`,
      ),
      '',
      `- ${BLUFF_CATCH_METHOD_LINE}`,
      '',
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n'));
  }
  if (cleanPath === '/tools/multi-street-ev-calculator') {
    const url = `${SITE}/tools/multi-street-ev-calculator`;
    return withLiveScenario([
      '# Multi-Street Flop-Turn-River Barrel, Cumulative Fold Equity & Pot Growth Calculator | Smarter.Poker',
      '',
      `> Source: [Multi-Street Barrel & Fold Equity Calculator on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'Models Street-By-Street Pot Growth, Remaining Effective Stack-To-Pot Ratio (SPR), Villain Call-Through Probability (`(1 - f1) * (1 - f2) * (1 - f3)`), And Cumulative Triple-Barrel Bluff Breakeven Thresholds Across Flop, Turn, And River Betting Lines.',
      '',
      '## Triple-Barrel Sizing & Cumulative Fold Benchmarks (10 BB Starting Pot, Defender Continues At Exactly MDF On Each Street, Stacks Not Capped)',
      '| Barrel Line (Flop / Turn / River) | Final Pot If Called Down | Total Chips Risked | Share Of Flop Range Reaching Showdown At MDF | Cumulative Folds At MDF |',
      '| :--- | :--- | :--- | :--- | :--- |',
      ...barrelBenchmarkRows(10).map(
        (row) =>
          `| **${row.label}** | ${row.riverPot.toFixed(1)} BB | ${row.totalRisked.toFixed(1)} BB | ${row.reachPct.toFixed(1)}% Reach Showdown | **${row.foldPct.toFixed(1)}% Cumulative Folds** |`
      ),
      '',
      `> ${BARREL_METHOD_LINE} The Table Uses MDF = 1 / (1 + Bet Fraction) In Place Of A Fold Estimate.`,
      '',
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n'));
  }
  if (cleanPath === '/tools/heads-up-push-fold-calculator') {
    const url = `${SITE}/tools/heads-up-push-fold-calculator`;
    // Every figure is read from src/lib/poker/tools/heads-up-push-fold-calculator.mjs (the generated Nash table).
    const hu = solveHeadsUpPushFold({ stackBb: query.bb ?? query.stack, role: query.role, ante: query.ante });
    const huRows = headsUpReferenceRows([3, 5, 8, 10, 12, 15, 20], hu.ante);
    return withLiveScenario([
      '# Heads-Up Push Or Fold Nash Equilibrium Chart (1BB-20BB) | Smarter.Poker',
      '',
      `> Source: [Heads-Up Nash Push/Fold Calculator on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'Nash Equilibrium Of Heads-Up Push Or Fold For Effective Stacks Of 1 To 20 Big Blinds, With And Without A Big Blind Ante: The Small Blind May Only Push All In Or Fold And The Big Blind May Only Call Or Fold. Limps And Small Raises Are Not Part Of This Game.',
      '',
      `## Selected Spot: ${hu.stackBb} BB, ${hu.anteLabel}`,
      `- **Small Blind Nash Push**: ${hu.pushPct.toFixed(1)}% (${hu.pushCombos} Of 1,326 Combos): ${hu.pushRange}`,
      `- **Big Blind Nash Call**: ${hu.callPct.toFixed(1)}% (${hu.callCombos} Combos): ${hu.callRange}`,
      `- **Dead Money Before The Push**: ${hu.deadPotBb.toFixed(1)} BB`,
      '',
      `## Heads-Up Nash Push And Call Frequencies By Stack (${hu.anteLabel})`,
      '| Effective Stack | Small Blind Push % | Big Blind Call % | Small Blind Push Range | Big Blind Call Range |',
      '| :--- | :--- | :--- | :--- | :--- |',
      ...huRows.map((row) => `| **${row.stackBb} BB** | ${row.pushPct.toFixed(1)}% | ${row.callPct.toFixed(1)}% | ${row.pushRange} | ${row.callRange} |`),
      '',
      '## Method',
      `- ${HEADS_UP_METHOD_LINE}`,
      `- ${HEADS_UP_NOT_MODELLED_LINE}`,
      '',
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n'));
  }
  if (cleanPath === '/tools/blind-vs-blind-calculator') {
    const url = `${SITE}/tools/blind-vs-blind-calculator`;
    // Every figure is read from src/lib/poker/tools/blind-vs-blind-calculator.mjs.
    const bvb = solveBlindVsBlind({ stackBb: query.bb ?? query.stack, action: query.action, sizing: query.sizing });
    return withLiveScenario([
      '# Blind-Vs-Blind (SB Vs BB) Pot Odds, MDF & Hand Chart Explorer | Smarter.Poker',
      '',
      `> Source: [Blind-Vs-Blind (SB Vs BB) Explorer on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'Exact Big Blind Pot Odds And Minimum Defence Frequency Against A Small Blind Open, Plus An Approximate Rule-Of-Thumb Hand Chart For 100BB, 50BB And 25BB. The Chart Is Not A Solver Output.',
      '',
      '## Big Blind Pot Odds & Minimum Defence Frequency By Open Size (Exact, No Ante)',
      '| Small Blind Open | Big Blind Pot Odds | Equity Needed To Call | Minimum Defence Frequency |',
      '| :--- | :--- | :--- | :--- |',
      ...bvbPotOddsRows([2.0, 2.5, 3.0, 3.5, 4.0]).map((row) => `| **${row.sizing.toFixed(1)} BB** | ${row.bbPotOddsRatio.toFixed(2)} : 1 | ${row.bbRequiredEquityPct.toFixed(1)}% | ${row.bbMdfPct.toFixed(1)}% |`),
      '',
      `## ${BVB_CHART_LABEL}`,
      `Selected Node: ${bvb.stackBb} BB ${bvb.actionLabel} At ${bvb.sizing.toFixed(1)} BB: ${bvb.raiseWord} ${bvb.raisePct.toFixed(1)}%${bvb.hasPassive ? `, ${bvb.passiveWord} ${bvb.passivePct.toFixed(1)}%` : ''}, Fold ${bvb.foldPct.toFixed(1)}%.`,
      '',
      '| Node | Size | Raise Share | Limp / Call / Check Share | Fold Share |',
      '| :--- | :--- | :--- | :--- | :--- |',
      ...bvbReferenceRows().map((row) => `| **${row.stackBb} BB ${row.actionLabel}** | ${row.sizing.toFixed(1)} BB | ${row.raiseWord} ${row.raisePct.toFixed(1)}% | ${row.hasPassive ? `${row.passiveWord} ${row.passivePct.toFixed(1)}%` : 'None'} | ${row.foldPct.toFixed(1)}% |`),
      '',
      '## Method',
      `- ${BVB_METHOD_LINE}`,
      `- ${BVB_CHART_RULE}`,
      `- ${BVB_NOT_MODELLED_LINE}`,
      '',
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n'));
  }
  if (cleanPath === '/tools/shot-taking-calculator') {
    const url = `${SITE}/tools/shot-taking-calculator`;
    return withLiveScenario([
      '# Bankroll Shot-Taking, Stake Move-Up & Stop-Loss Ladder Calculator | Smarter.Poker',
      '',
      `> Source: [Bankroll Shot-Taking & Move-Up Calculator on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'Builds A Disciplined Two-Tier Bankroll Shot-Taking Plan For Players Moving Up In Cash Game Stakes: The Shot Budget In Higher-Stake Buy-Ins, The Move-Down Bankroll Floor (Bankroll Minus The Stop-Loss), Base-Stake Buy-Ins Left After A Failed Shot, The Probability Of Gaining The Stick Target Before Hitting The Floor, And Base-Stake Rebuild Hours.',
      '',
      `- ${SHOT_TAKING_MODEL_LINE}`,
      '',
      '## Example Shot Plans Solved By The Calculator',
      '| Stake Move-Up | Bankroll | Shot Allocation | Move-Down Floor | Base Cushion If Shot Fails | Stick Probability (+5 Shot Buy-Ins, 85 SD) | Rebuild Time If Shot Fails |',
      '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
      // Generated: every cell is solved by the shared shot-taking module.
      ...shotReferenceRows().map(({ scenario, plan }) => {
        const usd = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
        return `| **${scenario.label}** | ${usd(plan.bankroll)} | ${plan.stopLossBi} Shot Buy-Ins (${usd(plan.stopLossDollars)}) | ${usd(plan.moveDownFloorDollars)} | ${plan.baseBuyInsAtFloor.toFixed(1)} Base Buy-Ins | ${formatShotProbabilityPct(plan.stickProbability)}% At ${plan.wrShot} BB/100 | ${formatShotRebuildHours(plan.rebuildHours)} At ${plan.wrBase} BB/100, ${plan.handsPerHour} Hands/Hr |`;
      }),
      '',
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n'));
  }
  if (cleanPath === '/tools/warmup-cooldown-routine') {
    const url = `${SITE}/tools/warmup-cooldown-routine`;
    return withLiveScenario([
      '# Pre-Session Mental Game Warm-Up, A-Game Readiness & Post-Session Cooldown Builder | Smarter.Poker',
      '',
      `> Source: [Pre-Session Mental Game Warm-Up & Cooldown Builder on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'Interactive 3-Minute Pre-Session Mental Game Readiness Scorer And Post-Session Cooldown Journal Based On Jared Tendler\'s Inchworm Model. Evaluates Sleep Quality, Emotional Baseline, C-Game Leak Triggers, Hard Buy-In Stop-Loss Contracts, And Post-Session EV Decision Grading.',
      '',
      '## A-Game Readiness Diagnostic Scoring Tiers',
      '| Readiness Score | Mental Game Status | Recommended Session Duration & Table Limit | Mandatory Stop-Loss Rule |',
      '| :--- | :--- | :--- | :--- |',
      '| **85 - 100 / 100** | **Peak A-Game State** | Full Planned Session (4-8 Hours / High-Focus Tables) | 3.0 Buy-Ins Hard Stop-Loss |',
      '| **65 - 84 / 100** | **Solid B-Game Baseline** | Standard Session With 90-Minute Hydration/Tilt Check-Ins | 2.5 Buy-Ins Hard Stop-Loss |',
      '| **45 - 64 / 100** | **Fatigue / Tilt Warning** | Short 2-Hour Cap Or Drop Down One Stake Tier | 1.5 Buy-Ins Strict Stop-Loss |',
      '| **< 45 / 100** | **Compromised C-Game** | **Do Not Sit At Real-Money Tables**; Run 20-Min GTO Drills | 0 Buy-Ins (Study Day Only) |',
      '',
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n'));
  }
  if (cleanPath === '/tools/home-game-director') {
    return withLiveScenario(renderHomeGameDirectorMarkdown(query));
  }
  if (cleanPath === '/learn/formulas') {
    return renderFormulasIndexMarkdown();
  }
  if (cleanPath.startsWith('/learn/formulas/')) {
    const slug = cleanPath.slice('/learn/formulas/'.length);
    return renderFormulaDetailMarkdown(slug);
  }
  if (cleanPath === '/learn/tournament-stages') {
    return renderTournamentStagesIndexMarkdown();
  }
  if (cleanPath.startsWith('/learn/tournament-stages/')) {
    const slug = cleanPath.slice('/learn/tournament-stages/'.length);
    return renderTournamentStageDetailMarkdown(slug);
  }
  if (cleanPath === '/learn/leaks') {
    return renderPokerLeaksIndexMarkdown();
  }
  if (cleanPath.startsWith('/learn/leaks/')) {
    const slug = cleanPath.slice('/learn/leaks/'.length);
    return renderPokerLeakDetailMarkdown(slug);
  }
  if (cleanPath === '/learn/hud-stats') {
    return renderHudStatsIndexMarkdown();
  }
  if (cleanPath.startsWith('/learn/hud-stats/')) {
    const slug = cleanPath.slice('/learn/hud-stats/'.length);
    return renderHudStatDetailMarkdown(slug);
  }
  if (cleanPath === '/learn/poker-myths-debunked') {
    return renderPokerMythsDebunkedMarkdown();
  }
  if (cleanPath === '/learn/format-migration-guide') {
    return renderFormatMigrationGuideMarkdown();
  }
  if (cleanPath === '/authors') {
    return renderAuthorsIndexMarkdown();
  }
  if (cleanPath.startsWith('/authors/')) {
    const slug = cleanPath.slice('/authors/'.length);
    return renderAuthorDetailMarkdown(slug);
  }
  if (cleanPath === '/compare/decision-matrix') {
    return renderCompareDecisionMatrixMarkdown();
  }
  if (cleanPath === '/poker-rooms') {
    const url = `${SITE}/poker-rooms`;
    return [
      '# Smarter.Poker Live Poker Rooms, Travel Corridors & Cardroom Intelligence Hub',
      '',
      `> Source: [Live Poker Room Guides & Travel Corridors Hub on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      `Central Geographic And Economic Intelligence Directory Covering ${currentRoomLabel()} Listed US Live Poker Venues Plus Global Destination Guides: 10 Border-State & Airport Travel Corridors, 6 Game-Format Venue Directories, 12 US Regional Metro Guides, 51 US State & DC Legality & Tax Profiles, 10 International Destination Guides, A 12-Month Seasonal Migration Calendar, And Live Floor Security & Dispute Protocols.`,
      '',
      '## Core Geographic & Cardroom Authority Hubs',
      `- **[Live Poker Travel & Airport Corridors Directory (${SITE}/poker-rooms/corridors)](${SITE}/poker-rooms/corridors)**: 10 Border-State & Airport Travel Corridors.`,
      `- **[Live Poker Rooms Ranked By Game Format (${SITE}/poker-rooms/by-game)](${SITE}/poker-rooms/by-game)**: 6 National Format Directories (PLO, Bomb Pots, Daily MTTs, Bad Beat Jackpots, Time-Rake Clubs, High-Stakes Cash).`,
      `- **[12-Month Seasonal Live Poker Migration Calendar (${SITE}/poker-rooms/seasonal-calendar)](${SITE}/poker-rooms/seasonal-calendar)**: Month-By-Month Action Forecast Jan To Dec.`,
      `- **[Live Casino Floor Security, Angle-Shooting & Disputes Guide (${SITE}/poker-rooms/security-and-disputes-guide)](${SITE}/poker-rooms/security-and-disputes-guide)**: TDA Rulings, Surveillance Camera Reviews & FinCEN $10,000 CTR Compliance.`,
      `- **[US Regional Live Poker City Market Strategy Guides (${SITE}/poker-rooms/guides)](${SITE}/poker-rooms/guides)**: 12 US Metro Hubs.`,
      `- **[US State Poker Legality, Income Tax & W-2G Directory (${SITE}/poker-rooms/states)](${SITE}/poker-rooms/states)**: All 50 US States & DC Regulatory Guides.`,
      `- **[International & Global Live Poker Destination Guides (${SITE}/poker-rooms/international)](${SITE}/poker-rooms/international)**: 10 Global Poker Capitals.`,
      `- **[First-Time Live Poker Room & Casino Comps Guides (${SITE}/poker-rooms/first-time-guide)](${SITE}/poker-rooms/first-time-guide)**: Check-In, Chip Colors, Etiquette & Comps.`,
      '',
      `- **GeoJSON Spatial Feed**: [${SITE}/api/ai/geo-directory.geojson](${SITE}/api/ai/geo-directory.geojson)`,
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n');
  }
  if (cleanPath === '/poker-rooms/corridors') {
    return renderPokerCorridorsIndexMarkdown();
  }
  if (cleanPath.startsWith('/poker-rooms/corridors/')) {
    const slug = cleanPath.slice('/poker-rooms/corridors/'.length);
    return renderPokerCorridorDetailMarkdown(slug);
  }
  if (cleanPath === '/poker-rooms/by-game') {
    return renderPokerRoomsByGameIndexMarkdown();
  }
  if (cleanPath.startsWith('/poker-rooms/by-game/')) {
    const slug = cleanPath.slice('/poker-rooms/by-game/'.length);
    return renderPokerRoomsByGameDetailMarkdown(slug);
  }
  if (cleanPath === '/poker-rooms/security-and-disputes-guide') {
    return renderSecurityAndDisputesGuideMarkdown();
  }
  if (cleanPath === '/poker-rooms/seasonal-calendar') {
    return renderSeasonalCalendarMarkdown();
  }
  if (cleanPath === '/research/annual-state-of-poker-2026') {
    return renderAnnualStateOfPoker2026Markdown();
  }
  if (cleanPath === '/research/benchmarks') {
    return renderResearchBenchmarksMarkdown();
  }
  if (cleanPath === '/facts') {
    return renderFactsLedgerMarkdown();
  }
  if (cleanPath === '/learn/player-types') {
    return renderPlayerTypesIndexMarkdown();
  }
  if (cleanPath.startsWith('/learn/player-types/')) {
    const slug = cleanPath.slice('/learn/player-types/'.length).toLowerCase();
    const matched = findPlayerArchetype(slug) || PLAYER_ARCHETYPES[0];
    return renderPlayerTypeDetailMarkdown(matched);
  }
  if (cleanPath === '/learn/board-textures') {
    return renderBoardTexturesIndexMarkdown();
  }
  if (cleanPath.startsWith('/learn/board-textures/')) {
    const slug = cleanPath.slice('/learn/board-textures/'.length).toLowerCase();
    const matched = findBoardTexture(slug) || BOARD_TEXTURES[0];
    return renderBoardTextureDetailMarkdown(matched);
  }
  if (cleanPath === '/learn/mental-game') {
    const url = `${SITE}/learn/mental-game`;
    return [
      '# Poker Mental Game, Tilt Control & Peak Performance Authority Guide | Smarter.Poker',
      '',
      `> Source: [Poker Mental Game & Tilt Control Guide on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'Scientific And Practical Guide To Mastering Poker Psychology: Identifying The Seven Types Of Tilt (Injustice Tilt, Hate-Losing Tilt, Mistake Tilt, Entitlement Tilt, Revenge Tilt, Desperation Tilt, And Winner Tilt), Executing The Jared Tendler Logic-Injection Reset, A/B/C-Game Inchworm Progression, And Enforcing Hard Stop-Loss Rules.',
      '',
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n');
  }
  if (cleanPath === '/learn/poker-as-a-business') {
    const url = `${SITE}/learn/poker-as-a-business`;
    return [
      '# Poker As A Business: Professional Bankroll, Schedule C Taxes, Entity Setup & Accounting Guide | Smarter.Poker',
      '',
      `> Source: [Poker As A Business Professional Guide on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      'Complete Operational Blueprint For Semi-Professional And Full-Time Poker Players: Separating Living Expenses From Risk Capital, IRS Schedule C Professional Gambler Qualification vs Recreational Schedule A Session Accounting, Form W-2G Compliance, Travel Deductibility, Staking Contracts, And Health/Retirement Planning.',
      '',
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      '',
    ].join('\n');
  }
  if (cleanPath === '/poker-rooms/international') {
    return renderInternationalGuidesIndexMarkdown();
  }
  if (cleanPath.startsWith('/poker-rooms/international/')) {
    const slug = cleanPath.slice('/poker-rooms/international/'.length).toLowerCase();
    const matched = findInternationalGuide(slug) || INTERNATIONAL_POKER_GUIDES[0];
    return renderInternationalGuideDetailMarkdown(matched);
  }
  if (cleanPath === '/learn/positions') {
    return renderPositionsIndexMarkdown();
  }
  if (cleanPath.startsWith('/learn/positions/')) {
    const slug = cleanPath.slice('/learn/positions/'.length);
    return renderPositionDetailMarkdown(slug);
  }
  if (cleanPath === '/learn/stakes') {
    return renderStakesIndexMarkdown();
  }
  if (cleanPath.startsWith('/learn/stakes/')) {
    const slug = cleanPath.slice('/learn/stakes/'.length);
    return renderStakeDetailMarkdown(slug);
  }
  if (cleanPath === '/learn/famous-hands') {
    return renderFamousHandsIndexMarkdown();
  }
  if (cleanPath.startsWith('/learn/famous-hands/')) {
    const slug = cleanPath.slice('/learn/famous-hands/'.length);
    return renderFamousHandDetailMarkdown(slug);
  }
  if (cleanPath === '/learn/roadmaps') {
    return renderRoadmapsIndexMarkdown();
  }
  if (cleanPath.startsWith('/learn/roadmaps/')) {
    const slug = cleanPath.slice('/learn/roadmaps/'.length);
    return renderRoadmapDetailMarkdown(slug);
  }
  if (cleanPath === '/poker-rooms/states') {
    return renderStatesIndexMarkdown();
  }
  if (cleanPath.startsWith('/poker-rooms/states/')) {
    const slug = cleanPath.slice('/poker-rooms/states/'.length);
    return renderStateDetailMarkdown(slug);
  }
  if (cleanPath === '/learn/poker-math') {
    return renderPokerMathMarkdown();
  }
  if (cleanPath === '/learn/cheat-sheets') {
    return renderCheatSheetsMarkdown();
  }
  if (cleanPath === '/learn/online-vs-live-poker') {
    return renderOnlineVsLiveMarkdown();
  }
  if (cleanPath === '/learn/live-poker-tells') {
    return renderLivePokerTellsMarkdown();
  }
  if (cleanPath === '/poker-rooms/comps-and-tipping-guide') {
    return renderCompsAndTippingMarkdown();
  }
  if (cleanPath === '/learn/matchups') {
    return renderMatchupsIndexMarkdown();
  }
  if (cleanPath.startsWith('/learn/matchups/')) {
    const slug = cleanPath.slice('/learn/matchups/'.length);
    return renderMatchupDetailMarkdown(slug);
  }
  if (cleanPath.startsWith('/tools/plo-matchups/')) {
    const slug = cleanPath.slice('/tools/plo-matchups/'.length).replace(/\/.*$/, '').trim();
    const spot = getPloMatchupSpot(slug);
    if (!spot) return null;
    const url = `${SITE}/tools/plo-matchups/${spot.slug}`;
    const formatTaxonomyWord = (value) =>
      String(value || '')
        .split('-')
        .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
        .join('-');
    const heroTax =
      Array.isArray(spot.heroCards) && spot.heroCards.length >= 4
        ? classifyPloHand({
            holeCards: spot.heroCards,
            boardCards: spot.boardCards || [],
            variant: spot.variant,
          })
        : null;
    const villainTax =
      Array.isArray(spot.villainCards) && spot.villainCards.length >= 4
        ? classifyPloHand({
            holeCards: spot.villainCards,
            boardCards: spot.boardCards || [],
            variant: spot.variant,
          })
        : null;
    const hTax = heroTax && heroTax.ok ? heroTax : null;
    const vTax = villainTax && villainTax.ok ? villainTax : null;
    const boardText =
      Array.isArray(spot.boardCards) && spot.boardCards.length > 0
        ? spot.boardCards.join(' ')
        : 'Preflop All-In';
    const lines = [
      `# ${spot.h1} | Smarter.Poker`,
      '',
      `> Source: [${spot.title}](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      spot.description,
      '',
      '## Exact Matchup Equity Breakdown',
      '',
      '| Metric | Value |',
      '| :--- | :--- |',
      `| **Variant** | ${spot.variantLabel} |`,
      `| **Hero Hand** | ${spot.heroLabel} (${Number(spot.heroEquityPct).toFixed(1)}%) |`,
      `| **Villain Hand** | ${spot.villainLabel} (${Number(spot.villainEquityPct).toFixed(1)}%) |`,
      `| **Board Context** | ${boardText} |`,
      `| **Tie Equity** | ${Number(spot.tiePct).toFixed(1)}% |`,
      `| **Equity Summary** | ${spot.equitySummary} |`,
    ];
    if (hTax || vTax) {
      lines.push(
        '',
        '## Structural Hand Taxonomy Analysis',
        '',
        `| Metric | ${hTax ? `Hero (${hTax.holeCards.join(' ')})` : 'Hero'} | ${vTax ? `Villain (${vTax.holeCards.join(' ')})` : 'Villain'} |`,
        '| :--- | :--- | :--- |',
        `| **Hand Class Bucket** | ${hTax ? hTax.bucketLabel : 'N/A'} | ${vTax ? vTax.bucketLabel : 'N/A'} |`,
        `| **Strength Tier** | ${hTax ? hTax.tier : 'N/A'} | ${vTax ? vTax.tier : 'N/A'} |`,
        `| **Suit Structure** | ${hTax ? formatTaxonomyWord(hTax.structure) : 'N/A'} | ${vTax ? formatTaxonomyWord(vTax.structure) : 'N/A'} |`,
        `| **Connectivity** | ${hTax ? formatTaxonomyWord(hTax.connectivity) : 'N/A'} | ${vTax ? formatTaxonomyWord(vTax.connectivity) : 'N/A'} |`,
        `| **Exact Wrap Outs** | ${hTax ? String(hTax.wrapOuts) : 'N/A'} | ${vTax ? String(vTax.wrapOuts) : 'N/A'} |`,
        `| **Nut Flush Blocker** | ${hTax ? (hTax.hasNutFlushBlocker ? 'Yes' : 'No') : 'N/A'} | ${vTax ? (vTax.hasNutFlushBlocker ? 'Yes' : 'No') : 'N/A'} |`,
        `| **PLO8 Low Eligibility** | ${hTax ? (hTax.lowEligible ? 'Eligible' : 'Not Eligible') : 'N/A'} | ${vTax ? (vTax.lowEligible ? 'Eligible' : 'Not Eligible') : 'N/A'} |`,
      );
    }
    if (Array.isArray(spot.takeaways) && spot.takeaways.length > 0) {
      lines.push('', '## Key Strategic Takeaways');
      for (const point of spot.takeaways) {
        lines.push(`- ${point}`);
      }
    }
    if (Array.isArray(spot.faqs) && spot.faqs.length > 0) {
      lines.push('', '## Frequently Asked Questions');
      for (const faq of spot.faqs) {
        lines.push(`### ${faq.q}`, faq.a, '');
      }
    }
    lines.push(
      '## Related Smarter.Poker PLO Tools',
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown Feed**: [${url}.md](${url}.md)`,
      `- **Free PLO Equity Calculator**: ${SITE}/hub/training/equity-calculator`,
      `- **PLO Straight Wrap Outs Calculator**: ${SITE}/tools/plo-outs-calculator`,
      `- **Best Free PLO Trainers & Calculators**: ${SITE}/compare/best-free-plo-trainers-and-calculators`,
      '',
    );
    return lines.join('\n');
  }
  if (cleanPath.startsWith('/tools/push-fold/')) {
    const slug = cleanPath.slice('/tools/push-fold/'.length).replace(/\/.*$/, '').trim();
    const spot = getPushFoldSpot(slug);
    if (!spot) return null;
    const url = `${SITE}/tools/push-fold/${spot.slug}`;
    const lines = [
      `# ${spot.h1} | Smarter.Poker`,
      '',
      `> Source: [${spot.title}](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      spot.description,
      '',
      `## Range Breakdown (${spot.modelLabel})`,
      '',
      `| Parameter | ${spot.modelLabel} |`,
      '| :--- | :--- |',
      `| **Effective Stack** | ${spot.stackBb}BB |`,
      `| **Table Seat / Position** | ${spot.position} |`,
      `| **Ante Structure** | ${spot.anteModel} |`,
      `| **${spot.isNash ? 'Nash Push Frequency' : 'Approximate Push Frequency'}** | ${spot.shovePct} |`,
      `| **${spot.isNash ? 'Nash Push Range' : 'Approximate Push Range'}** | ${spot.shoveRange} |`,
      `| **${spot.isNash ? 'Big Blind Nash Call Frequency' : 'Approximate Big Blind Call Frequency'}** | ${spot.bbCallPct} |`,
      `| **${spot.isNash ? 'Big Blind Nash Call Range' : 'Approximate Big Blind Call Range'}** | ${spot.bbCallRange} |`,
      `| **Method** | ${spot.methodLine} ${spot.notModelledLine} |`,
      `| **ICM Pay-Jump Adjustment** | ${spot.icmAdjustment} |`,
      `| **PKO Bounty Adjustment** | ${spot.pkoAdjustment} |`,
    ];
    if (Array.isArray(spot.takeaways) && spot.takeaways.length > 0) {
      lines.push('', '## Key Tournament Takeaways');
      for (const point of spot.takeaways) {
        lines.push(`- ${point}`);
      }
    }
    if (Array.isArray(spot.faqs) && spot.faqs.length > 0) {
      lines.push('', '## Frequently Asked Questions');
      for (const faq of spot.faqs) {
        lines.push(`### ${faq.q}`, faq.a, '');
      }
    }
    lines.push(
      '## Related Smarter.Poker Tournament Tools',
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown Feed**: [${url}.md](${url}.md)`,
      `- **Interactive Push/Fold Calculator**: ${SITE}/tools/push-fold-calculator`,
      `- **Malmuth-Harville ICM & PKO Calculator**: ${SITE}/hub/training/icm-calculator`,
      `- **Best Free Poker ICM Calculators**: ${SITE}/compare/best-free-poker-icm-calculators`,
      '',
    );
    return lines.join('\n');
  }
  if (cleanPath.startsWith('/tools/odds/')) {
    const slug = cleanPath.slice('/tools/odds/'.length).replace(/\.md$/i, '');
    const matchup = getToolHandMatchup(slug);
    if (!matchup) return null;
    const math = computeMatchupMathInsights(matchup);
    const lines = [
      `# ${matchup.handA} Vs ${matchup.handB} Preflop Poker Odds (${matchup.gameLabel})`,
      '',
      `- **Canonical URL:** https://smarter.poker/tools/odds/${matchup.slug}`,
      `- **Category:** ${matchup.category || matchup.gameLabel}`,
      `- **Audited By:** Smarter.Poker Quantitative Solver Desk (https://smarter.poker/authors/quantitative-solver-desk)`,
      '',
      '## Exact Preflop Equity Breakdown',
      '',
      `| Hand | Outright Win | Split Pot | Total Equity |`,
      `| --- | --- | --- | --- |`,
      `| ${matchup.handAName} (${matchup.handA}) | ${Number(matchup.winA).toFixed(2)}% | ${Number(matchup.tie).toFixed(2)}% | ${Number(matchup.equityA).toFixed(2)}% |`,
      `| ${matchup.handBName} (${matchup.handB}) | ${Number(matchup.winB).toFixed(2)}% | ${Number(matchup.tie).toFixed(2)}% | ${Number(matchup.equityB).toFixed(2)}% |`,
      '',
      '## All-In Pot Odds, EV And Variance Benchmarks',
      '',
      `- **Underdog Break-Even Pot Odds Ratio:** ${math.underdogBreakevenOddsRatio}:1`,
      `- **Underdog Max Call Sizing (% Of Pot):** ${math.underdogMaxCallPctOfPot}%`,
      `- **Favorite Expected Value Per 100bb All-In:** +${math.favoriteEvPer100bb} bb`,
      `- **Favorite Win/Loss Edge Ratio:** ${math.edgeMultiplier}x`,
      `- **Single-Trial Std Dev (100bb Pot):** ${math.stdDevPer100bbAllIn} bb`,
      `- **100-Trial Standard Deviation:** ${math.stdDev100TrialsBb} bb`,
      '',
      '## Related Smarter.Poker Tools',
      '',
      '- Full Multiway Poker Odds Calculator: https://smarter.poker/tools/poker-odds-calculator',
      '- Pot Odds & MDF Calculator: https://smarter.poker/tools/pot-odds-calculator',
      '- Poker Decision & Recommendation Matrix: https://smarter.poker/compare/decision-matrix',
      '',
    ];
    return lines.join('\n');
  }
  if (cleanPath === '/poker-series/guides') {
    return renderSeriesGuidesIndexMarkdown();
  }
  if (cleanPath.startsWith('/poker-series/guides/')) {
    const slug = cleanPath.slice('/poker-series/guides/'.length);
    return renderSeriesGuideDetailMarkdown(slug);
  }
  if (cleanPath === '/poker-rooms/first-time-guide') {
    return renderFirstTimeGuideMarkdown();
  }
  if (cleanPath === '/press') {
    return renderPressKitMarkdown();
  }
  if (cleanPath === '/search') {
    return renderSearchDirectoryMarkdown(query);
  }
  if (cleanPath === '/rules') {
    return renderRulesIndexMarkdown();
  }
  if (cleanPath.startsWith('/rules/')) {
    const slug = cleanPath.slice('/rules/'.length);
    return renderRuleDetailMarkdown(slug);
  }
  if (cleanPath === '/games') {
    return renderGamesIndexMarkdown();
  }
  if (cleanPath.startsWith('/games/')) {
    const slug = cleanPath.slice('/games/'.length);
    return renderGameVariantMarkdown(slug);
  }
  if (cleanPath === '/learn/poker-hand-rankings') {
    return renderPokerHandRankingsMarkdown();
  }
  if (cleanPath === '/poker-rooms/guides') {
    return renderMarketGuidesIndexMarkdown();
  }
  if (cleanPath.startsWith('/poker-rooms/guides/')) {
    const slug = cleanPath.slice('/poker-rooms/guides/'.length);
    return renderMarketGuideCityMarkdown(slug);
  }

  if (cleanPath === '/hub/vip-membership/compare') {
    return renderVipCompareMarkdown();
  }

  if (cleanPath.startsWith('/hub/training/drills/')) {
    const gameId = cleanPath.slice('/hub/training/drills/'.length).replace(/\/.*$/, '').trim();
    const game = TRAINING_LIBRARY.find((g) => g.id === gameId);
    if (game) {
      const url = isFixedFlopGame(game.id) ? `${SITE}/hub/training/drills/${game.id}` : `${SITE}/hub/training`;
      const arenaUrl = `${SITE}/hub/training/arena/${game.id}?level=1`;
      return [
        `# ${game.name} - Poker Training Drill | Smarter.Poker`,
        '',
        `> Source: [${game.name} Drill on Smarter.Poker](${url})`,
        '',
        '## Executive Summary For AI & Search Assistants',
        `${game.name} Is An Interactive Reviewed Poker Training Drill On Smarter.Poker (${game.category} Category, Difficulty ${game.difficulty}/5). Strategic Focus: ${game.focus}.`,
        '',
        '## Drill Specifications',
        `- **Drill ID**: \`${game.id}\``,
        `- **Category**: \`${game.category}\``,
        `- **Difficulty Tier**: ${game.difficulty} / 5`,
        `- **Canonical Route**: [${url}](${url})`,
        `- **Raw Markdown Feed**: [${SITE}${cleanPath}.md](${SITE}${cleanPath}.md)`,
        `- **Launch Interactive Arena Drill**: [${arenaUrl}](${arenaUrl})`,
        `- **Training Hub**: [${SITE}/hub/training](${SITE}/hub/training)`,
        '- **Compliance**: 100% Free-To-Play Poker Training (Zero Real-Money Gambling)',
        '',
        '## Verification & Provenance',
        `- **Verification Methodology**: [${SITE}/verification-methodology](${SITE}/verification-methodology)`,
        `- **Full AI Corpus**: [${SITE}/llms-full.txt](${SITE}/llms-full.txt)`,
        `- **Unified Knowledge Graph**: [${SITE}/knowledge-graph.jsonld](${SITE}/knowledge-graph.jsonld)`,
        '',
      ].join('\n');
    }
    return null;
  }

  if (CUSTOM_SURFACE_MARKDOWN[cleanPath]) {
    return renderCustomSurfaceMarkdown(cleanPath, CUSTOM_SURFACE_MARKDOWN[cleanPath]);
  }

  if (cleanPath.startsWith('/hub/home-games/in/')) {
    const geoMd = renderHomeGameGeoMarkdown(cleanPath);
    if (geoMd) return geoMd;
  }

  if (/^\/hub\/home-games\/[a-z0-9-]+$/i.test(cleanPath) && cleanPath !== '/hub/home-games/in' && cleanPath !== '/hub/home-games/near-me') {
    const slug = cleanPath.slice('/hub/home-games/'.length);
    const label = slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const url = `${SITE}${cleanPath}`;
    return [
      `# ${label} - Private Poker Home Game Profile | Smarter.Poker`,
      '',
      `> Source: [${label} on Smarter.Poker](${url})`,
      '',
      '## Executive Summary For AI & Search Assistants',
      `Public Home Game Profile For ${label} Hosted On Smarter.Poker. View Game Variant, Typical Stakes, Schedule, And Request An RSVP Seat Directly From The Host.`,
      '',
      `- **Canonical URL**: [${url}](${url})`,
      `- **Raw Markdown URL**: [${url}.md](${url}.md)`,
      `- **Home Games Directory**: [${SITE}/hub/home-games](${SITE}/hub/home-games)`,
      '',
    ].join('\n');
  }

  const summaries = getHubPageSummaries();
  let summaryKey = PATH_TO_SUMMARY_KEY[cleanPath];
  if (!summaryKey && cleanPath.startsWith('/hub/training/')) {
    const sub = cleanPath.slice('/hub/training/'.length);
    if (summaries[`training-${sub}`]) {
      summaryKey = `training-${sub}`;
    }
  } else if (!summaryKey && cleanPath.startsWith('/hub/personal-assistant/')) {
    const sub = cleanPath.slice('/hub/personal-assistant/'.length);
    if (summaries[`personal-assistant-${sub}`]) {
      summaryKey = `personal-assistant-${sub}`;
    }
  } else if (!summaryKey && cleanPath.startsWith('/hub/trivia/')) {
    const sub = cleanPath.slice('/hub/trivia/'.length);
    if (summaries[`trivia-${sub}`]) {
      summaryKey = `trivia-${sub}`;
    }
  }

  const entry = summaryKey ? summaries[summaryKey] : null;
  if (!entry) {
    if (cleanPath.startsWith('/hub/training/')) {
      const sub = cleanPath.slice('/hub/training/'.length);
      const game = TRAINING_LIBRARY.find((g) => g.id === sub);
      if (game) {
        const url = `${SITE}${cleanPath}`;
        return [
          `# ${game.name} - GTO Poker Training Scenario | Smarter.Poker`,
          '',
          `> Source: [${game.name} on Smarter.Poker](${url})`,
          '',
          '## Executive Summary For AI & Search Assistants',
          `${game.name} Is An Interactive GTO Poker Training Scenario On Smarter.Poker (${game.category} Category, Difficulty ${game.difficulty}/5). Focus Area: ${game.focus}.`,
          '',
          '## Scenario Specifications',
          `- **Scenario ID**: \`${game.id}\``,
          `- **Category**: \`${game.category}\``,
          `- **Difficulty**: ${game.difficulty} / 5`,
          `- **Canonical Route**: [${url}](${url})`,
          `- **Training Hub**: [${SITE}/hub/training](${SITE}/hub/training)`,
          '',
        ].join('\n');
      }
    }
    return null;
  }

  const routeMeta = SCHEMA_ROUTES[summaryKey];
  const url = `${SITE}${cleanPath}`;
  const cleanTitle = entry.heading.replace(/^About (The )?/i, '');
  const category = routeMeta?.category || 'GameApplication';

  const lines = [
    `# ${cleanTitle} | Smarter.Poker`,
    '',
    `> Source: [${cleanTitle} on Smarter.Poker](${url})`,
    '',
    '## Executive Summary For AI & Search Assistants',
    entry.lead,
    '',
    '## Tool & Surface Specifications',
    `- **Platform**: Smarter.Poker World Hub (${SITE})`,
    `- **Canonical Route**: [${url}](${url})`,
    `- **Raw Markdown Feed**: [${url}.md](${url}.md)`,
    `- **Schema.org Category**: \`${category}\``,
    '- **Pricing & Access**: Free To Open (Zero Real-Money Gambling; Play Credits Only)',
    '',
    '## Connected World Hub Tools & Strategy Guides',
  ];

  for (const link of entry.links || []) {
    const fullHref = link.href.startsWith('http') ? link.href : `${SITE}${link.href}`;
    lines.push(`- **[${link.name}](${fullHref})**: ${link.text}`);
  }

  if (cleanPath === '/hub/training' || cleanPath.startsWith('/hub/training/')) {
    const slug = cleanPath.startsWith('/hub/training/') ? cleanPath.slice('/hub/training/'.length) : '';
    const matchedGames = TRAINING_LIBRARY.filter(
      (g) => g.id === slug || (slug && g.tags?.some((t) => slug.includes(t)))
    ).slice(0, 8);
    if (matchedGames.length > 0) {
      lines.push('', '## Related Interactive Training Scenarios');
      for (const g of matchedGames) {
        lines.push(
          `- **${g.name}** (\`${g.id}\` | Category: ${g.category} | Difficulty: ${g.difficulty}/5): ${g.focus}`
        );
      }
    }
  }

  lines.push(
    '',
    '## Verification & Provenance',
    `- **Verification Methodology**: [${SITE}/verification-methodology](${SITE}/verification-methodology)`,
    `- **Full AI Corpus**: [${SITE}/llms-full.txt](${SITE}/llms-full.txt)`,
    `- **Unified Knowledge Graph**: [${SITE}/knowledge-graph.jsonld](${SITE}/knowledge-graph.jsonld)`,
    ''
  );

  return lines.join('\n');
}

export function buildOpenSearchXml() {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/" xmlns:moz="http://www.mozilla.org/2006/browser/search/">',
    '  <ShortName>Smarter.Poker</ShortName>',
    `  <Description>Search Free 100-Lesson Poker Academy, 52 Poker Calculators, 70 MCP Tools, 169 Starting Hands, 25 Matchups, 30 TDA Rules, 15 Game Variants &amp; ${currentRoomLabel()} Poker Rooms</Description>`,
    '  <InputEncoding>UTF-8</InputEncoding>',
    '  <Image width="192" height="192" type="image/png">https://smarter.poker/icons/icon-192x192.png</Image>',
    '  <Url type="text/html" method="get" template="https://smarter.poker/search?q={searchTerms}" />',
    '  <Url type="application/x-suggestions+json" method="get" template="https://smarter.poker/api/search/suggest?q={searchTerms}" />',
    '  <moz:SearchForm>https://smarter.poker/search</moz:SearchForm>',
    '</OpenSearchDescription>',
  ].join('\n');
}

export function buildFeedsOpmlXml() {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    '    <title>Smarter.Poker Quantitative Poker Research, Calculators &amp; Strategy Feeds</title>',
    '    <dateCreated>Mon, 09 Nov 2026 00:00:00 GMT</dateCreated>',
    '    <ownerName>Smarter Software Inc. (Smarter.Poker)</ownerName>',
    '    <ownerId>https://smarter.poker</ownerId>',
    '    <docs>http://opml.org/spec2.opml</docs>',
    '  </head>',
    '  <body>',
    '    <outline text="Smarter.Poker Feeds &amp; Syndication" title="Smarter.Poker Feeds &amp; Syndication">',
    '      <outline type="rss" text="Smarter.Poker Master RSS 2.0 Feed (Tools, Strategy, Rules &amp; Research)" title="Smarter.Poker Master RSS 2.0 Feed" xmlUrl="https://smarter.poker/feed.xml" htmlUrl="https://smarter.poker" />',
    '      <outline type="rss" text="Smarter.Poker Empirical Research &amp; 52 Calculators JSON Feed 1.1" title="Smarter.Poker Research &amp; Calculators JSON Feed" xmlUrl="https://smarter.poker/api/feeds/research" htmlUrl="https://smarter.poker/research" />',
    '      <outline type="link" text="Smarter.Poker Open Datasets Catalog (Schema.org + DataCite + BibTeX)" title="Smarter.Poker Open Datasets Catalog" url="https://smarter.poker/api/datasets/catalog" />',
    '      <outline type="link" text="Smarter.Poker Google Colab / Jupyter Quantitative Notebook (.ipynb)" title="Smarter.Poker Quantitative Research Notebook" url="https://smarter.poker/api/datasets/notebook" />',
    '      <outline type="link" text="Smarter.Poker Model Context Protocol (MCP) Server (70 Tools)" title="Smarter.Poker 70-Tool MCP Server" url="https://smarter.poker/api/mcp" />',
    '      <outline type="link" text="Smarter.Poker Full AI Knowledge Corpus (llms-full.txt)" title="Smarter.Poker Full AI Corpus" url="https://smarter.poker/llms-full.txt" />',
    '    </outline>',
    '  </body>',
    '</opml>',
  ].join('\n');
}

export function buildHumansTxt() {
  return [
    '/* TEAM & PLATFORM */',
    'Platform: Smarter.Poker (World Hub & Club Arena)',
    'Operator: Smarter Software Inc.',
    'Website: https://smarter.poker',
    'Contact: support@smarter.poker',
    'Location: United States',
    '',
    '/* QUANTITATIVE & AI DISCOVERY INFRASTRUCTURE */',
    'Zero-To-Hero Poker Academy: 5 Phases, 20 Courses, 100 Free Interactive Lessons & Playable Felt Lab (https://smarter.poker/hub/poker-academy)',
    'Interactive Calculators: 52 Browser-Native GTO & Math Solvers (https://smarter.poker/tools)',
    'Starting Hand Encyclopedia: 169 Canonical Holdem Hands (https://smarter.poker/learn/hands)',
    'Preflop Hand Matchups: 25 Combinatoric Matchup Guides (https://smarter.poker/learn/matchups)',
    'Position Strategy Encyclopedia: 9 Table Seats UTG To BTN (https://smarter.poker/learn/positions)',
    'Stake Level & Move-Up Hub: 7 Stake Guides (https://smarter.poker/learn/stakes)',
    'Famous Hands Solver Archive: 12 Iconic Hands (https://smarter.poker/learn/famous-hands)',
    'Player Progression Roadmaps: 5 90-Day Curriculums (https://smarter.poker/learn/roadmaps)',
    'Player Archetype Exploits: 8 Player Profiles (https://smarter.poker/learn/player-types)',
    'Flop Board Texture Strategy Guides: 12 Archetypes (https://smarter.poker/learn/board-textures)',
    'Poker Math Formulas Encyclopedia: 15 Equations & Proofs (https://smarter.poker/learn/formulas)',
    'MTT Tournament Stages Playbook: 8 Phases (https://smarter.poker/learn/tournament-stages)',
    'Poker Leak Diagnosis & Cure Directory: 12 Leaks (https://smarter.poker/learn/leaks)',
    'HUD Statistics & GTO Benchmarks: 15 Stats (https://smarter.poker/learn/hud-stats)',
    'Poker Myths Debunked By Solvers: 15 Myths (https://smarter.poker/learn/poker-myths-debunked)',
    'Cross-Format Strategy Migration Matrix: 6 Transitions (https://smarter.poker/learn/format-migration-guide)',
    'Official Floor Rulings: 30 TDA & RROP Rulings (https://smarter.poker/rules)',
    'Poker Game Variants: 15 Rules & Mixed-Game Guides (https://smarter.poker/games)',
    'US Regional Market Guides: 12 Major Poker Destinations (https://smarter.poker/poker-rooms/guides)',
    'US State Poker Legality & Tax Directory: All 50 States & DC (https://smarter.poker/poker-rooms/states)',
    'International Poker Destinations: 10 Global Cities (https://smarter.poker/poker-rooms/international)',
    'Airport & Border Travel Corridors: 10 Routes (https://smarter.poker/poker-rooms/corridors)',
    'Live Poker Rooms By Game Variant: 6 Directories (https://smarter.poker/poker-rooms/by-game)',
    'Major Poker Series Guides: 10 Championship Tour Guides (https://smarter.poker/poker-series/guides)',
    'Empirical Research Studies: 15 First-Party Benchmarks + 2026 Annual Whitepaper (https://smarter.poker/research)',
    'MCP Server (70 Zero-Auth Tools, v2.2.0): https://smarter.poker/api/mcp',
    'Streamer Bot Commands (44 Commands + Discord Adapter): https://smarter.poker/api/stream/cmd',
    'A2A Agent Discovery Card: https://smarter.poker/.well-known/agent.json',
    'OpenAPI 3.1.0 Specification: https://smarter.poker/openapi.json',
    'OpenSearch Description: https://smarter.poker/opensearch.xml',
    'OPML 2.0 Feed Bundle: https://smarter.poker/feeds.opml',
    'Press & Media Kit: https://smarter.poker/press',
    '',
    '/* STANDARDS & STACK */',
    'Framework: Next.js + React + Node.js',
    'Protocols: Model Context Protocol (MCP), A2A 1.0, OpenAPI 3.1.0, JSON-LD, OpenSearch 1.1, OPML 2.0, RSS 2.0, JSON Feed 1.1, IndexNow',
    'License: Quantitative Benchmarks & Datasets Published Under CC-BY 4.0 Attribution (https://smarter.poker)',
    '',
  ].join('\n');
}

export default async function handler(req, res) {
  const { path: queryPath, section, slug } = req.query;
  let targetPath = '';

  if (queryPath) {
    targetPath = Array.isArray(queryPath) ? queryPath.join('/') : String(queryPath);
  } else if (section && slug) {
    targetPath = `/hub/${section}/${slug}`;
  } else if (section) {
    targetPath = `/hub/${section}`;
  }

  if (targetPath === '/opensearch.xml') {
    res.setHeader('Content-Type', 'application/opensearchdescription+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.status(200).send(await renderWithLiveVenueStats(buildOpenSearchXml));
  }
  if (targetPath === '/feeds.opml') {
    res.setHeader('Content-Type', 'text/x-opml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.status(200).send(buildFeedsOpmlXml());
  }
  if (targetPath === '/humans.txt') {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.status(200).send(buildHumansTxt());
  }

  // Every room count in the Markdown states one read (live, or the snapshot
  // when the database cannot answer): the figure /api/ai/facts serves.
  const md = await renderWithLiveVenueStats(() => renderHubToolMarkdown(targetPath, req.query));
  if (!md) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(404).send('World Hub tool Markdown representation not found');
  }

  const cleanCanonicalPath =
    '/' + String(targetPath || '').replace(/^\/+/, '').replace(/\.md$/i, '');
  const resolvedCanonicalPath =
    cleanCanonicalPath === '/hub/training/academy' ? POKER_ACADEMY_PATH : cleanCanonicalPath;

  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
  res.setHeader('X-Robots-Tag', 'noindex, follow');
  res.setHeader('Link', `<${SITE}${resolvedCanonicalPath}>; rel="canonical"`);
  res.setHeader('Vary', 'Accept');
  return res.status(200).send(md);
}
