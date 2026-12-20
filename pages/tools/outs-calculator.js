/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  POKER OUTS & DRAW PROBABILITY CALCULATOR (/tools/outs-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive postflop poker outs calculator computing exact hypergeometric
 * turn, river, and combined flop-to-river draw equity, Rule of 4 and 2 error,
 * required break-even pot odds, and minimum implied odds.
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
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import SmarterScheduleEmbedBox from '../../src/components/seo/SmarterScheduleEmbedBox';
import SmarterCalculatorSaveBar from '../../src/components/seo/SmarterCalculatorSaveBar';
import CalculatorShareAndPresets from '../../src/components/tools/CalculatorShareAndPresets';
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import r2 from '../../src/components/tools/ToolPagesR2.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { renderOutsCalculatorMarkdown } from '../../src/lib/seo/markdownIngestion.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  solveOutsSpot,
  outsReferenceRows,
  clampOuts,
  normalizeStreet,
  numberOr,
  hitProbability,
  OUTS_METHOD_LINE,
} from '../../src/lib/poker/tools/outs-calculator.mjs';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

const DRAW_PRESETS = [
  { id: 'gutshot', label: 'Gutshot (4 Outs)', outs: 4 },
  { id: 'overcards', label: 'Two Overcards (6 Outs)', outs: 6 },
  { id: 'set-boat', label: 'Set To Full House (7 Outs)', outs: 7 },
  { id: 'oesd', label: 'Open-Ended Straight Draw (8 Outs)', outs: 8 },
  { id: 'flush', label: 'Flush Draw (9 Outs)', outs: 9 },
  { id: 'pair-flush', label: 'Pair + Flush Draw (14 Outs)', outs: 14 },
  { id: 'combo-draw', label: 'Combo Flush + OESD (15 Outs)', outs: 15 },
];

// Generated from the shared module for the draws listed there; nothing typed in.
const OUTS_REFERENCE_TABLE = outsReferenceRows().map((row) => ({
  drawType: `${row.drawType} (${row.outs} Outs)`,
  outs: row.outs,
  turnHitPct: `${row.turnPct}% (${row.turnOdds})`,
  riverHitPct: `${row.riverPct}% (${row.riverOdds})`,
  flopToRiverPct: `${row.flopToRiverPct}% (${row.flopToRiverOdds})`,
  ruleOf4Error: `${row.ruleOf4Error}% (Rule Gives ${row.ruleOf4Pct}%)`,
}));

const RULE_OF_4_ERROR_AT = (o) => (o * 4 - hitProbability(o, 47, 2) * 100).toFixed(1);

const OUTS_CALCULATOR_FAQS = [
  {
    question: 'How Do You Calculate Exact Flop-To-River Draw Probability?',
    answer:
      'On The Flop, 5 Cards Are Known (2 Hole Cards + 3 Flop Cards), Leaving 47 Unseen Cards. The Exact Probability Of Hitting At Least One Out Across Both The Turn And River Is 1 - ((47 - Outs) / 47) * ((46 - Outs) / 46). For A 9-Out Flush Draw, That Equals 1 - (38/47)*(37/46) = 34.97%.',
  },
  {
    question: 'When Does The Rule Of 4 And 2 Break Down In Poker?',
    answer:
      `Multiplying Outs By 4 On The Flop Works Accurately Between 1 And 8 Outs, Where The Approximation Error Stays Below 0.6%. However, For Big Combo Draws With 12 To 17 Outs, The Rule Of 4 Overestimates The Exact Figure By ${RULE_OF_4_ERROR_AT(12)} To ${RULE_OF_4_ERROR_AT(17)} Points Because It Double-Counts Runouts Where Both The Turn And River Hit.`,
  },
  {
    question: 'How Do You Calculate Minimum Implied Odds Needed When Pot Odds Are Too Small?',
    answer:
      'Divide Your Call Amount By Your Exact Hit Probability (In Decimal Form) To Find The Total Final Pot Required To Break Even, Then Subtract The Current Pot Plus Your Call. The Remainder Is The Exact Minimum Extra Dollars You Must Win On Future Streets When You Hit.',
  },
];

