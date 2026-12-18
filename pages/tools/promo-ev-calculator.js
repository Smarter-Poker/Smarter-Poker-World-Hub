/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  BAD BEAT JACKPOT (BBJ) & HIGH-HAND PROMOTION EV CALCULATOR (/tools/promo-ev-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Qualifier Frequency (Enumerated Showdown Ceiling), Expected Value Per Hand
 * From BBJ + High-Hand Promo, Net Promo EV Per Hand & Per Hour After The
 * Promo Drop, and The Breakeven Jackpot Pool.
 *
 * Every number on this page comes from src/lib/poker/tools/promo-ev-calculator.mjs
 * (qualifier counts from the generated bbjQualifierOdds.data.mjs). Do not add
 * a formula or a typed-in odds figure here.
 *
 * House style: Title Case, zero em dashes, #SmarterCasinoRealism theme.
 */

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../src/components/seo/SEOHead';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterCalculatorSaveBar from '../../src/components/seo/SmarterCalculatorSaveBar';
import CalculatorShareAndPresets from '../../src/components/tools/CalculatorShareAndPresets';
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import ink from '../../src/components/tools/toolResultInk.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { renderPromoEvCalculatorMarkdown } from '../../src/lib/seo/markdownIngestion.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { useRoomLabel, withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import {
  BBJ_QUALIFIER_TIERS,
  PROMO_EV_DEFAULTS,
  PROMO_EV_MODEL_LINE,
  PROMO_EV_ODDS_LABEL,
  PROMO_EV_PAGE_TIER_IDS,
  describePromoEv,
  finiteOr,
  formatOneIn,
  formatPromoMoney,
  promoEvBenchmarkRows,
  resolveBbjTierId,
  solvePromoEv,
} from '../../src/lib/poker/tools/promo-ev-calculator.mjs';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

// The four tiers this page offers, read from the one shared qualifier table.
const QUALIFIER_TIERS = PROMO_EV_PAGE_TIER_IDS.map((id) => BBJ_QUALIFIER_TIERS.find((t) => t.id === id));

// Strategy wording only: no odds or dollar figures live here.
const TIER_STRATEGY_NOTES = {
  ACES_FULL_TENS: 'Pocket Pairs And Ace-High Broadway Hands Are The Hands That Can Qualify; Both Hole Cards Must Play',
  QUAD_2S: 'Only Pocket Pairs And Suited Straight-Flush Hands Can Qualify; Any Pocket Pair Counts',
  QUAD_8S: 'Only 88+ And Suited Straight-Flush Hands Can Lose The Jackpot Hand',
  QUAD_TENS: 'Only TT+ And Suited Straight-Flush Hands Can Lose The Jackpot Hand; The Rarest Tier',
};

// Generated: every odds and breakeven cell is solved by the shared module
// (9-handed, default payout shares, no high-hand prize).
const PROMO_BENCHMARK_TABLE = promoEvBenchmarkRows({ players: 9 }).map((row) => ({
  tierId: row.tierId,
  qualifier: row.label,
  hitOdds: `${formatOneIn(row.oneInHands)} Hands (About ${Math.round(row.tableHoursPerHit).toLocaleString('en-US')} Table Hrs)`,
  breakevenPool1Drop: `${formatPromoMoney(row.breakevenPool1Drop)} Pool`,
  breakevenPool2Drop: `${formatPromoMoney(row.breakevenPool2Drop)} Pool`,
  strategicNote: TIER_STRATEGY_NOTES[row.tierId],
}));
const benchmarkFor = (tierId) => PROMO_BENCHMARK_TABLE.find((r) => r.tierId === tierId);
const QUAD_8S_NINE_HANDED = solvePromoEv({ tier: 'QUAD_8S', players: 9 });
const DROP_COST_1 = solvePromoEv({ drop: 1, players: 9 });
const DROP_COST_2 = solvePromoEv({ drop: 2, players: 9 });

const PROMO_EV_FAQS = [
  {
    question: 'How Do You Calculate Expected Value ($EV) From A Casino Bad Beat Jackpot?',
    answer:
      `In A 9-Handed Game Where Your Table Triggers The Bad Beat Jackpot, You Have A 1/9 Chance Of Being The Qualifying Loser, A 1/9 Chance Of Being The Winner, And A 7/9 Chance Of Earning A Table Share. Multiply The Jackpot Pool By The Total Payout Shares, Divide By 9 Players, And Multiply By The Qualifier Frequency (At Most ${formatOneIn(QUAD_8S_NINE_HANDED.oneInHands)} Dealt Hands For Quad 8s Beaten 9-Handed, If Every Hand Reached Showdown). The Room Share Is Counted Because Other Tables Hit At The Same Rate.`,
  },
  {
    question: 'Does The $1 Or $2 Promotional Drop Apply To Every Hand You Sit At The Table?',
    answer:
      `No. You Only Pay The Promotional Drop When You Actually Win A Qualifying Pot. This Calculator Assumes ${PROMO_EV_DEFAULTS.dropFrequencyPct}% Of Dealt Hands Pay The Drop And That Each Of 9 Players Wins An Equal Share Of Them, So Your Personal Cost Is About $${DROP_COST_1.dropCostPerHand.toFixed(2)} To $${DROP_COST_2.dropCostPerHand.toFixed(2)} Per Dealt Hand ($${(DROP_COST_1.dropCostPerHand * PROMO_EV_DEFAULTS.handsPerHour).toFixed(2)} To $${(DROP_COST_2.dropCostPerHand * PROMO_EV_DEFAULTS.handsPerHour).toFixed(2)} Per Hour At ${PROMO_EV_DEFAULTS.handsPerHour} Hands Per Hour).`,
  },
  {
    question: 'What Are The Mandatory Rules To Qualify For A Casino Bad Beat Jackpot?',
    answer:
      'Rules Vary By Card Room. Most Require Both The Winning And Losing Hands To Use Both Hole Cards (Pocket Pair Required For Quads), A Minimum Pot Size, A Minimum Number Of Players Dealt In, And No Discussion Of The Jackpot During The Hand. Check The Posted Rules Of Your Room.',
  },
  {
    question: 'Where Do The Qualifier Odds On This Page Come From?',
    answer:
      'They Are Counted, Not Estimated: Every One Of The 2,598,960 Possible Boards Is Walked And Every Pair Of Hands That Forms A Qualifying Bad Beat With Both Hole Cards Playing Is Counted. The Result Assumes Every Dealt Hand Reaches Showdown, So It Is A Ceiling. Real Tables Hit Less Often Because Players Fold.',
  },
];

function PromoEvCalculatorPage({
  initialJackpotPool = 250000,
  initialQualifier = 'QUAD_8S',
  initialLoserPct = 45,
  initialWinnerPct = 25,
  initialTablePct = 15,
  initialRoomPct = 15,
  initialPlayersAtTable = 9,
  initialPromoDrop = 2,
  initialHighHandPrize = 500,
  initialActiveTables = 12,
}) {
  // This page's room-count read (its venueStats prop, venueStatsContext).
  const roomLabel = useRoomLabel();
  const router = useRouter();
  const [jackpotPool, setJackpotPool] = useState(initialJackpotPool);
  const [qualifier, setQualifier] = useState(initialQualifier);
  const [loserPct, setLoserPct] = useState(initialLoserPct);
  const [winnerPct, setWinnerPct] = useState(initialWinnerPct);
  const [tablePct, setTablePct] = useState(initialTablePct);
  const [roomPct, setRoomPct] = useState(initialRoomPct);
  const [playersAtTable, setPlayersAtTable] = useState(initialPlayersAtTable);
  const [promoDrop, setPromoDrop] = useState(initialPromoDrop);
  const [highHandPrize, setHighHandPrize] = useState(initialHighHandPrize);
  const [activeTables, setActiveTables] = useState(initialActiveTables);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        router.push('/search');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [router]);

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query;
    // Zero is a value: a $0 high hand or a 0% room share must survive a shared link.
    if (q.pool !== undefined) setJackpotPool(Math.max(0, finiteOr(q.pool, PROMO_EV_DEFAULTS.pool)));
    const tierFromUrl = resolveBbjTierId(q.tier ?? q.qual);
    if (tierFromUrl && PROMO_EV_PAGE_TIER_IDS.includes(tierFromUrl)) setQualifier(tierFromUrl);
    if (q.loser !== undefined) setLoserPct(Math.max(0, Math.min(100, finiteOr(q.loser, PROMO_EV_DEFAULTS.loserPct))));
    if (q.winner !== undefined) setWinnerPct(Math.max(0, Math.min(100, finiteOr(q.winner, PROMO_EV_DEFAULTS.winnerPct))));
    if (q.table !== undefined) setTablePct(Math.max(0, Math.min(100, finiteOr(q.table, PROMO_EV_DEFAULTS.tablePct))));
    if (q.room !== undefined) setRoomPct(Math.max(0, Math.min(100, finiteOr(q.room, PROMO_EV_DEFAULTS.roomPct))));
    if (q.players !== undefined) setPlayersAtTable(Number(q.players) === 8 ? 8 : 9);
    if (q.drop !== undefined) setPromoDrop(Math.max(0, finiteOr(q.drop, PROMO_EV_DEFAULTS.drop)));
    if (q.hh !== undefined) setHighHandPrize(Math.max(0, finiteOr(q.hh, PROMO_EV_DEFAULTS.highHand)));
    if (q.tables !== undefined) setActiveTables(Math.max(1, Math.min(500, finiteOr(q.tables, PROMO_EV_DEFAULTS.tables))));
  }, [router.isReady, router.query]);

  // Every input restored above is written back under the same key.
  useSolvedSpotUrlSync({
    pool: jackpotPool,
    tier: qualifier,
    loser: loserPct,
    winner: winnerPct,
    table: tablePct,
    room: roomPct,
    players: playersAtTable,
    drop: promoDrop,
    hh: highHandPrize,
    tables: activeTables,
  });

  const metrics = useMemo(() => {
    // An empty box is zero here, not the default scenario.
    const r = solvePromoEv({
      pool: finiteOr(jackpotPool, 0),
      tier: qualifier,
      loserPct: finiteOr(loserPct, 0),
      winnerPct: finiteOr(winnerPct, 0),
      tablePct: finiteOr(tablePct, 0),
      roomPct: finiteOr(roomPct, 0),
      players: playersAtTable,
      drop: finiteOr(promoDrop, 0),
      highHand: finiteOr(highHandPrize, 0),
      tables: finiteOr(activeTables, 1),
    });
    return {
      ...r,
      safePool: r.pool,
      tierObj: { id: r.tierId, label: r.tierLabel },
      safeLoser: +r.loserPct.toFixed(2),
      safeWinner: +r.winnerPct.toFixed(2),
      safeTable: +r.tablePct.toFixed(2),
      safeRoom: +r.roomPct.toFixed(2),
      safePlayers: r.players,
      safeDrop: r.drop,
      safeHh: r.highHand,
      safeTables: r.tables,
    };
  }, [jackpotPool, qualifier, loserPct, winnerPct, tablePct, roomPct, playersAtTable, promoDrop, highHandPrize, activeTables]);

  const promoSummaryText = describePromoEv(metrics);

  const handleCopyScenarioLink = () => {
    if (typeof window === 'undefined' || !navigator?.clipboard) return;
    const shareUrl = `${window.location.origin}/tools/promo-ev-calculator?pool=${metrics.safePool}&tier=${qualifier}&loser=${metrics.safeLoser}&winner=${metrics.safeWinner}&table=${metrics.safeTable}&room=${metrics.safeRoom}&players=${metrics.safePlayers}&drop=${metrics.safeDrop}&hh=${metrics.safeHh}&tables=${metrics.safeTables}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const canonicalPath = '/tools/promo-ev-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Bad Beat Jackpot (BBJ) & High-Hand Promotion EV Calculator';
  const pageDesc =
    'Calculate Enumerated Qualifier Hit Odds (Showdown Ceiling), Per-Hand And Hourly Expected Value ($EV) From Bad Beat Jackpots And High-Hand Promotions, And The Breakeven Jackpot Pool.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: pageTitle,
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Bad Beat Jackpot & High-Hand EV Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Bad Beat Jackpot & Promo EV Calculator', canonicalPath],
      ],
      faqs: PROMO_EV_FAQS,
      howTo: {
        name: 'How To Calculate Bad Beat Jackpot And High-Hand Promotion EV',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Current Bad Beat Jackpot Pool And Qualifier Tier',
            text: 'Input The Casino Current Bad Beat Jackpot Pool And Choose The Minimum Losing Hand Qualifier (Aces Full Of Tens Up To Quad Tens).',
          },
          {
            name: 'Configure Payout Shares, Promo Drop, And High-Hand Prize',
            text: 'Specify Loser, Winner, Table, And Room Payout Shares Along With The $1/$2 Promo Drop And Hourly High-Hand Bonus.',
          },
          {
            name: 'Compare Net Promo EV Per Hour Against Breakeven Pool Threshold',
            text: 'Review Whether The Current Jackpot Pool Exceeds The Breakeven Threshold Where Sitting At The Table Turns +EV.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const isEmbed = isEmbedQuery(router.query?.embed);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> Live Casino <strong>Bad Beat Jackpots</strong> And <strong>Hourly High-Hand Promotions</strong> Turn Mathematically Positive EV (+EV) Once The Progressive Pool Crosses The <strong>Breakeven Jackpot Threshold</strong> For Its Qualifier Tier. With A $1 Drop, 9 Players, No High Hand And Every Hand Reaching Showdown, That Is At Least <strong>{benchmarkFor('ACES_FULL_TENS').breakevenPool1Drop} For Aces Full Of Tens</strong>, <strong>{benchmarkFor('QUAD_2S').breakevenPool1Drop} For Quad 2s</strong>, And <strong>{benchmarkFor('QUAD_8S').breakevenPool1Drop} For Quad 8s</strong>. Real Rooms Need More, Because Hands Fold.
    </p>
  );

  return (
    <>
      <SEOHead
        title="Bad Beat Jackpot And High-Hand EV Calculator"
        description="Calculate Qualifier Hit Odds, Per-Hand And Hourly Expected Value ($EV) From Bad Beat Jackpots And High-Hand Promos, Plus Breakeven Pool Thresholds."
        canonical="/tools/promo-ev-calculator"
        jsonLd={schema}
      />

      <ToolPageShell
        slug="promo-ev-calculator"
        crumb="Bad Beat Jackpot & Promo EV Calculator"
        heading="Bad Beat Jackpot (BBJ) & High-Hand Promotion EV Calculator"
        helpAnswer={directAnswer}
        faqs={PROMO_EV_FAQS}
        intro={isEmbed ? null : (
          <>
            {directAnswer}
            <div className="sd-tool-actions">
              <Link href="/search" className="sd-button">
                Press Cmd+K To Search All 400+ Tools &amp; Guides
              </Link>
            </div>
          </>
        )}
        embed={isEmbed}
      >
        {!isEmbed && (
          <CalculatorShareAndPresets
            toolTitle="Bad Beat Jackpot And High-Hand EV Calculator"
            toolPath={canonicalPath}
            summaryText={promoSummaryText}
            presets={[
              { id: 'quad_2s_180k', label: '$180,000 BBJ (Quad 2s+ Beaten) + $500/Hr High Hand', pool: 180000, tier: 'QUAD_2S', hh: 500 },
              { id: 'aces_full_65k', label: '$65,000 BBJ (Aces Full Of Tens+) + $300/Hr High Hand', pool: 65000, tier: 'ACES_FULL_TENS', hh: 300 },
              { id: 'quad_8s_350k', label: '$350,000 Mega BBJ (Quad 8s+ Beaten)', pool: 350000, tier: 'QUAD_8S', hh: 400 },
            ]}
            onSelectPreset={(p) => {
              setJackpotPool(p.pool);
              setQualifier(p.tier);
              setHighHandPrize(p.hh);
            }}
          />
        )}

        <section
          aria-label="Interactive Bad Beat Jackpot And High-Hand EV Calculator"
          className="sd-panel sd-tool-panel"
        >
          <div className="sd-tool-panel-head">
            <h2 className="sd-section-title">
              Interactive Bad Beat Jackpot &amp; High-Hand EV Solver
            </h2>
            <button
              type="button"
              className="sd-button sd-primary"
              data-state={copiedLink ? 'done' : undefined}
              onClick={handleCopyScenarioLink}
            >
              {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
            </button>
          </div>

          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Bad Beat Jackpot Pool ($)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="10000"
                step="10000"
                value={jackpotPool}
                onChange={(e) => setJackpotPool(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Minimum Losing Qualifier Tier</span>
              <select
                className="sd-select"
                value={qualifier}
                onChange={(e) => setQualifier(e.target.value)}
              >
                {QUALIFIER_TIERS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>

            {[
              { label: 'Loser Share % (40%-50%)', val: loserPct, set: setLoserPct, step: 5 },
              { label: 'Winner Share % (20%-25%)', val: winnerPct, set: setWinnerPct, step: 5 },
              { label: 'Table Share % (15%-20%)', val: tablePct, set: setTablePct, step: 5 },
              { label: 'Room Share % (10%-20%)', val: roomPct, set: setRoomPct, step: 5 },
              { label: 'Promo Drop Per Pot ($1 Or $2)', val: promoDrop, set: setPromoDrop, step: 1 },
              { label: 'High-Hand Hourly Prize ($)', val: highHandPrize, set: setHighHandPrize, step: 100 },
              { label: 'Active Tables In Room', val: activeTables, set: setActiveTables, step: 1 },
            ].map((input) => (
              <label key={input.label} className="sd-field">
                <span className="sd-field-label">{input.label}</span>
                <input
                  className="sd-input"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step={input.step}
                  value={input.val}
                  onChange={(e) => input.set(e.target.value)}
                />
              </label>
            ))}

            <label className="sd-field">
              <span className="sd-field-label">Active Players At Table (8 Or 9)</span>
              <select
                className="sd-select"
                value={playersAtTable}
                onChange={(e) => setPlayersAtTable(Number(e.target.value))}
              >
                <option value={8}>8 Players At Table</option>
                <option value={9}>9 Players At Table</option>
              </select>
            </label>
          </div>

          {/* KPI Output Grid */}
          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Qualifier Hit Probability</span>
              <span className="sd-metric-value sd-emphasis sd-metric-status">
                {formatOneIn(metrics.oneInHands)}
              </span>
              <span className="sd-metric-note">
                Showdown Ceiling, {metrics.players}-Handed: Every Hand Sees The River, Both Hole Cards Play
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Gross Promo EV Per Hand</span>
              <span className="sd-metric-value">
                +${metrics.grossEvPerHand.toFixed(3)}<span className="sd-metric-unit">/ Hand</span>
              </span>
              <span className="sd-metric-note">
                BBJ +${metrics.bbjEvPerHand.toFixed(3)} | High-Hand +${metrics.highHandEvPerHand.toFixed(3)}
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Net Promo EV (After Drop)</span>
              <span className={'sd-metric-value ' + (metrics.netEvPerHour >= 0 ? ink.gain : ink.loss)}>
                {metrics.netEvPerHour >= 0 ? '+' : '-'}${Math.abs(metrics.netEvPerHour).toFixed(2)}<span className="sd-metric-unit">/ Hr</span>
              </span>
              <span className="sd-metric-note">
                {metrics.netEvPerHand >= 0 ? '+' : '-'}${Math.abs(metrics.netEvPerHand).toFixed(3)}/Hand (Drop Cost -${metrics.dropCostPerHand.toFixed(3)}, {metrics.handsPerHour} Hands/Hr)
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Breakeven Jackpot Pool Threshold</span>
              <span className="sd-metric-value">
                {metrics.breakevenPool === null ? 'None' : formatPromoMoney(metrics.breakevenPool)}
              </span>
              <span className="sd-metric-note">
                Loser: {formatPromoMoney(metrics.loserPayout)} | Table Seat: {formatPromoMoney(metrics.tableSeatPayout)}
              </span>
            </div>
          </div>

          {metrics.sharesScaled && (
            <p className={'sd-tool-note ' + ink.loss} role="alert">
              Payout Shares Totalled {metrics.enteredSharePct.toFixed(0)}%. A Jackpot Cannot Pay Out More Than 100% Of The Pool, So The Shares Were Scaled Down To 100%.
            </p>
          )}
          <p className="sd-tool-note">
            {PROMO_EV_MODEL_LINE} Qualifier Odds: {PROMO_EV_ODDS_LABEL}
          </p>
        </section>

        {!isEmbed && (
          <>
            <SmarterCalculatorSaveBar
              toolSlug="promo-ev-calculator"
              toolName="Bad Beat Jackpot & High-Hand Promo EV Calculator"
              eyebrow="Free Promo EV Cloud Sync"
              title="Save This Jackpot & High-Hand Promo EV Spot Free"
              description="Store Jackpot Drop Break-Even Thresholds & Hourly Promotional EV Estimates In Your Free Account."
              ctaLabel="Save Promo EV Free"
              summaryText={promoSummaryText}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-promo-ev-calculator"
              redirectPath={canonicalPath}
            />
          </>
        )}

        {/* Reference Matrix */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Bad Beat Jackpot Qualifier Odds &amp; Breakeven Pool Benchmark Matrix
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Enumerated Qualifier Frequencies And Breakeven Jackpot Pools (9 Players, Default Payout Shares, No High Hand). {PROMO_EV_ODDS_LABEL}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Qualifier Tier</th>
                  <th scope="col">9-Handed Hit Odds (Showdown Ceiling)</th>
                  <th scope="col">Breakeven ($1 Drop)</th>
                  <th scope="col">Breakeven ($2 Drop)</th>
                  <th scope="col">Which Hands Can Qualify</th>
                </tr>
              </thead>
              <tbody>
                {PROMO_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.qualifier}>
                    <td className="sd-cell-head" data-label="Qualifier Tier">{row.qualifier}</td>
                    <td className="sd-cell-value" data-label="9-Handed Hit Odds (Showdown Ceiling)">{row.hitOdds}</td>
                    <td className="sd-cell-emphasis" data-label="Breakeven ($1 Drop)">{row.breakevenPool1Drop}</td>
                    <td className="sd-cell-value" data-label="Breakeven ($2 Drop)">{row.breakevenPool2Drop}</td>
                    <td data-label="Which Hands Can Qualify">{row.strategicNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Live Cash Game &amp; Rake Calculators
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/rake-calculator" className="sd-button sd-primary">
              Live Cash Game Rake &amp; Drop Calculator
            </Link>
            <Link href="/tools/session-planner" className="sd-button">
              Live Cash Session &amp; Stop-Loss Planner
            </Link>
            <Link href="/tools/poker-tax-calculator" className="sd-button">
              US Poker Tax &amp; Form W-2G Calculator
            </Link>
            <Link href="/poker-rooms/guides" className="sd-button">
              12 Regional Live Poker Market Guides
            </Link>
            <Link href="/tools" className="sd-button">
              Explore All 52 Free Poker Calculators
            </Link>
          </div>
        </section>

        {!isEmbed && (
          <>
            <SmarterConversionCta
              compact
              eyebrow="Free Smarter.Poker Account"
              title="Save High-Hand & Jackpot EV Spots & Find Best Rooms Free"
              description={`Compare Bad Beat Jackpot And High-Hand Value Across ${roomLabel} Live Poker Rooms And Track Sessions Free.`}
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/promo-ev-calculator&src=promo-ev"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/promo-ev-calculator"
            />

            <FaqSection faqs={PROMO_EV_FAQS} />

            <CitationBacklinkBox
              title="Bad Beat Jackpot And High-Hand EV Calculator"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="BBJ & High-Hand EV Solver"
              badgeValue="Qualifier Odds & Breakeven Pool"
              summary="Interactive Bad Beat Jackpot And High-Hand Promotion EV Calculator Computing Qualifier Hit Odds, Net Hourly Promo EV, And Breakeven Pools."
              slug="promo-ev-calculator"
            />

            <AiPromptLauncher
              title="Bad Beat Jackpot And High-Hand EV Calculator"
              canonicalUrl={canonicalUrl}
              markdownUrl={`${canonicalUrl}.md`}
            />
          </>
        )}
      </ToolPageShell>
    </>
  );
}

export async function getServerSideProps({ req, res, query }) {
  const accept = String(req?.headers?.accept || '');
  if (
    query?.format === 'md' ||
    query?.format === 'markdown' ||
    accept.includes('text/markdown') ||
    req?.url?.includes('format=md')
  ) {
    // Map every URL key the page writes to the name the renderer destructures.
    const md = renderPromoEvCalculatorMarkdown({
      jackpotPool: query?.pool,
      qualifier: query?.tier ?? query?.qual,
      loserPct: query?.loser,
      winnerPct: query?.winner,
      tablePct: query?.table,
      roomPct: query?.room,
      playersAtTable: query?.players,
      promoDrop: query?.drop,
      highHandPrize: query?.hh,
      activeTables: query?.tables,
    });
    if (md) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      res.write(md);
      res.end();
      return { props: {} };
    }
  }
  setPublicSeoHtmlCache(res);
  return { props: { venueStats: await getVenueStatsProps() } };
}

// The venueStats prop is the room-count read every component on this page states.
export default withPageVenueStats(PromoEvCalculatorPage);
