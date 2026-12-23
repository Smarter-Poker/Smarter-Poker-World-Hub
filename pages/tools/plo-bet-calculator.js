/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  POT-LIMIT OMAHA (PLO) MAX BET & DOUBLE-BOARD BOMB POT CALCULATOR
 *  (/tools/plo-bet-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive Pot-Limit maximum bet/raise solver, preflop pot progression table,
 * and double-board bomb pot split equity & quartering risk calculator at
 * /tools/plo-bet-calculator.
 *
 * House style: Title Case, zero em dashes, #SmarterCasinoRealism theme.
 */

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterCalculatorSaveBar from '../../src/components/seo/SmarterCalculatorSaveBar';
import CalculatorShareAndPresets from '../../src/components/tools/CalculatorShareAndPresets';
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import r2 from '../../src/components/tools/ToolPagesR2.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  PLO_METHOD_LINE,
  PLO_PROGRESSION_NOTE,
  bombPotCall,
  parseAmount,
  parsePloQuery,
  ploPresets,
  ploProgressionRows,
  potLimitRaise,
} from '../../src/lib/poker/tools/plo-bet-calculator.mjs';

// Preset results and every progression row are computed by the shared module.
const PLO_PRESETS = ploPresets();

const PLO_PREFLOP_PROGRESSION_TABLE = ploProgressionRows();

const PLO_BET_CALCULATOR_FAQS = [
  {
    question: 'How Do You Quickly Calculate A Maximum Pot-Sized Raise In PLO?',
    answer:
      'Use The Casino Dealer 3x Shortcut Formula: Multiply The Last Bet Facing You By 3, Then Add All Trailing Calls In Between And The Previous Pot, Meaning Every Other Chip Already In The Middle (Max Total Bet = 3 * Last Bet + Trail Calls + Previous Pot). Preflop With Nobody In Yet, The Big Blind Is The Last Bet And The Small Blind Is The Previous Pot.',
  },
  {
    question: 'What Is A Pot-Sized Open Raise From UTG In Pot-Limit Omaha?',
    answer:
      'In A Standard 2-Blind PLO Game (0.5 BB Small Blind And 1.0 BB Big Blind), A Pot-Sized Open From Under The Gun Equals 3.5 Big Blinds (3 * 1.0 BB Big Blind + 0.5 BB Small Blind). Each Limper Adds Exactly 1.0 BB To The Maximum Pot Raise.',
  },
  {
    question: 'How Does Quartering Work In A Double-Board PLO Bomb Pot?',
    answer:
      'In A Double-Board Bomb Pot Where Half The Pot Is Awarded To Each Board, Holding The Nuts On Board 1 Only Guarantees 50% Equity Unless You Also Contest Board 2. If You Tie Board 1 And Lose Board 2, You Receive Only 25% Of The Pot (Quartered), Which Loses Money When Calling A Full-Pot River Bet.',
  },
];

