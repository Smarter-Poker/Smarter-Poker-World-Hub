/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FINAL TABLE PAIRWISE ICM BUBBLE FACTOR & REQUIRED EQUITY MATRIX
 *  (pages/tools/bubble-factor-calculator.js)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Final Table N x N Pairwise ICM Bubble Factor & Required All-In Equity Matrix
 * showing every Hero vs. Villain pair's exact Bubble Factor BF = dEV_lose / dEV_win
 * and required calling equity BF / (BF + 1).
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
import r3 from '../../src/components/tools/ToolPagesR3.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import {
  BUBBLE_FACTOR_DEFAULTS,
  BUBBLE_FACTOR_METHOD_LINE,
  parseBubbleFactorQuery,
  solveBubbleFactorTable,
} from '../../src/lib/poker/tools/bubble-factor-calculator.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

// A stack must be positive; a prize of 0 is a real value (a place that pays
// nothing), so it is kept instead of being replaced by the default.
const stackOr = (v, fallback) => {
  const n = Number(v);
  return v !== '' && v !== null && v !== undefined && Number.isFinite(n) && n > 0 ? n : fallback;
};
const prizeOr = (v, fallback) => {
  const n = Number(v);
  return v !== '' && v !== null && v !== undefined && Number.isFinite(n) && n >= 0 ? n : fallback;
};
const DEFAULT_STACKS = BUBBLE_FACTOR_DEFAULTS.stacks;
const DEFAULT_PAYOUTS = BUBBLE_FACTOR_DEFAULTS.payouts;

const BUBBLE_FACTOR_PRESETS = [
  {
    id: 'ft_4handed_classic',
    label: '4-Handed Final Table (50 BB / 32 BB / 22 BB / 8 BB Micro Stack)',
    s1: 50,
    s2: 32,
    s3: 22,
    s4: 8,
    p1: 45000,
    p2: 30000,
    p3: 18000,
    p4: 11000,
  },
  {
    id: 'direct_bubble_4for3',
    label: 'Direct Money Bubble (4 Left For 3 Paid Places: $0 4th Place)',
    s1: 60,
    s2: 35,
    s3: 30,
    s4: 15,
    p1: 50000,
    p2: 30000,
    p3: 20000,
    p4: 0,
  },
  {
    id: 'flat_equal_stacks',
    label: '4 Equal 30 BB Stacks At Major Final Table Pay Jumps',
    s1: 30,
    s2: 30,
    s3: 30,
    s4: 30,
    p1: 100000,
    p2: 65000,
    p3: 42000,
    p4: 28000,
  },
  {
    id: 'massive_chipleader_bully',
    label: 'Massive Chip Leader (85 BB) Bullying Three 18 BB Medium Stacks',
    s1: 85,
    s2: 18,
    s3: 18,
    s4: 18,
    p1: 60000,
    p2: 38000,
    p3: 24000,
    p4: 15000,
  },
];

const BUBBLE_FACTOR_FAQS = [
  {
    question: 'What Is The Exact Mathematical Formula For ICM Bubble Factor (BF)?',
    answer:
      'In Tournament ICM, Your Bubble Factor Against A Specific Opponent Equals The Dollar Equity You Lose If You Lose An All-In Confrontation Divided By The Dollar Equity You Gain If You Win That Exact Confrontation: BF = Delta_EV_Lose / Delta_EV_Win. In A Chip-EV Cash Game, BF Is Always 1.00.',
  },
  {
    question: 'How Do You Convert Your Pairwise Bubble Factor Into Required All-In Calling Equity?',
    answer:
      'Ignoring Pot Odds Discounts From Blinds, Your Required All-In Equity Against An Opponent Equals BF / (BF + 1). A Bubble Factor Of 1.00 Requires 50.0% Equity; A Bubble Factor Of 1.50 Requires 60.0% Equity (+10% ICM Risk Premium); And A Bubble Factor Of 2.20 Requires 68.8% Equity (+18.8% Risk Premium).',
  },
  {
    question: 'Why Do Medium Stacks Experience The Highest Bubble Factors At A Final Table?',
    answer:
      'When A 32BB Second-Place Stack Collides All-In With The 50BB Chip Leader While An 8BB Micro-Stack Sits At The Table, Busting Before The 8BB Stack Forfeits Multiple Guaranteed Pay Ladders, Driving The Medium Stack Bubble Factor Above 1.85x To 2.30x.',
  },
];

