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

  const isEmbed = router.query?.embed === 'true';

  return (
    <div style={{ minHeight: isEmbed ? 'auto' : '100vh', background: '#020608', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title="Bad Beat Jackpot And High-Hand EV Calculator"
        description="Calculate Qualifier Hit Odds, Per-Hand And Hourly Expected Value ($EV) From Bad Beat Jackpots And High-Hand Promos, Plus Breakeven Pool Thresholds."
        canonical="/tools/promo-ev-calculator"
        jsonLd={schema}
      />

      <main style={{ maxWidth: 1060, margin: '0 auto', padding: isEmbed ? '16px 14px 24px' : '40px 20px 80px' }}>
        {!isEmbed && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
            <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8' }}>
              <Link href="/" style={{ color: '#25c8ff', textDecoration: 'none' }}>Smarter.Poker</Link>
              {' / '}
              <Link href="/tools" style={{ color: '#25c8ff', textDecoration: 'none' }}>Poker Tools</Link>
              {' / '}
              <span>Bad Beat Jackpot &amp; Promo EV Calculator</span>
            </nav>
            <Link
              href="/search"
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: '#38bdf8',
                background: '#101a20',
                border: '1px solid #334155',
                borderRadius: '2px',
                padding: '5px 10px',
                textDecoration: 'none',
              }}
            >
              Press Cmd+K To Search All 400+ Tools &amp; Guides
            </Link>
          </div>
        )}

        <h1 style={{ fontSize: isEmbed ? 22 : 32, fontWeight: 800, color: '#f8fafc', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          Bad Beat Jackpot (BBJ) &amp; High-Hand Promotion EV Calculator
        </h1>

        {!isEmbed && (
          <>
            <p style={{ fontSize: 16, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 22px 0' }}>
              <strong>Direct Answer:</strong> Live Casino <strong>Bad Beat Jackpots</strong> And <strong>Hourly High-Hand Promotions</strong> Turn Mathematically Positive EV (+EV) Once The Progressive Pool Crosses The <strong>Breakeven Jackpot Threshold</strong> For Its Qualifier Tier. With A $1 Drop, 9 Players, No High Hand And Every Hand Reaching Showdown, That Is At Least <strong>{benchmarkFor('ACES_FULL_TENS').breakevenPool1Drop} For Aces Full Of Tens</strong>, <strong>{benchmarkFor('QUAD_2S').breakevenPool1Drop} For Quad 2s</strong>, And <strong>{benchmarkFor('QUAD_8S').breakevenPool1Drop} For Quad 8s</strong>. Real Rooms Need More, Because Hands Fold.
            </p>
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
          </>
        )}

        <section
          aria-label="Interactive Bad Beat Jackpot And High-Hand EV Calculator"
          style={{
            background: '#101a20',
            border: '1px solid #1e293b',
            borderRadius: '2px',
            padding: 24,
            marginBottom: 36,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: '#25c8ff', margin: 0 }}>
              Interactive Bad Beat Jackpot &amp; High-Hand EV Solver
            </h2>
            <button
              type="button"
              onClick={handleCopyScenarioLink}
              style={{
                padding: '8px 14px',
                background: copiedLink ? '#059669' : '#25c8ff',
                color: '#020608',
                border: 0,
                borderRadius: '2px',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 22 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Bad Beat Jackpot Pool ($)
                <input
                  type="number"
                  min="10000"
                  step="10000"
                  value={jackpotPool}
                  onChange={(e) => setJackpotPool(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#34d399',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Minimum Losing Qualifier Tier
                <select
                  value={qualifier}
                  onChange={(e) => setQualifier(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#25c8ff',
                    fontSize: 14,
                    fontWeight: 700,
                  }}
                >
                  {QUALIFIER_TIERS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {[
              { label: 'Loser Share % (40%-50%)', val: loserPct, set: setLoserPct, step: 5, color: '#f8fafc' },
              { label: 'Winner Share % (20%-25%)', val: winnerPct, set: setWinnerPct, step: 5, color: '#f8fafc' },
              { label: 'Table Share % (15%-20%)', val: tablePct, set: setTablePct, step: 5, color: '#f8fafc' },
              { label: 'Room Share % (10%-20%)', val: roomPct, set: setRoomPct, step: 5, color: '#f8fafc' },
              { label: 'Promo Drop Per Pot ($1 Or $2)', val: promoDrop, set: setPromoDrop, step: 1, color: '#f87171' },
              { label: 'High-Hand Hourly Prize ($)', val: highHandPrize, set: setHighHandPrize, step: 100, color: '#38bdf8' },
              { label: 'Active Tables In Room', val: activeTables, set: setActiveTables, step: 1, color: '#f8fafc' },
            ].map((input) => (
              <div key={input.label}>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                  {input.label}
                  <input
                    type="number"
                    min="0"
                    step={input.step}
                    value={input.val}
                    onChange={(e) => input.set(e.target.value)}
                    style={{
                      width: '100%',
                      marginTop: 6,
                      padding: '10px 12px',
                      borderRadius: '2px',
                      border: '1px solid #334155',
                      background: '#020608',
                      color: input.color,
                      fontSize: 15,
                      fontWeight: 700,
                    }}
                  />
                </label>
              </div>
            ))}

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Active Players At Table (8 Or 9)
                <select
                  value={playersAtTable}
                  onChange={(e) => setPlayersAtTable(Number(e.target.value))}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 14,
                    fontWeight: 700,
                  }}
                >
                  <option value={8}>8 Players At Table</option>
                  <option value={9}>9 Players At Table</option>
                </select>
              </label>
            </div>
          </div>

          {/* KPI Output Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 18 }}>
            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #25c8ff' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Qualifier Hit Probability
              </div>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#25c8ff', marginTop: 4 }}>
                {formatOneIn(metrics.oneInHands)}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Showdown Ceiling, {metrics.players}-Handed: Every Hand Sees The River, Both Hole Cards Play
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #38bdf8' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Gross Promo EV Per Hand
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#38bdf8', marginTop: 4 }}>
                +${metrics.grossEvPerHand.toFixed(3)} / Hand
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                BBJ +${metrics.bbjEvPerHand.toFixed(3)} | High-Hand +${metrics.highHandEvPerHand.toFixed(3)}
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: metrics.netEvPerHour >= 0 ? '1px solid #34d399' : '1px solid #f87171' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Net Promo EV (After Drop)
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: metrics.netEvPerHour >= 0 ? '#34d399' : '#f87171', marginTop: 4 }}>
                {metrics.netEvPerHour >= 0 ? '+' : '-'}${Math.abs(metrics.netEvPerHour).toFixed(2)} / Hr
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                {metrics.netEvPerHand >= 0 ? '+' : '-'}${Math.abs(metrics.netEvPerHand).toFixed(3)}/Hand (Drop Cost -${metrics.dropCostPerHand.toFixed(3)}, {metrics.handsPerHour} Hands/Hr)
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #1e293b' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Breakeven Jackpot Pool Threshold
              </div>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#f8fafc', marginTop: 4 }}>
                {metrics.breakevenPool === null ? 'None' : formatPromoMoney(metrics.breakevenPool)}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Loser: {formatPromoMoney(metrics.loserPayout)} | Table Seat: {formatPromoMoney(metrics.tableSeatPayout)}
              </div>
            </div>
          </div>

          {metrics.sharesScaled && (
            <p style={{ fontSize: 12, lineHeight: 1.6, color: '#f87171', margin: '14px 0 0 0' }}>
              Payout Shares Totalled {metrics.enteredSharePct.toFixed(0)}%. A Jackpot Cannot Pay Out More Than 100% Of The Pool, So The Shares Were Scaled Down To 100%.
            </p>
          )}
          <p style={{ fontSize: 12, lineHeight: 1.6, color: '#94a3b8', margin: '14px 0 0 0' }}>
            {PROMO_EV_MODEL_LINE} Qualifier Odds: {PROMO_EV_ODDS_LABEL}
          </p>
        </section>

        {!isEmbed && (
          <div style={{ marginBottom: 32 }}>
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
          </div>
        )}

        {/* Reference Matrix */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Bad Beat Jackpot Qualifier Odds &amp; Breakeven Pool Benchmark Matrix
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                Enumerated Qualifier Frequencies And Breakeven Jackpot Pools (9 Players, Default Payout Shares, No High Hand). {PROMO_EV_ODDS_LABEL}
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#25c8ff', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Qualifier Tier</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>9-Handed Hit Odds (Showdown Ceiling)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Breakeven ($1 Drop)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Breakeven ($2 Drop)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Which Hands Can Qualify</th>
                </tr>
              </thead>
              <tbody>
                {PROMO_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.qualifier} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{row.qualifier}</td>
                    <td style={{ padding: '10px 14px', color: '#25c8ff', fontWeight: 700 }}>{row.hitOdds}</td>
                    <td style={{ padding: '10px 14px', color: '#34d399', fontWeight: 700 }}>{row.breakevenPool1Drop}</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{row.breakevenPool2Drop}</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{row.strategicNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section style={{ marginBottom: 32, padding: 20, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Related Smarter.Poker Live Cash Game &amp; Rake Calculators
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/tools/rake-calculator" style={{ padding: '8px 14px', background: '#25c8ff', color: '#020608', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Live Cash Game Rake &amp; Drop Calculator
            </Link>
            <Link href="/tools/session-planner" style={{ padding: '8px 14px', background: '#020608', color: '#38bdf8', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Live Cash Session &amp; Stop-Loss Planner
            </Link>
            <Link href="/tools/poker-tax-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              US Poker Tax &amp; Form W-2G Calculator
            </Link>
            <Link href="/poker-rooms/guides" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              12 Regional Live Poker Market Guides
            </Link>
            <Link href="/tools" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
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
      </main>
    </div>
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