export default function PloBetCalculatorPage({
  initialPreviousPot = 20,
  initialLastBet = 15,
  initialTrailCalls = 0,
  initialHeroAlreadyIn = 0,
  initialBombPotPool = 160,
  initialRiverBetToCall = 120,
  initialBoard1Equity = 100,
  initialBoard2Equity = 25,
}) {
  const [previousPot, setPreviousPot] = useState(initialPreviousPot);
  const [lastBet, setLastBet] = useState(initialLastBet);
  const [trailCalls, setTrailCalls] = useState(initialTrailCalls);
  const [heroAlreadyIn, setHeroAlreadyIn] = useState(initialHeroAlreadyIn);

  const [bombPotPool, setBombPotPool] = useState(initialBombPotPool);
  const [riverBetToCall, setRiverBetToCall] = useState(initialRiverBetToCall);
  const [board1Equity, setBoard1Equity] = useState(initialBoard1Equity);
  const [board2Equity, setBoard2Equity] = useState(initialBoard2Equity);
  const [activePresetId, setActivePresetId] = useState('postflop-raise');

  useSolvedSpotUrlSync(
    {
      pot: previousPot,
      bet: lastBet,
      calls: trailCalls,
      hero: heroAlreadyIn,
      bomb: bombPotPool,
      riverCall: riverBetToCall,
      b1: board1Equity,
      b2: board2Equity,
    },
    {
      pot: (v) => setPreviousPot(Math.max(0, parseAmount(v, 20))),
      bet: (v) => setLastBet(Math.max(0, parseAmount(v, 15))),
      calls: (v) => setTrailCalls(Math.max(0, parseAmount(v, 0))),
      hero: (v) => setHeroAlreadyIn(Math.max(0, parseAmount(v, 0))),
      bomb: (v) => setBombPotPool(Math.max(0, parseAmount(v, 160))),
      riverCall: (v) => setRiverBetToCall(Math.max(0, parseAmount(v, 120))),
      b1: (v) => setBoard1Equity(Math.max(0, Math.min(100, parseAmount(v, 100)))),
      b2: (v) => setBoard2Equity(Math.max(0, Math.min(100, parseAmount(v, 25)))),
    }
  );

  const applyPreset = (preset) => {
    setActivePresetId(preset.id);
    setPreviousPot(preset.previousPot);
    setLastBet(preset.lastBet);
    setTrailCalls(preset.trailCalls);
    setHeroAlreadyIn(preset.heroAlreadyIn);
  };

  const betMetrics = useMemo(() => {
    const r = potLimitRaise({ previousPot, lastBet, trailCalls, heroAlreadyIn });
    return {
      safePrevPot: r.previousPot.toFixed(1),
      safeLastBet: r.lastBet.toFixed(1),
      safeTrail: r.trailCalls.toFixed(1),
      safeHeroIn: r.heroAlreadyIn.toFixed(1),
      callAmountNeeded: r.callAmount.toFixed(1),
      currentTablePot: r.potBeforeCall.toFixed(1),
      potAfterHeroCall: r.potAfterCall.toFixed(1),
      maxRaiseOnTop: r.maxRaiseOnTop.toFixed(1),
      maxTotalBetToLine: r.maxRaiseTo.toFixed(1),
      additionalChipsRequired: r.additionalChips.toFixed(1),
      resultingPotIfVillainCalls: r.potIfLastBettorCalls.toFixed(1),
      halfPotTotalBet: r.halfPotRaiseTo.toFixed(1),
      twoThirdsPotTotalBet: r.twoThirdsPotRaiseTo.toFixed(1),
    };
  }, [previousPot, lastBet, trailCalls, heroAlreadyIn]);

  const bombMetrics = useMemo(() => {
    const b = bombPotCall({
      pool: parseAmount(bombPotPool, 0),
      bet: parseAmount(riverBetToCall, 0),
      board1EquityPct: parseAmount(board1Equity, 0),
      board2EquityPct: parseAmount(board2Equity, 0),
    });
    return {
      safePool: b.pool.toFixed(0),
      safeBet: b.bet.toFixed(0),
      combinedEquityPct: b.combinedEquityPct.toFixed(1),
      requiredEquityPct: b.requiredEquityPct.toFixed(1),
      finalPotAfterCall: b.finalPot.toFixed(0),
      expectedReturn: b.expectedReturn.toFixed(1),
      netCallEv: b.callEv.toFixed(1),
      isProfitableCall: b.callEv >= 0,
      quarterLossIfChoppedOneBoard: b.quarteredResult.toFixed(1),
    };
  }, [bombPotPool, riverBetToCall, board1Equity, board2Equity]);

  const canonicalPath = '/tools/plo-bet-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Pot-Limit Omaha (PLO) Max Bet & Bomb Pot Calculator';
  const pageDesc =
    'Calculate Exact Pot-Limit Omaha (PLO) Maximum Bet And Raise Sizes Using The 3x Plus Trail Dealer Shortcut, Pre-Flop Pot Progressions, And Double-Board Bomb Pot Split Equity.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker Pot-Limit Omaha (PLO) Max Bet & Bomb Pot Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Pot-Limit Omaha Bet Sizing & Bomb Pot Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['PLO Max Bet & Bomb Pot Calculator', canonicalPath],
      ],
      faqs: PLO_BET_CALCULATOR_FAQS,
      howTo: {
        name: 'How To Calculate Maximum Pot-Limit Bets And Double-Board Bomb Pot EV',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Previous Pot, Last Bet, And Trailing Calls',
            text: 'Input The Pot At The Start Of The Street, The Bet Facing You, And Any Callers In Between.',
          },
          {
            name: 'Read The Exact 3x Shortcut Total Bet And Raise On Top',
            text: 'Inspect The Total Bet To The Betting Line And The Additional Chips Required From Your Stack.',
          },
          {
            name: 'Evaluate Double-Board Bomb Pot Split Equity And Quartering Risk',
            text: 'Enter Your Equity On Board 1 And Board 2 To Compute Net Call EV Against A Pot-Sized Bet.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const directAnswer = (
    <p className={'sd-tool-lead ' + r2.lead}>
      <strong>Direct Answer:</strong> In Pot-Limit Omaha, The Maximum Legal Raise Equals The <strong>Full Size Of The Pot After You First Call The Bet Facing You</strong>. Professional Dealers Compute The Total Bet In One Step Using The <strong>3x Plus Trail Formula</strong>: <code>Max Bet = (3 * Last Bet) + Trailing Calls + Previous Pot</code>.
    </p>
  );
  const ploSummaryText = `PLO Pot-Limit Raise: Previous Pot ${betMetrics.safePrevPot} BB + Last Bet ${betMetrics.safeLastBet} BB + Trail ${betMetrics.safeTrail} BB -> Max Total Bet = ${betMetrics.maxTotalBetToLine} BB (Raise On Top: +${betMetrics.maxRaiseOnTop} BB)`;

  return (
    <>
      <SEOHead
        title={pageTitle}
        description={pageDesc}
        canonical={canonicalUrl}
        jsonLd={schema}
      />

      <ToolPageShell
        slug="plo-bet-calculator"
        crumb="PLO Max Bet & Bomb Pot Calculator"
        heading="Pot-Limit Omaha (PLO) Max Bet & Double-Board Bomb Pot Calculator"
        helpAnswer={directAnswer}
        faqs={PLO_BET_CALCULATOR_FAQS}
        intro={directAnswer}
      >
        <CalculatorShareAndPresets
          toolTitle="PLO Max Bet & Bomb Pot Calculator"
          toolPath={canonicalPath}
          summaryText={ploSummaryText}
          presets={PLO_PRESETS}
          onSelectPreset={applyPreset}
          activePresetId={activePresetId}
        />

        {/* Interactive Pot-Limit Bet Solver */}
        <section
          aria-label="Interactive Pot-Limit Bet Calculator"
          className="sd-panel sd-tool-panel"
        >
          <h2 className="sd-section-title">
            1. Interactive Pot-Limit Maximum Raise Solver (3x Dealer Formula)
          </h2>
          <p className={r2.formula}>
            Formula: 3 * Last Bet + Trail + Previous Pot
          </p>

          {/* Preset Scenario Buttons */}
          <div className="sd-calc-presets">
            {PLO_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="sd-button"
                aria-pressed={activePresetId === preset.id}
                onClick={() => applyPreset(preset)}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Previous Pot (Before Current Street Bets)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.5"
                value={previousPot}
                onChange={(e) => setPreviousPot(e.target.value)}
              />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Last Bet / Raise Facing Hero</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.5"
                value={lastBet}
                onChange={(e) => setLastBet(e.target.value)}
              />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Trailing Calls In Between</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.5"
                value={trailCalls}
                onChange={(e) => setTrailCalls(e.target.value)}
              />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Hero Chips Already Posted This Street</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.5"
                value={heroAlreadyIn}
                onChange={(e) => setHeroAlreadyIn(e.target.value)}
              />
            </label>
          </div>

          {/* KPI Output Cards */}
          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">
                Maximum Pot-Sized Total Bet
              </span>
              <span className="sd-metric-value sd-emphasis">
                {betMetrics.maxTotalBetToLine}
              </span>
              <span className="sd-metric-note">
                3 * {betMetrics.safeLastBet} + {betMetrics.safeTrail} + {betMetrics.safePrevPot}
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">
                Pot After Hero Calls ({betMetrics.callAmountNeeded})
              </span>
              <span className="sd-metric-value">
                {betMetrics.potAfterHeroCall}
              </span>
              <span className="sd-metric-note">
                Exact Raise Amount Added On Top Of Call
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">
                New Pot If Villain Calls
              </span>
              <span className="sd-metric-value">
                {betMetrics.resultingPotIfVillainCalls}
              </span>
              <span className="sd-metric-note">
                50% Pot Total: {betMetrics.halfPotTotalBet} · 67% Pot: {betMetrics.twoThirdsPotTotalBet}
              </span>
            </div>
          </div>
          <p className="sd-tool-note">
            {PLO_METHOD_LINE} Previous Pot Means Every Chip In The Middle Other Than The Bet You Face, The Calls Of That Bet And Your Own Chips This Street. New Pot If Villain Calls Assumes Only The Last Bettor Calls.
          </p>
        </section>

        {/* Double-Board Bomb Pot Split Equity & Quartering Calculator */}
        <section
          aria-label="Double-Board Bomb Pot Split Equity Calculator"
          className="sd-panel sd-tool-panel"
        >
          <h2 className="sd-section-title">
            2. Double-Board PLO Bomb Pot Split Equity &amp; Quartering Risk Solver
          </h2>
          <p className="sd-tool-readout">
            In Double-Board PLO Bomb Pots, Half Of The Pot Is Awarded To Board 1 And Half To Board 2. Getting <strong>Freerolled Or Quartered</strong> On One Board While Blanked On The Other Is The Single Largest EV Leak In Modern Live Cash Games.
          </p>

          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Current Bomb Pot Size ($)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="10"
                step="10"
                value={bombPotPool}
                onChange={(e) => setBombPotPool(e.target.value)}
              />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Villain Bet Facing Hero ($)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="10"
                value={riverBetToCall}
                onChange={(e) => setRiverBetToCall(e.target.value)}
              />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Hero Board 1 Equity (%)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="0"
                max="100"
                step="5"
                value={board1Equity}
                onChange={(e) => setBoard1Equity(e.target.value)}
              />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Hero Board 2 Equity (%)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="0"
                max="100"
                step="5"
                value={board2Equity}
                onChange={(e) => setBoard2Equity(e.target.value)}
              />
            </label>
          </div>

          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">
                Combined Two-Board Equity
              </span>
              <span className="sd-metric-value sd-emphasis">
                {bombMetrics.combinedEquityPct}<span className="sd-metric-unit">%</span>
              </span>
              <span className="sd-metric-note">
                Required Break-Even Equity: {bombMetrics.requiredEquityPct}%
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">
                Expected Net Call EV ($)
              </span>
              <span className={'sd-metric-value ' + (bombMetrics.isProfitableCall ? r2.gain : r2.loss)}>
                ${bombMetrics.netCallEv}
              </span>
              <span className="sd-metric-note">
                Final Pot After Call: ${bombMetrics.finalPotAfterCall}
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">
                Quartered Outcome (25% Share)
              </span>
              <span className="sd-metric-value">
                ${bombMetrics.quarterLossIfChoppedOneBoard}
              </span>
              <span className="sd-metric-note">
                Net Result If Tied On 1 Board &amp; Scooped On 2nd
              </span>
            </div>
          </div>
        </section>

        <SmarterCalculatorSaveBar
          toolSlug="plo-bet-calculator"
          toolName="PLO Max Bet & Pot-Limit Raise Calculator"
          eyebrow="Free PLO Math Cloud Sync"
          title="Save This PLO Pot-Limit Bet Sizing Spot Free"
          description="Sync Exact 3x-Plus-Trail Pot-Limit Raises, Bomb Pot Pools & PLO Sizing Rules Across Devices."
          ctaLabel="Save PLO Bet Spot Free"
          summaryText={ploSummaryText}
          redirectPath={canonicalPath}
        />
        <SmarterAccountUnlockGate
          variant="calculator-pro"
          context="tools-plo-bet-calculator"
          redirectPath={canonicalPath}
        />

        {/* Reference Table: Preflop Pot-Limit Progression */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Standard PLO Pre-Flop Pot-Sized Raise Progression Chart (100 BB)
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Pre-Flop Open, Isolation, 3-Bet, Squeeze, And 4-Bet Pot-Limit Sizes Computed By This Calculator. {PLO_PROGRESSION_NOTE}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Pre-Flop Action Step</th>
                  <th scope="col">Pot Before Action</th>
                  <th scope="col">Bet Facing</th>
                  <th scope="col">Max Pot Bet</th>
                  <th scope="col">Pot If Called</th>
                  <th scope="col">Dealer 3x Shortcut Math</th>
                </tr>
              </thead>
              <tbody>
                {PLO_PREFLOP_PROGRESSION_TABLE.map((row) => (
                  <tr key={row.actionStep}>
                    <td className="sd-cell-head" data-label="Pre-Flop Action Step">{row.actionStep}</td>
                    <td data-label="Pot Before Action">{row.potBefore}</td>
                    <td data-label="Bet Facing">{row.lastBetToCall}</td>
                    <td className="sd-cell-emphasis" data-label="Max Pot Bet">{row.maxPotBet}</td>
                    <td className="sd-cell-value" data-label="Pot If Called">{row.resultingPotIfCalled}</td>
                    <td data-label="Dealer 3x Shortcut Math">{row.shortcutMath}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker PLO &amp; Postflop Math Tools
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools" className="sd-button sd-primary">
              All Poker Calculators
            </Link>
            <Link href="/tools/poker-odds-calculator" className="sd-button">
              PLO4 / PLO5 / PLO6 Equity Calculator
            </Link>
            <Link href="/tools/plo-outs-calculator" className="sd-button">
              PLO Wrap &amp; Nut-Out Calculator
            </Link>
            <Link href="/research/plo5-plo6-starting-hand-equity" className="sd-button">
              PLO5 And PLO6 Starting Hand Equity Tables
            </Link>
            <Link href="/research/pot-limit-omaha-plo4-plo5-plo6-equity-and-variance-study" className="sd-button">
              Study: PLO4 Vs PLO5 Vs PLO6 Equity &amp; Variance
            </Link>
            <Link href="/games/pot-limit-omaha-plo4" className="sd-button">
              Pot-Limit Omaha Rules &amp; Strategy Guide
            </Link>
            <Link href="/tools/spr-calculator" className="sd-button">
              SPR &amp; Geometric Bet Calculator
            </Link>
            <Link href="/tools/pot-odds-calculator" className="sd-button">
              Pot Odds &amp; MDF Calculator
            </Link>
            <Link href="/tools/rake-calculator" className="sd-button">
              Live Cash Rake &amp; Time Calculator
            </Link>
          </div>
        </section>

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Save PLO Pot-Limit Sizing Spots & Master Omaha Free"
          description="Bookmark PLO & Double-Board Bomb Pot Math, Track Live Omaha Sessions, And Unlock 107 Free GTO Games."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/plo-bet-calculator&src=plo-bet"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/plo-bet-calculator"
        />

        <FaqSection faqs={PLO_BET_CALCULATOR_FAQS} />

        <CitationBacklinkBox
          title="Pot-Limit Omaha (PLO) Max Bet & Double-Board Bomb Pot Calculator"
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel="Pot-Limit Math Solver"
          badgeValue="PLO Max Bet & Bomb Pot EV"
          summary="Interactive Pot-Limit Omaha (PLO) Maximum Bet Calculator Using The 3x Plus Trail Dealer Shortcut And Double-Board Bomb Pot Split Equity Solver."
          slug="plo-bet-calculator"
        />

        <AiPromptLauncher
          title="Pot-Limit Omaha (PLO) Max Bet & Double-Board Bomb Pot Calculator"
          canonicalUrl={canonicalUrl}
          markdownUrl={`${canonicalUrl}.md`}
        />
      </ToolPageShell>
    </>
  );
}

export async function getServerSideProps({ req, res, query }) {
  const accept = req?.headers?.accept || '';
  const isMarkdownRequested =
    accept.includes('text/markdown') ||
    query?.format === 'md' ||
    query?.format === 'markdown' ||
    req?.url?.includes('format=md');

  if (isMarkdownRequested) {
    const { renderPloBetCalculatorMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const mdContent = renderPloBetCalculatorMarkdown(parsePloQuery(query || {}));
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  setPublicSeoHtmlCache(res);
  return {
    props: {
      ...(() => {
        const spot = parsePloQuery(query || {});
        return {
          initialPreviousPot: spot.previousPot,
          initialLastBet: spot.lastBet,
          initialTrailCalls: spot.trailCalls,
          initialHeroAlreadyIn: spot.heroAlreadyIn,
        };
      })(),
      initialBombPotPool: Math.max(0, parseAmount(query?.bomb ?? query?.bombPotPool, 160)),
      initialRiverBetToCall: Math.max(0, parseAmount(query?.riverCall ?? query?.riverBetToCall, 120)),
      initialBoard1Equity: Math.max(0, Math.min(100, parseAmount(query?.b1 ?? query?.board1Equity, 100))),
      initialBoard2Equity: Math.max(0, Math.min(100, parseAmount(query?.b2 ?? query?.board2Equity, 25))),
    },
  };
}
