/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  RIVER BLUFF-CATCHING, BLOCKERS & OVERBET POLARIZATION SOLVER
 *  (pages/tools/bluff-catching-calculator.js)
 * ═══════════════════════════════════════════════════════════════════════════════
 * River Bluff-Catching, Card-Removal Blockers & Overbet Polarization Solver
 * calculating MDF, required bluff frequency, actual villain bluff share after
 * Hero's blocker removal, and exact call EV.
 *
 * House style: Title Case, zero em dashes, #SmarterCasinoRealism theme.
 */

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../src/components/seo/SEOHead';
import HubPageSummary from '../../src/components/seo/HubPageSummary';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterCalculatorSaveBar from '../../src/components/seo/SmarterCalculatorSaveBar';
import CalculatorShareAndPresets from '../../src/components/tools/CalculatorShareAndPresets';
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import r5 from '../../src/components/tools/ToolPagesR5.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  solveBluffCatch,
  bluffCatchBenchmarkRows,
  BLUFF_CATCH_DEFAULTS,
  BLOCKER_PCT_MIN,
  BLOCKER_PCT_MAX,
  BLUFF_CATCH_METHOD_LINE,
} from '../../src/lib/poker/tools/bluff-catching-calculator.mjs';
import { numberOr } from '../../src/lib/poker/tools/outs-calculator.mjs';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

const BLUFF_CATCH_PRESETS = [
  {
    id: 'river_75pct_nut_blocker',
    label: '75% Pot River Bet (18 Value Combos / 14 Bluffs + 25% Value Blocker)',
    pot: 100,
    bet: 75,
    valueCombos: 18,
    bluffCombos: 14,
    blockerPct: 25,
  },
  {
    id: 'river_150pct_overbet_polar',
    label: '150% Polarized River Overbet (12 Nut Combos / 10 Bluffs + 33% Blocker)',
    pot: 100,
    bet: 150,
    valueCombos: 12,
    bluffCombos: 10,
    blockerPct: 33,
  },
  {
    id: 'live_underbluffed_river',
    label: 'Under-Bluffed Live River Jam (20 Value Combos / 4 Bluffs / 0% Blocker)',
    pot: 120,
    bet: 120,
    valueCombos: 20,
    bluffCombos: 4,
    blockerPct: 0,
  },
  {
    id: 'block_bet_33pct_overbluffed',
    label: '33% River Probe Over-Bluffed (15 Value Combos / 10 Bluffs + 15% Blocker)',
    pot: 90,
    bet: 30,
    valueCombos: 15,
    bluffCombos: 10,
    blockerPct: 15,
  },
];

// Numbers are computed by the shared module; only the guidance wording is written here.
const BLOCKER_GUIDANCE = {
  '33% Pot River Block Bet': 'Unblock Missed Low Draws; Call Wide Unless Villain Never Bluffs Thin Sizings',
  '50% Pot River Bet': 'Unblock Missed Front-Door Draws; Prefer Hands That Block Top Value',
  '75% Pot Standard River Barrel': 'Prioritize Calling With Nut Flush Or Straight Blockers That Remove Value Combos',
  '100% Full-Pot River Polarized Bet': 'Avoid Calling With Cards From Villain Primary Busted Flush Draw (They Block Bluffs)',
  '150% River Overbet': 'Value Card Removal Matters Most; Fold Pure Unblocking Bluff-Catchers Vs Under-Bluffers',
  '200% River Overbet Jam': 'Value Card Removal Matters Most; Fold Pure Unblocking Bluff-Catchers Vs Under-Bluffers',
};
const BLUFF_CATCH_BENCHMARK_TABLE = bluffCatchBenchmarkRows().map((row) => ({
  betSizing: row.label,
  reqBluffFreq: `${row.requiredPct}% Bluffs Required`,
  mdfPct: `${row.mdfPct}% MDF`,
  valueToBluffRatio: `${row.valuePerBluff} Value : 1.0 Bluff`,
  blockerGuidance: BLOCKER_GUIDANCE[row.label],
}));