export default function OutsCalculatorPage({
  initialOuts = 9,
  initialStreet = 'flop',
  initialPotSize = 100,
  initialCallSize = 50,
}) {
  const router = useRouter();
  const [outs, setOuts] = useState(initialOuts);
  const [street, setStreet] = useState(initialStreet);
  const [potSize, setPotSize] = useState(initialPotSize);
  const [callSize, setCallSize] = useState(initialCallSize);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query;
    if (q.outs !== undefined) setOuts(clampOuts(q.outs));
    if (q.street !== undefined) setStreet(normalizeStreet(q.street));
    if (q.pot !== undefined) setPotSize(Math.max(1, numberOr(q.pot, 100)));
    if (q.call !== undefined) setCallSize(Math.max(0, numberOr(q.call, 50)));
  }, [router.isReady, router.query]);

  useSolvedSpotUrlSync(
    { outs, street, pot: potSize, call: callSize },
    {
      outs: (v) => setOuts(clampOuts(v)),
      street: (v) => setStreet(normalizeStreet(v)),
      pot: (v) => setPotSize(Math.max(1, numberOr(v, 100))),
      call: (v) => setCallSize(Math.max(0, numberOr(v, 50))),
    }
  );

  const metrics = useMemo(() => {
    const r = solveOutsSpot({ outs, street, pot: potSize, call: callSize });
    const pct = (p) => (p * 100).toFixed(2);
    return {
      safeOuts: r.outs,
      isTurn: r.isTurn,
      safePot: r.pot,
      safeCall: r.call,
      turnHitPct: pct(r.turnHit),
      riverHitPct: pct(r.riverHit),
      flopToRiverPct: pct(r.flopToRiver),
      activeExactPct: pct(r.active),
      nextCardPct: pct(r.nextCard),
      ruleApproxPct: r.rulePct.toFixed(1),
      approxErrorPct: r.ruleErrorPct >= 0 ? `+${r.ruleErrorPct.toFixed(2)}` : r.ruleErrorPct.toFixed(2),
      oddsAgainstRatio: r.oddsAgainst.toFixed(2),
      requiredBreakEvenPct: pct(r.required),
      isDirectCallProfitable: r.isDirectCallProfitable,
      isAllInCallProfitable: r.isAllInCallProfitable,
      minImpliedOddsDollars: Math.round(r.minImpliedOdds),
    };
  }, [outs, street, potSize, callSize]);

  const handleCopyScenarioLink = () => {
    if (typeof window === 'undefined' || !navigator?.clipboard) return;
    const shareUrl = `${window.location.origin}/tools/outs-calculator?outs=${metrics.safeOuts}&street=${metrics.isTurn ? 'turn' : 'flop'}&pot=${metrics.safePot}&call=${metrics.safeCall}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const canonicalPath = '/tools/outs-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageDesc =
    'Interactive Postflop Poker Outs Calculator With Exact Turn, River, And Flop-To-River Draw Equity, Rule Of 4 And 2 Comparison, And Pot Odds.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker Outs & Draw Probability Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Postflop Outs & Draw Probability Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Poker Outs Calculator', canonicalPath],
      ],
      faqs: OUTS_CALCULATOR_FAQS,
      howTo: {
        name: 'How To Calculate Exact Poker Outs And Draw Equity',
        description: pageDesc,
        steps: [
          {
            name: 'Select A Draw Preset Or Drag The Outs Slider (1 To 21 Outs)',
            text: 'Choose Flush Draw (9 Outs), Open-Ended Straight Draw (8 Outs), Gutshot (4 Outs), Or Any Combo Draw.',
          },
          {
            name: 'Toggle Flop (47 Unseen Cards) Or Turn (46 Unseen Cards)',
            text: 'Specify Whether You Have Two Cards To Come (Flop-To-River) Or One Card To Come (Turn-To-River).',
          },
          {
            name: 'Compare Exact Hit Probability Against Pot Odds And Implied Odds',
            text: 'Enter Current Pot Size And Call Amount To See Whether A Direct Call Is Profitable Or How Much Implied Value You Need.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const isEmbed = isEmbedQuery(router.query?.embed);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> With <strong>47 Unseen Cards On The Flop</strong> And <strong>46 On The Turn</strong>, A 9-Out Flush Draw Hits On The Turn <strong>19.15% Of The Time</strong>, On The River <strong>19.57% Of The Time</strong>, And Across Both Streets Combined <strong>34.97% Of The Time</strong> (Versus 36.0% Using The Rule Of 4).
    </p>
  );

  return (
    <>
      <SEOHead
        title="Poker Outs & Draw Probability Calculator"
        description="Interactive Postflop Poker Outs Calculator With Exact Turn, River, And Flop-To-River Draw Equity, Rule Of 4 And 2 Comparison, And Pot Odds."
        canonical="/tools/outs-calculator"
        jsonLd={schema}
      />

      <ToolPageShell
        slug="outs-calculator"
        crumb="Poker Outs & Draw Probability Calculator"
        heading="Poker Outs & Draw Probability Calculator"
        helpAnswer={directAnswer}
        faqs={OUTS_CALCULATOR_FAQS}
        intro={isEmbed ? null : directAnswer}
        embed={isEmbed}
      >
        {!isEmbed && (
          <>
            <SmarterScheduleAlertBar
              variant="tool"
              label="Poker Outs Calculator"
              redirectPath="/tools/outs-calculator"
            />
            <CalculatorShareAndPresets
              toolTitle="Poker Outs And Draw Probability Calculator"
              toolPath={canonicalPath}
              summaryText={`${metrics.safeOuts} Clean Outs On ${metrics.isTurn ? 'Turn' : 'Flop'}: Next Card Hits ${metrics.nextCardPct}% Vs Required Pot Odds = ${metrics.requiredBreakEvenPct}%${metrics.isTurn ? '' : ` (${metrics.flopToRiverPct}% By The River If All-In)`}`}
              presets={[
                { id: 'p_flush_9', label: '9-Out Flush Draw Facing Half-Pot Bet ($50 Into $100)', outs: 9, street: 'flop', pot: 150, call: 50 },
                { id: 'p_oesd_8', label: '8-Out Open-Ended Straight Facing 75% Bet ($75 Into $100)', outs: 8, street: 'flop', pot: 175, call: 75 },
                { id: 'p_combo_15', label: '15-Out Monster Combo Draw Facing Full-Pot Jam', outs: 15, street: 'flop', pot: 200, call: 100 },
                { id: 'p_gutshot_turn', label: '4-Out Turn Gutshot Facing 33% Bet ($33 Into $100)', outs: 4, street: 'turn', pot: 133, call: 33 },
              ]}
              onSelectPreset={(p) => {
                setOuts(p.outs);
                setStreet(p.street);
                setPotSize(p.pot);
                setCallSize(p.call);
              }}
            />
          </>
        )}

        {/* Interactive Outs Panel */}
        <section
          aria-label="Interactive Poker Outs Calculator"
          className="sd-panel sd-tool-panel"
        >
          <div className="sd-tool-panel-head">
            <h2 className="sd-section-title">
              Interactive Hypergeometric Outs &amp; Implied Odds Solver
            </h2>
            <button
              type="button"
              onClick={handleCopyScenarioLink}
              className="sd-button sd-primary"
            >
              {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
            </button>
          </div>

          {/* Draw Preset Buttons */}
          <div className="sd-calc-presets">
            {DRAW_PRESETS.map((preset) => {
              const active = Number(outs) === preset.outs;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className="sd-button"
                  aria-pressed={active}
                  onClick={() => setOuts(preset.outs)}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Controls Grid */}
          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Clean Outs ({metrics.safeOuts} Outs: Slider 1 To 21)</span>
              <input
                className={r2.range}
                type="range"
                min="1"
                max="21"
                step="1"
                value={outs}
                onChange={(e) => setOuts(Number(e.target.value))}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Active Street &amp; Unseen Deck</span>
              <select
                className="sd-select"
                value={street}
                onChange={(e) => setStreet(e.target.value)}
              >
                <option value="flop">Flop (47 Unseen Cards)</option>
                <option value="turn">Turn (46 Unseen Cards)</option>
              </select>
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Current Pot Size Before Call ($)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="1"
                step="10"
                value={potSize}
                onChange={(e) => setPotSize(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Call Size Required ($)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="5"
                value={callSize}
                onChange={(e) => setCallSize(e.target.value)}
              />
            </label>
          </div>

          {/* KPI Output Cards */}
          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">
                Turn Hit % (1 Card) / River Hit %
              </span>
              <span className="sd-metric-value sd-emphasis">
                {metrics.turnHitPct}<span className="sd-metric-unit">%</span> / {metrics.riverHitPct}<span className="sd-metric-unit">%</span>
              </span>
              <span className="sd-metric-note">
                {metrics.safeOuts}/47 On Turn | {metrics.safeOuts}/46 On River
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">
                Combined Flop-To-River Hit %
              </span>
              <span className="sd-metric-value">
                {metrics.flopToRiverPct}<span className="sd-metric-unit">%</span> <span className="sd-metric-unit">({metrics.oddsAgainstRatio} : 1)</span>
              </span>
              <span className="sd-metric-note">
                Exact Hypergeometric 2-Card Equity
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">
                Rule Of {metrics.isTurn ? '2' : '4'} Approximation Error
              </span>
              <span className="sd-metric-value">
                {metrics.ruleApproxPct}<span className="sd-metric-unit">%</span> <span className="sd-metric-unit">({metrics.approxErrorPct}%)</span>
              </span>
              <span className="sd-metric-note">
                Exact Hit Probability: {metrics.activeExactPct}%
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">
                Break-Even Pot Odds &amp; Implied Odds
              </span>
              <span className={r2.metricText + ' ' + (metrics.isDirectCallProfitable ? r2.gain : r2.loss)}>
                Need {metrics.requiredBreakEvenPct}%, Next Card Hits {metrics.nextCardPct}% ({metrics.isDirectCallProfitable ? '+EV Direct Call' : `Need $${metrics.minImpliedOddsDollars} Implied`})
              </span>
              <span className="sd-metric-note">
                Calling ${metrics.safeCall} Into ${metrics.safePot} Pot
                {!metrics.isTurn && (
                  <>
                    {' '}| If The Call Is All-In On The Flop (Two Cards To Come): {metrics.flopToRiverPct}% {metrics.isAllInCallProfitable ? 'Clears' : 'Does Not Clear'} {metrics.requiredBreakEvenPct}%
                  </>
                )}
              </span>
            </div>
          </div>
          <p className="sd-tool-note">
            {OUTS_METHOD_LINE}
          </p>
        </section>

        {!isEmbed && (
          <>
            <SmarterCalculatorSaveBar
              toolSlug="outs-calculator"
              toolName="Poker Outs & Draw Probability Calculator"
              eyebrow="Free Draw Math Cloud Sync"
              title="Save This Poker Outs & Draw Odds Spot Free"
              description="Sync Clean Outs, Exact Hypergeometric Hit Rates & Break-Even Calling Odds Across Devices."
              ctaLabel="Save Outs Spot Free"
              summaryText={`${metrics.safeOuts} Clean Outs On ${metrics.isTurn ? 'Turn' : 'Flop'}: Next Card Hits ${metrics.nextCardPct}% Vs Required Pot Odds = ${metrics.requiredBreakEvenPct}%${metrics.isTurn ? '' : ` (${metrics.flopToRiverPct}% By The River If All-In)`}`}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-outs-calculator"
              redirectPath={canonicalPath}
            />
            <SmarterScheduleEmbedBox
              embedUrl="https://smarter.poker/tools/outs-calculator?embed=1"
              label="Embed This Free Outs Calculator On Your Site"
              iframeTitle="Smarter.Poker Free Outs Calculator"
              description="Paste This Zero-Cookie Iframe On Any Poker Blog, Forum Guide, Or Club Site To Give Readers An Interactive Outs Calculator."
              height={560}
            />
          </>
        )}

        {/* Reference Matrix */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Exact Hypergeometric Poker Outs &amp; Rule Of 4 And 2 Reference Chart
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Comparison Of Exact Turn, River, And Combined Flop-To-River Probabilities Against The Rule Of 4 And 2
              </caption>
              <thead>
                <tr>
                  <th scope="col">Postflop Draw Type</th>
                  <th scope="col">Clean Outs</th>
                  <th scope="col">Turn Hit % (47 Cards)</th>
                  <th scope="col">River Hit % (46 Cards)</th>
                  <th scope="col">Flop-To-River Hit %</th>
                  <th scope="col">Rule Of 4 Divergence</th>
                </tr>
              </thead>
              <tbody>
                {OUTS_REFERENCE_TABLE.map((row) => (
                  <tr key={row.drawType}>
                    <td className="sd-cell-head" data-label="Postflop Draw Type">{row.drawType}</td>
                    <td className="sd-cell-value" data-label="Clean Outs">{row.outs} Outs</td>
                    <td data-label="Turn Hit % (47 Cards)">{row.turnHitPct}</td>
                    <td data-label="River Hit % (46 Cards)">{row.riverHitPct}</td>
                    <td className="sd-cell-emphasis" data-label="Flop-To-River Hit %">{row.flopToRiverPct}</td>
                    <td data-label="Rule Of 4 Divergence">{row.ruleOf4Error}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Postflop Equity &amp; Pot Odds Calculators
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/pot-odds-calculator" className="sd-button sd-primary">
              Pot Odds &amp; MDF Calculator
            </Link>
            <Link href="/tools/poker-odds-calculator" className="sd-button">
              Multiway Hand-Vs-Hand Equity Calculator
            </Link>
            <Link href="/tools/spr-calculator" className="sd-button">
              SPR &amp; Geometric Bet Sizing Calculator
            </Link>
            <Link href="/tools/plo-bet-calculator" className="sd-button">
              PLO Max Bet &amp; Bomb Pot Calculator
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
              title="Save Draw Odds & Drill Postflop Equity Spots Free"
              description="Bookmark Turn And River Out Probabilities And Practice Drawing Hands In 107 Free GTO Games."
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/outs-calculator&src=outs-calc"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/outs-calculator"
            />

            <FaqSection faqs={OUTS_CALCULATOR_FAQS} />

            <CitationBacklinkBox
              title="Poker Outs & Draw Probability Calculator"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="Hypergeometric Draw Engine"
              badgeValue="Exact Turn, River & Implied Odds"
              summary="Interactive Postflop Poker Outs Calculator Computing Exact Turn, River, And Flop-To-River Draw Probabilities And Implied Odds."
              slug="outs-calculator"
            />

            <AiPromptLauncher
              title="Poker Outs & Draw Probability Calculator"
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
    const renderToolDocumentationMarkdown = () =>
      renderOutsCalculatorMarkdown({
        outs: query?.outs,
        street: query?.street,
        pot: query?.pot,
        call: query?.call,
      });
    const md = renderToolDocumentationMarkdown('outs-calculator');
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
  return { props: {} };
}