export default function BubbleFactorCalculatorPage({
  initialS1 = 50,
  initialS2 = 32,
  initialS3 = 22,
  initialS4 = 8,
  initialP1 = 45000,
  initialP2 = 30000,
  initialP3 = 18000,
  initialP4 = 11000,
}) {
  const router = useRouter();
  const [s1, setS1] = useState(initialS1);
  const [s2, setS2] = useState(initialS2);
  const [s3, setS3] = useState(initialS3);
  const [s4, setS4] = useState(initialS4);
  const [p1, setP1] = useState(initialP1);
  const [p2, setP2] = useState(initialP2);
  const [p3, setP3] = useState(initialP3);
  const [p4, setP4] = useState(initialP4);
  const [activePresetId, setActivePresetId] = useState('ft_4handed_classic');

  useSolvedSpotUrlSync(
    { s1, s2, s3, s4, p1, p2, p3, p4 },
    {
      s1: (v) => setS1(stackOr(v, DEFAULT_STACKS[0])),
      s2: (v) => setS2(stackOr(v, DEFAULT_STACKS[1])),
      s3: (v) => setS3(stackOr(v, DEFAULT_STACKS[2])),
      s4: (v) => setS4(stackOr(v, DEFAULT_STACKS[3])),
      p1: (v) => setP1(prizeOr(v, DEFAULT_PAYOUTS[0])),
      p2: (v) => setP2(prizeOr(v, DEFAULT_PAYOUTS[1])),
      p3: (v) => setP3(prizeOr(v, DEFAULT_PAYOUTS[2])),
      p4: (v) => setP4(prizeOr(v, DEFAULT_PAYOUTS[3])),
    }
  );

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setS1(preset.s1);
    setS2(preset.s2);
    setS3(preset.s3);
    setS4(preset.s4);
    setP1(preset.p1);
    setP2(preset.p2);
    setP3(preset.p3);
    setP4(preset.p4);
  };

  const metrics = useMemo(() => {
    // The whole table comes from the shared bubble factor module (the same
    // function behind the Markdown twin, the share card, the MCP tool and the
    // stream command). A player who busts is paid the next place.
    const { stacks, payouts } = parseBubbleFactorQuery({ s1, s2, s3, s4, p1, p2, p3, p4 });
    const table = solveBubbleFactorTable({ stacks, payouts });

    const toCell = (cell) => {
      if (!cell) return null;
      if (cell.bubbleFactor === null) {
        return {
          hero: cell.heroIndex + 1,
          villain: cell.villainIndex + 1,
          bf: 'N/A',
          bfValue: null,
          reqEq: 'N/A',
          riskPrem: '0.0',
          deltaWin: 0,
          deltaLose: Math.round(Math.max(0, cell.lossDollars)),
        };
      }
      return {
        hero: cell.heroIndex + 1,
        villain: cell.villainIndex + 1,
        bf: cell.bubbleFactor.toFixed(2),
        bfValue: cell.bubbleFactor,
        reqEq: cell.requiredEquityPct.toFixed(1),
        riskPrem: cell.riskPremiumPct.toFixed(1),
        deltaWin: Math.round(cell.gainDollars),
        deltaLose: Math.round(cell.lossDollars),
      };
    };
    const matrix = table.matrix.map((row) => row.map(toCell));
    const peak = table.highest;
    const maxBfPair = peak
      ? {
          hero: peak.heroIndex + 1,
          villain: peak.villainIndex + 1,
          bf: Number(peak.bubbleFactor.toFixed(2)),
          reqEq: Number(peak.requiredEquityPct.toFixed(1)),
          riskPrem: Number(peak.riskPremiumPct.toFixed(1)),
        }
      : { hero: 1, villain: 2, bf: 1.0, reqEq: 50.0, riskPrem: 0 };

    return {
      stacks,
      payouts,
      baseEquities: table.baseDollars.map((v) => Math.round(v)),
      matrix,
      maxBfPair,
      p2VsP1Cell: matrix[1][0],
    };
  }, [s1, s2, s3, s4, p1, p2, p3, p4]);

  const canonicalPath = '/tools/bubble-factor-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Final Table Bubble Factor Matrix';
  const pageDesc =
    'Compute The Complete N x N Pairwise Final Table ICM Bubble Factor Matrix (BF = Delta EV Lose / Delta EV Win), Risk Premiums, And Required All-In Calling Equities.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: pageTitle,
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Tournament ICM Bubble Factor & Risk Premium Matrix Solver',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Final Table Bubble Factor Matrix', canonicalPath],
      ],
      faqs: BUBBLE_FACTOR_FAQS,
      howTo: {
        name: 'How To Compute Pairwise Final Table ICM Bubble Factors And Risk Premiums',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Remaining Final Table Stacks And Payout Ladder',
            text: 'Input The Chip Or Big Blind Stacks And Prize Pool Payouts For Seats 1 Through 4.',
          },
          {
            name: 'Inspect The N x N Pairwise Hero Vs. Villain Bubble Factor Grid',
            text: 'Read The Exact Bubble Factor (BF = dEV Lose / dEV Win) For Every Hero Row Against Every Villain Column.',
          },
          {
            name: 'Apply Required Calling Equity And ICM Risk Premium',
            text: 'Add The Computed ICM Risk Premium To Your 50% Chip-EV Baseline Before Calling All-In Shoves.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const summaryText = `4-Handed Final Table Bubble Factor Matrix (Stacks ${metrics.stacks.join('/')} BB): P2 Vs P1 Bubble Factor = ${metrics.p2VsP1Cell.bf}x (${metrics.p2VsP1Cell.reqEq}% Req Equity, +${metrics.p2VsP1Cell.riskPrem}% Risk Premium) | Peak Table Pressure: P${metrics.maxBfPair.hero} Vs P${metrics.maxBfPair.villain} = ${metrics.maxBfPair.bf}x (${metrics.maxBfPair.reqEq}% Eq)`;
  const isEmbed = isEmbedQuery(router.query?.embed);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> Your Pairwise ICM Bubble Factor <strong>BF = &Delta;EV<sub>Lose</sub> / &Delta;EV<sub>Win</sub></strong> Determines Your Exact Required All-In Equity <strong>BF / (BF + 1)</strong> Against Each Specific Seat At The Table. Medium Stacks Facing The Chip Leader While A Micro-Stack Hangs On Routinely Face <strong>1.80x To 2.35x Bubble Factors (64% To 70% Required Equity)</strong>.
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
        slug="bubble-factor-calculator"
        crumb="Final Table Bubble Factor Matrix"
        heading="Final Table Pairwise ICM Bubble Factor & Risk Premium Matrix"
        helpAnswer={directAnswer}
        faqs={BUBBLE_FACTOR_FAQS}
        embed={isEmbed}
        intro={isEmbed ? null : directAnswer}
      >
        {!isEmbed && (
          <CalculatorShareAndPresets
            toolTitle="Final Table Bubble Factor Matrix"
            toolPath={canonicalPath}
            summaryText={summaryText}
            presets={BUBBLE_FACTOR_PRESETS}
            onSelectPreset={handleSelectPreset}
            activePresetId={activePresetId}
          />
        )}

        <section className="sd-panel sd-tool-panel" aria-label="Interactive Pairwise ICM Bubble Factor Matrix Solver">
          <h2 className="sd-section-title">
            Configure 4-Handed Final Table Stacks &amp; Payout Ladder
          </h2>

          <div className="sd-tool-fields">
            {[
              { label: 'Seat 1 Stack (BB Or Chips)', val: s1, set: setS1, step: 2 },
              { label: 'Seat 2 Stack (BB Or Chips)', val: s2, set: setS2, step: 2 },
              { label: 'Seat 3 Stack (BB Or Chips)', val: s3, set: setS3, step: 2 },
              { label: 'Seat 4 Stack (BB Or Chips)', val: s4, set: setS4, step: 2 },
              { label: '1st Place Prize ($)', val: p1, set: setP1, step: 1000 },
              { label: '2nd Place Prize ($)', val: p2, set: setP2, step: 1000 },
              { label: '3rd Place Prize ($)', val: p3, set: setP3, step: 1000 },
              { label: '4th Place Prize ($)', val: p4, set: setP4, step: 1000 },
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

          <div className="sd-tool-metrics sd-tool-metrics-compact">
            {metrics.baseEquities.map((eqVal, idx) => (
              <div key={`seat-eq-${idx + 1}`} className="sd-metric">
                <span className="sd-metric-label">Seat {idx + 1} ({metrics.stacks[idx]} BB) Baseline ICM</span>
                <span className="sd-metric-value">${eqVal.toLocaleString('en-US')}</span>
              </div>
            ))}
          </div>

          <div className="sd-tool-table-frame">
            <table className={'sd-tool-table sd-stack ' + r3.bfTable}>
              <caption>
                Pairwise 4x4 Hero (Row) Vs. Villain (Column) Bubble Factor, Required Calling Equity, And Risk Premium
              </caption>
              <thead>
                <tr>
                  <th scope="col">Hero \ Villain</th>
                  {[0, 1, 2, 3].map((j) => (
                    <th key={`col-${j}`} scope="col">
                      Vs Seat {j + 1} ({metrics.stacks[j]} BB)
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {metrics.matrix.map((row, i) => (
                  <tr key={`row-${i}`}>
                    <td className="sd-cell-head" data-label="Hero \ Villain">
                      Hero Seat {i + 1} ({metrics.stacks[i]} BB)
                    </td>
                    {row.map((cell, j) => {
                      const columnLabel = `Vs Seat ${j + 1} (${metrics.stacks[j]} BB)`;
                      if (!cell) {
                        return (
                          <td key={`cell-${i}-${j}`} className={r3.bfEmpty} data-label={columnLabel}>
                            --
                          </td>
                        );
                      }
                      const highPressure = cell.bfValue !== null && cell.bfValue >= 1.65;
                      return (
                        <td key={`cell-${i}-${j}`} data-label={columnLabel}>
                          <span className={r3.bfCell} data-pressure={highPressure ? 'high' : 'normal'}>
                            <span className={r3.bfValue}>
                              {cell.bfValue === null ? 'No Bubble Factor (Nothing To Gain)' : `${cell.bf}x BF (${cell.reqEq}% Eq)`}
                            </span>
                            <span className={r3.bfNote}>
                              +{cell.riskPrem}% Prem (-${cell.deltaLose} / +${cell.deltaWin})
                            </span>
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p data-bubble-factor-method-line="true" className="sd-tool-note">
            {BUBBLE_FACTOR_METHOD_LINE}
          </p>
        </section>

        {!isEmbed && (
          <>
            <SmarterCalculatorSaveBar
              toolSlug="bubble-factor-calculator"
              toolName="Final Table Bubble Factor Matrix"
              eyebrow="Free ICM Bubble Cloud Sync"
              title="Save This Final-Table Bubble Factor Matrix Free"
              description="Sync Pairwise Risk Premiums, ICM Calling Thresholds & Payout Pressure Spots Across Devices."
              ctaLabel="Save Bubble Matrix Free"
              summaryText={summaryText}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-bubble-factor-calculator"
              redirectPath={canonicalPath}
            />
          </>
        )}

        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker ICM &amp; Tournament Calculators
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/icm-calculator" className="sd-button sd-primary">
              Malmuth-Harville ICM Calculator
            </Link>
            <Link href="/tools/chop-calculator" className="sd-button">
              Final Table ICM Chop Calculator
            </Link>
            <Link href="/tools/satellite-calculator" className="sd-button">
              Satellite Seat-Lock Calculator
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
              title="Save Final Table Bubble Factors & Drill ICM Free"
              description="Bookmark Risk Premium Matrices And Practice High-Pressure Bubble Spots In 107 Free GTO Games."
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/bubble-factor-calculator&src=bubble-factor"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/bubble-factor-calculator"
            />

            <FaqSection faqs={BUBBLE_FACTOR_FAQS} />

            <HubPageSummary page="poker-tools" path={canonicalPath} />

            <CitationBacklinkBox
              title="Final Table Bubble Factor Matrix"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="Pairwise ICM Matrix"
              badgeValue="N x N Bubble Factor Solver"
              summary="Calculates Exact Pairwise Final Table ICM Bubble Factors (dEV Lose / dEV Win), Risk Premiums, And Required All-In Equities."
              slug="bubble-factor-calculator"
            />

            <AiPromptLauncher
              title="Final Table Bubble Factor Matrix"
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
    const md = renderHubToolMarkdown('/tools/bubble-factor-calculator', query);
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
      initialS1: stackOr(query?.s1, DEFAULT_STACKS[0]),
      initialS2: stackOr(query?.s2, DEFAULT_STACKS[1]),
      initialS3: stackOr(query?.s3, DEFAULT_STACKS[2]),
      initialS4: stackOr(query?.s4, DEFAULT_STACKS[3]),
      initialP1: prizeOr(query?.p1, DEFAULT_PAYOUTS[0]),
      initialP2: prizeOr(query?.p2, DEFAULT_PAYOUTS[1]),
      initialP3: prizeOr(query?.p3, DEFAULT_PAYOUTS[2]),
      initialP4: prizeOr(query?.p4, DEFAULT_PAYOUTS[3]),
    },
  };
}