const BLUFF_CATCH_FAQS = [
  {
    question: 'Why Do All Pure Bluff-Catchers Have Identical Raw Equity Against A Polarized River Range?',
    answer:
      'When An Opponent Bets A Strictly Polarized River Range Consisting Only Of Nutted Value Hands And Total Air Bluffs, Second Pair And Top Pair Both Lose 100% Of The Time To The Value Hands And Win 100% Of The Time Against The Bluffs. Their True Expected Value Difference Comes Entirely From Card-Removal Blockers.',
  },
  {
    question: 'How Do Value Blockers And Anti-Bluff Blockers Shift River Calling EV?',
    answer:
      'Holding The Ace Of The Flush Suit On A Three-Flush River Removes Up To 35% To 45% Of Villain Nut Flush Value Combinations While Removing Zero Missed Offsuit Bluffs, Boosting Your Realized Bluff-Catching Equity By +6% To +12%. Conversely, Holding Two Cards From A Busted Flush Draw Blocks Villain Bluffs And Turns A Break-Even Call Into A Losing Call.',
  },
  {
    question: 'What Percentage Of Villain River Betting Range Must Be Bluffs To Call A Pot-Sized Bet?',
    answer:
      'Facing A 100% Pot-Sized River Bet, You Risk 1 Pot Unit To Win A Final Pot Of 3 Pot Units, Meaning Villain Range Must Contain At Least 33.3% Bluffs (A 2:1 Value-To-Bluff Ratio) For Your Bluff-Catcher To Break Even.',
  },
];

export default function BluffCatchingCalculatorPage({
  initialPot = 100,
  initialBet = 75,
  initialValueCombos = 18,
  initialBluffCombos = 14,
  initialBlockerPct = 25,
}) {
  const router = useRouter();
  const [pot, setPot] = useState(initialPot);
  const [bet, setBet] = useState(initialBet);
  const [valueCombos, setValueCombos] = useState(initialValueCombos);
  const [bluffCombos, setBluffCombos] = useState(initialBluffCombos);
  const [blockerPct, setBlockerPct] = useState(initialBlockerPct);
  const [activePresetId, setActivePresetId] = useState('river_75pct_nut_blocker');

  useSolvedSpotUrlSync(
    { pot, bet, valueCombos, bluffCombos, blockerPct },
    {
      pot: (v) => setPot(Math.max(1, numberOr(v, BLUFF_CATCH_DEFAULTS.pot))),
      bet: (v) => setBet(Math.max(1, numberOr(v, BLUFF_CATCH_DEFAULTS.bet))),
      valueCombos: (v) => setValueCombos(Math.max(1, numberOr(v, BLUFF_CATCH_DEFAULTS.valueCombos))),
      bluffCombos: (v) => setBluffCombos(Math.max(0, numberOr(v, BLUFF_CATCH_DEFAULTS.bluffCombos))),
      blockerPct: (v) => setBlockerPct(Math.max(BLOCKER_PCT_MIN, Math.min(BLOCKER_PCT_MAX, numberOr(v, BLUFF_CATCH_DEFAULTS.blockerPct)))),
    }
  );

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setPot(preset.pot);
    setBet(preset.bet);
    setValueCombos(preset.valueCombos);
    setBluffCombos(preset.bluffCombos);
    setBlockerPct(preset.blockerPct);
  };

  const metrics = useMemo(() => {
    const r = solveBluffCatch({ pot, bet, valueCombos, bluffCombos, blockerPct });
    const pct = (p) => (p * 100).toFixed(1);
    return {
      safePot: r.pot,
      safeBet: r.bet,
      safeVal: r.valueCombos,
      safeBluff: r.bluffCombos,
      safeBlocker: r.blockerPct,
      effValueCombos: r.effValueCombos.toFixed(1),
      reqBluffFreqPct: pct(r.requiredBluffShare),
      mdfPct: pct(r.mdf),
      unblockedBluffSharePct: pct(r.unblockedBluffShare),
      blockerAdjBluffSharePct: pct(r.bluffShare),
      callEv: r.callEv.toFixed(2),
      unblockedCallEv: r.unblockedCallEv.toFixed(2),
      blockerEvGain: r.blockerEvGain.toFixed(2),
      isProfitableCall: r.isProfitableCall,
    };
  }, [pot, bet, valueCombos, bluffCombos, blockerPct]);

  const canonicalPath = '/tools/bluff-catching-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'River Bluff-Catching Solver';
  const pageDesc =
    'Solve Polarized River Bluff-Catching Decisions With Card-Removal Blockers: Calculate Required Bluff Frequency, Blocker-Adjusted Combo Ratios, MDF, And Exact Call EV.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: pageTitle,
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'GTO River Bluff-Catching & Card Removal Blocker Solver',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['River Bluff-Catching Solver', canonicalPath],
      ],
      faqs: BLUFF_CATCH_FAQS,
      howTo: {
        name: 'How To Solve Polarized River Bluff-Catching Decisions With Card-Removal Blockers',
        description: pageDesc,
        steps: [
          {
            name: 'Enter River Pot Size And Villain Bet Or Overbet Sizing',
            text: 'Input The River Pot Before Villain Bets And Villain Bet Size In Big Blinds Or Dollars.',
          },
          {
            name: 'Assign Villain Value Combos, Bluff Combos, And Hero Blocker Removal %',
            text: 'Estimate Villain Unblocked Value And Bluff Combinations And Your Card-Removal Percentage Against Value.',
          },
          {
            name: 'Compare Blocker-Adjusted Bluff Share Against Required Equity',
            text: 'Inspect Your Exact River Call EV And How Many Big Blinds Your Blockers Add To The Decision.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const summaryText = `River Pot ${metrics.safePot} Facing ${metrics.safeBet} Bet (${metrics.reqBluffFreqPct}% Req Bluffs, ${metrics.mdfPct}% MDF): Villain ${metrics.safeVal} Value / ${metrics.safeBluff} Bluffs With ${metrics.safeBlocker}% Value Blocker -> ${metrics.blockerAdjBluffSharePct}% Bluff Share | Call EV = ${metrics.isProfitableCall ? '+' : ''}${metrics.callEv} BB`;
  const isEmbed = isEmbedQuery(router.query?.embed);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> Against A Polarized River Bet Of Size <strong>B</strong> Into Pot <strong>P</strong>, Your Bluff-Catcher Requires Villain Range To Contain At Least <strong>B / (P + 2B) Bluffs</strong>. When Your Hole Cards Block <strong>25% To 35% Of Villain Nut Value Combinations</strong> While Unblocking Missed Draws, A Marginally -EV Call Turns Into A Clear <strong>+EV Hero Call</strong>.
    </p>
  );

  return (
    <>
      <SEOHead
        title={pageTitle}
        description={pageDesc}
        canonical={canonicalUrl}
        jsonLd={schema}
      />

      <ToolPageShell
        slug="bluff-catching-calculator"
        crumb="River Bluff-Catching Solver"
        heading="River Bluff-Catching, Card-Removal Blockers & Overbet Polarization Solver"
        helpAnswer={directAnswer}
        faqs={BLUFF_CATCH_FAQS}
        intro={isEmbed ? null : directAnswer}
        embed={isEmbed}
      >
        {!isEmbed && (
          <CalculatorShareAndPresets
            toolTitle="River Bluff-Catching Solver"
            toolPath={canonicalPath}
            summaryText={summaryText}
            presets={BLUFF_CATCH_PRESETS}
            onSelectPreset={handleSelectPreset}
            activePresetId={activePresetId}
          />
        )}

        <section aria-label="Interactive River Bluff-Catching And Blocker Solver" className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Configure River Pot, Villain Polarized Combos &amp; Hero Card-Removal Blockers
          </h2>

          <div className="sd-tool-fields">
            {[
              { label: 'River Pot Before Bet (BB Or $)', val: pot, set: setPot, step: 10 },
              { label: 'Villain River Bet Size (BB Or $)', val: bet, set: setBet, step: 10 },
              { label: 'Villain Unblocked Value Combos', val: valueCombos, set: setValueCombos, step: 1 },
              { label: 'Villain Bluff Combos', val: bluffCombos, set: setBluffCombos, step: 1 },
              { label: 'Hero Value Blocker Removal (%)', val: blockerPct, set: setBlockerPct, step: 5 },
            ].map((inp) => (
              <label key={inp.label} className="sd-field">
                <span className="sd-field-label">{inp.label}</span>
                <input
                  className="sd-input"
                  type="number"
                  inputMode="decimal"
                  step={inp.step}
                  value={inp.val}
                  onChange={(e) => inp.set(e.target.value)}
                />
              </label>
            ))}
          </div>

          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Required Break-Even Bluff %</span>
              <span className="sd-metric-value sd-emphasis">{metrics.reqBluffFreqPct}<span className="sd-metric-unit">%</span></span>
              <span className="sd-metric-note">Hero Minimum Defense (MDF): {metrics.mdfPct}%</span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">Blocker-Adjusted Bluff Share</span>
              <span className="sd-metric-value">{metrics.blockerAdjBluffSharePct}<span className="sd-metric-unit">%</span></span>
              <span className="sd-metric-note">
                Unblocked Share: {metrics.unblockedBluffSharePct}% ({metrics.effValueCombos} Eff Value Combos)
              </span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">Net River Bluff-Catch Call EV</span>
              <span className={'sd-metric-value ' + (metrics.isProfitableCall ? r5.gain : r5.loss)}>
                {metrics.isProfitableCall ? '+' : ''}{metrics.callEv}<span className="sd-metric-unit">BB</span>
              </span>
              <span className="sd-metric-note">
                {metrics.isProfitableCall ? 'Verdict: Profitable Call At These Combo Counts' : 'Verdict: Fold At These Combo Counts'}
              </span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">EV Gained From Hero Blockers</span>
              <span className="sd-metric-value">
                {Number(metrics.blockerEvGain) >= 0 ? '+' : ''}{metrics.blockerEvGain}<span className="sd-metric-unit">BB</span>
              </span>
              <span className="sd-metric-note">
                Unblocked Call EV: {Number(metrics.unblockedCallEv) >= 0 ? '+' : ''}{metrics.unblockedCallEv} BB
              </span>
            </div>
          </div>
          <p className="sd-tool-note">
            {BLUFF_CATCH_METHOD_LINE}
          </p>
        </section>

        {!isEmbed && (
          <>
            <SmarterCalculatorSaveBar
              toolSlug="bluff-catching-calculator"
              toolName="River Bluff-Catching Solver"
              eyebrow="Free River Math Cloud Sync"
              title="Save This River Bluff-Catching Spot Free"
              description="Sync Break-Even Calling Thresholds, Blocker Effects & MDF River Spots Across Phone & Desktop."
              ctaLabel="Save Bluff-Catch Spot Free"
              summaryText={summaryText}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-bluff-catching-calculator"
              redirectPath={canonicalPath}
            />
          </>
        )}

        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Polarized River Bet Sizing, MDF &amp; Blocker Selection Matrix
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Required Villain Bluff Thresholds And Card-Removal Priorities Across River Bet Sizings
              </caption>
              <thead>
                <tr>
                  <th scope="col">River Bet Sizing</th>
                  <th scope="col">Required Bluff %</th>
                  <th scope="col">Defender MDF</th>
                  <th scope="col">Balanced Value : Bluff</th>
                  <th scope="col">Card-Removal Blocker Rule</th>
                </tr>
              </thead>
              <tbody>
                {BLUFF_CATCH_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.betSizing}>
                    <td className="sd-cell-head" data-label="River Bet Sizing">{row.betSizing}</td>
                    <td className="sd-cell-emphasis" data-label="Required Bluff %">{row.reqBluffFreq}</td>
                    <td className="sd-cell-value" data-label="Defender MDF">{row.mdfPct}</td>
                    <td className="sd-cell-value" data-label="Balanced Value : Bluff">{row.valueToBluffRatio}</td>
                    <td data-label="Card-Removal Blocker Rule">{row.blockerGuidance}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Postflop &amp; GTO Calculators
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/pot-odds-calculator" className="sd-button sd-primary">
              Pot Odds &amp; MDF Calculator
            </Link>
            <Link href="/tools/multi-street-ev-calculator" className="sd-button">
              Multi-Street Barrel EV Solver
            </Link>
            <Link href="/tools/geometric-bet-calculator" className="sd-button">
              Geometric Overbet Calculator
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
              title="Save River Bluff-Catching Spots & Drill GTO Free"
              description="Bookmark Blocker-Adjusted MDF Calculations And Practice River Call-Down Decisions In 107 Free GTO Games."
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/bluff-catching-calculator&src=bluff-catch"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/bluff-catching-calculator"
            />

            <FaqSection faqs={BLUFF_CATCH_FAQS} />

            <HubPageSummary page="poker-tools" path={canonicalPath} />

            <CitationBacklinkBox
              title="River Bluff-Catching Solver"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="River Blocker Engine"
              badgeValue="Card-Removal & Call EV Solver"
              summary="Calculates Polarized River Bluff-Catching Call EV, Card-Removal Blocker Shifts, Required Bluff Frequency, And MDF."
              slug="bluff-catching-calculator"
            />

            <AiPromptLauncher
              title="River Bluff-Catching Solver"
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
    const { renderHubToolMarkdown } = await import('../api/hub-tool-markdown');
    const md = renderHubToolMarkdown('/tools/bluff-catching-calculator', query);
    if (md) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.write(md);
      res.end();
      return { props: {} };
    }
  }
  setPublicSeoHtmlCache(res);
  return {
    props: {
      initialPot: Number(query?.pot) || 100,
      initialBet: Number(query?.bet) || 75,
      initialValueCombos: Number(query?.valueCombos) || 18,
      initialBluffCombos: query?.bluffCombos !== undefined ? Number(query.bluffCombos) : 14,
      initialBlockerPct: query?.blockerPct !== undefined ? Number(query.blockerPct) : 25,
    },
  };
}
