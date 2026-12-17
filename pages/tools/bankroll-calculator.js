/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  POKER BANKROLL MANAGEMENT & RISK OF RUIN CALCULATOR
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive public calculator & reference hub at /tools/bankroll-calculator
 * (and raw Markdown at /tools/bankroll-calculator.md).
 *
 * House style: Title Case, zero em dashes.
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
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  BANKROLL_LIMITS,
  BANKROLL_MODEL_NOTE,
  bankrollBenchmarkRows,
  solveBankroll,
} from '../../src/lib/poker/tools/bankroll-calculator.mjs';

// Reference rows are computed by the bankroll module from the winrate and
// standard deviation each row states. Nothing in this table is typed in.
const VARIANCE_BENCHMARKS = bankrollBenchmarkRows();
const benchmarkById = (id) => VARIANCE_BENCHMARKS.find((row) => row.id === id);
const NLH_6MAX_ROW = benchmarkById('nlh-6max-online');
const PLO4_ROW = benchmarkById('plo4-6max');
const PLO5_ROW = benchmarkById('plo5-deep');

const BANKROLL_CALCULATOR_FAQS = [
  {
    question: 'How Do You Calculate Risk Of Ruin In Poker?',
    answer:
      'Risk Of Ruin (RoR) Is Computed Using The Brownian Motion Formula RoR = exp(-2 * Winrate * Bankroll / Variance), Where Winrate And Standard Deviation Are Measured In Big Blinds Per 100 Hands (BB/100) And Bankroll Is Measured In Total Big Blinds.',
  },
  {
    question: 'How Many Buy-Ins Do You Need For Cash Games Vs. PLO?',
    answer:
      `It Depends On Winrate And Standard Deviation. By The Risk Of Ruin Formula, A 6-Max No-Limit Hold'em Player Winning ${NLH_6MAX_ROW.winrate.toFixed(1)} BB/100 With An ${NLH_6MAX_ROW.stdDev} BB/100 Standard Deviation Needs ${NLH_6MAX_ROW.buyInsForOnePct} Buy-Ins For A 1% Risk Of Ruin And ${NLH_6MAX_ROW.buyInsForFivePct} For 5%. A PLO4 Player At ${PLO4_ROW.winrate.toFixed(1)} BB/100 And ${PLO4_ROW.stdDev} Standard Deviation Needs ${PLO4_ROW.buyInsForOnePct}, And A PLO5 Player At ${PLO5_ROW.winrate.toFixed(1)} BB/100 And ${PLO5_ROW.stdDev} Needs ${PLO5_ROW.buyInsForOnePct}, Because Required Bankroll Grows With The Square Of Standard Deviation.`,
  },
  {
    question: 'Why Do Multi-Table Tournaments Require Larger Bankrolls Than Cash Games?',
    answer:
      'Top-Heavy Tournament Payout Structures Concentrate Most Of The Prize Pool In The Top Few Finishes, So Results Swing Far More Per Buy-In Than Cash Games. A Common Rule Of Thumb Is 100 To 150 Buy-Ins For Large-Field Tournaments. That Is A Rule Of Thumb, Not An Output Of This Calculator, Which Models Cash Game Winrates Only.',
  },
];

export default function BankrollCalculatorPage({
  initialWinrate = 5,
  initialStdDev = 85,
  initialBuyIns = 30,
  initialBuyInDollars = 300,
}) {
  const [winrate, setWinrate] = useState(initialWinrate);
  const [stdDev, setStdDev] = useState(initialStdDev);
  const [buyIns, setBuyIns] = useState(initialBuyIns);
  const [buyInDollars, setBuyInDollars] = useState(initialBuyInDollars);

  useSolvedSpotUrlSync(
    { wr: winrate, sd: stdDev, bi: buyIns, dollars: buyInDollars },
    {
      wr: (v) => setWinrate(solveBankroll({ wr: v }).winrate),
      sd: (v) => setStdDev(solveBankroll({ sd: v }).stdDev),
      bi: (v) => setBuyIns(solveBankroll({ bi: v }).buyIns),
      dollars: (v) => setBuyInDollars(solveBankroll({ dollars: v }).buyInDollars),
    }
  );

  const stats = useMemo(() => {
    // All math lives in src/lib/poker/tools/bankroll-calculator.mjs.
    const solved = solveBankroll({ wr: winrate, sd: stdDev, bi: buyIns, dollars: buyInDollars });
    const dollarsText = (n) => (n === null ? 'N/A' : n.toLocaleString('en-US'));
    const buyInsText = (n) => (n === null ? 'No Finite Bankroll (Winrate Is Not Positive)' : `${n} Buy-Ins`);

    return {
      wr: solved.winrate.toFixed(1),
      sd: solved.stdDev.toFixed(0),
      bi: solved.buyIns,
      dollars: solved.buyInDollars,
      totalBankrollDollars: solved.bankrollDollars.toLocaleString('en-US'),
      rorPct: solved.riskOfRuinDisplay,
      buyInsForOnePctRor: solved.buyInsForOnePct === null ? 'N/A' : solved.buyInsForOnePct,
      buyInsForFivePctRor: solved.buyInsForFivePct === null ? 'N/A' : solved.buyInsForFivePct,
      onePctText: buyInsText(solved.buyInsForOnePct),
      fivePctText: buyInsText(solved.buyInsForFivePct),
      onePctDollars: dollarsText(solved.onePctDollars),
      fivePctDollars: dollarsText(solved.fivePctDollars),
    };
  }, [winrate, stdDev, buyIns, buyInDollars]);

  const canonicalPath = '/tools/bankroll-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Poker Bankroll & Risk Of Ruin Calculator';
  const pageDesc =
    'Calculate exact poker bankroll requirements, Risk of Ruin (RoR) probabilities, and buy-in buffers for NLH, PLO, and MTTs from winrate and variance.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker Bankroll & Risk Of Ruin Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Bankroll Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools/poker-odds-calculator'],
        ['Bankroll & Risk Of Ruin Calculator', canonicalPath],
      ],
      faqs: BANKROLL_CALCULATOR_FAQS,
      howTo: {
        name: 'How To Calculate Poker Bankroll Requirements And Risk Of Ruin',
        description: pageDesc,
        steps: [
          {
            name: 'Enter True Winrate (BB/100)',
            text: 'Input Your Expected True Winrate In Big Blinds Per 100 Hands After Rake.',
          },
          {
            name: 'Select Game Standard Deviation (BB/100)',
            text: 'Use 70 BB/100 For Live Full-Ring NLH, 85 BB/100 For Online 6-Max NLH, Or 135+ BB/100 For Pot-Limit Omaha.',
          },
          {
            name: 'Evaluate Risk Of Ruin And Required Buy-Ins',
            text: 'Review Your Exact Risk Of Ruin Percentage And The Buy-In Thresholds Required For 5% And 1% Risk Of Ruin.',
          },
        ],
      },
    });
  }, [pageDesc]);

  return (
    <div style={{ minHeight: '100vh', background: '#070b14', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title={pageTitle}
        description={pageDesc}
        canonical={canonicalUrl}
        jsonLd={schema}
      />

      <main style={{ maxWidth: 1020, margin: '0 auto', padding: '40px 20px 80px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 18 }}>
          <Link href="/" style={{ color: '#38bdf8', textDecoration: 'none' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/tools/poker-odds-calculator" style={{ color: '#38bdf8', textDecoration: 'none' }}>Poker Tools</Link>
          {' / '}
          <span>Bankroll &amp; Risk Of Ruin Calculator</span>
        </nav>

        <h1 style={{ fontSize: 32, fontWeight: 800, color: '#f8fafc', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          Poker Bankroll Management &amp; Risk Of Ruin (RoR) Calculator
        </h1>

        <p style={{ fontSize: 17, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 22px 0' }}>
          Risk Of Ruin Measures The Mathematical Probability Of Depleting Your Entire Poker Bankroll Given Your True Winrate (BB/100), Standard Deviation (SD), And Total Buy-Ins. Use The Interactive Calculator Below To Compute Your Exact Downswing Survival Odds And Required Buy-In Buffer Across Cash Games, Pot-Limit Omaha, And Tournaments.
        </p>

        <CalculatorShareAndPresets
          toolTitle="Poker Bankroll And Risk Of Ruin Calculator"
          toolPath={canonicalPath}
          summaryText={`${stats.bi} Buy-Ins ($${stats.totalBankrollDollars}) At ${stats.wr} BB/100 (${stats.sd} SD): Risk Of Ruin = ${stats.rorPct}% | 1% Pro Threshold = ${stats.buyInsForOnePctRor} Buy-Ins`}
          presets={[
            { id: 'p_live_1_3', label: 'Live $1/$3 Grinder (8.0 BB/100, 70 SD, 25 Buy-Ins)', wr: 8, sd: 70, bi: 25, dollars: 300 },
            { id: 'p_online_6max', label: 'Online 6-Max Reg (4.5 BB/100, 85 SD, 40 Buy-Ins)', wr: 4.5, sd: 85, bi: 40, dollars: 200 },
            { id: 'p_plo4_deep', label: 'PLO4 Specialist (5.0 BB/100, 135 SD, 85 Buy-Ins)', wr: 5, sd: 135, bi: 85, dollars: 500 },
            { id: 'p_live_2_5', label: 'Live $2/$5 Pro (9.0 BB/100, 75 SD, 30 Buy-Ins)', wr: 9, sd: 75, bi: 30, dollars: 500 },
          ]}
          onSelectPreset={(p) => {
            setWinrate(p.wr);
            setStdDev(p.sd);
            setBuyIns(p.bi);
            setBuyInDollars(p.dollars);
          }}
        />

        {/* Interactive Calculator Grid */}
        <section style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: 20,
          marginBottom: 36,
        }}>
          <div style={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 0, padding: 24 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 16px 0' }}>
              1. Bankroll &amp; Variance Parameters
            </h2>

            <div style={{ marginBottom: 14 }}>
              <label htmlFor="wr-input" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                True Winrate (BB / 100 Hands)
              </label>
              <input
                id="wr-input"
                type="number"
                step="0.5"
                min={BANKROLL_LIMITS.winrate.min}
                value={winrate}
                onChange={(e) => setWinrate(Number(e.target.value))}
                style={{ width: '100%', padding: '10px 12px', background: '#070b14', border: '1px solid #334155', borderRadius: 0, color: '#f8fafc', fontSize: 16, fontWeight: 700 }}
              />
            </div>

            <div style={{ marginBottom: 14 }}>
              <label htmlFor="sd-input" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                Standard Deviation (BB / 100 Hands)
              </label>
              <input
                id="sd-input"
                type="number"
                min={BANKROLL_LIMITS.stdDev.min}
                max={BANKROLL_LIMITS.stdDev.max}
                value={stdDev}
                onChange={(e) => setStdDev(Number(e.target.value))}
                style={{ width: '100%', padding: '10px 12px', background: '#070b14', border: '1px solid #334155', borderRadius: 0, color: '#f8fafc', fontSize: 16, fontWeight: 700 }}
              />
            </div>

            <div style={{ marginBottom: 14 }}>
              <label htmlFor="bi-input" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                Current Bankroll (Number Of 100BB Buy-Ins)
              </label>
              <input
                id="bi-input"
                type="number"
                min={BANKROLL_LIMITS.buyIns.min}
                max="500"
                value={buyIns}
                onChange={(e) => setBuyIns(Number(e.target.value))}
                style={{ width: '100%', padding: '10px 12px', background: '#070b14', border: '1px solid #334155', borderRadius: 0, color: '#f8fafc', fontSize: 16, fontWeight: 700 }}
              />
            </div>

            <div>
              <label htmlFor="dollars-input" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                Single 100BB Buy-In Amount ($)
              </label>
              <input
                id="dollars-input"
                type="number"
                min="10"
                value={buyInDollars}
                onChange={(e) => setBuyInDollars(Number(e.target.value))}
                style={{ width: '100%', padding: '10px 12px', background: '#070b14', border: '1px solid #334155', borderRadius: 0, color: '#f8fafc', fontSize: 16, fontWeight: 700 }}
              />
            </div>
          </div>

          <div style={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 0, padding: 24 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 16px 0' }}>
              2. Risk Of Ruin &amp; Capital Output
            </h2>
            <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9, color: '#cbd5e1', fontSize: 15 }}>
              <li><strong>Total Bankroll Capital:</strong> <span style={{ color: '#38bdf8', fontWeight: 700 }}>${stats.totalBankrollDollars}</span> ({stats.bi} Buy-Ins)</li>
              <li><strong>Risk Of Ruin (RoR) At Fixed Stakes:</strong> <span style={{ color: '#34d399', fontWeight: 700 }}>{stats.rorPct}%</span></li>
              <li><strong>5% Risk Of Ruin Threshold:</strong> <span style={{ color: '#38bdf8', fontWeight: 700 }}>{stats.fivePctText}</span> (${stats.fivePctDollars})</li>
              <li><strong>1% Professional Bankroll Threshold:</strong> <span style={{ color: '#34d399', fontWeight: 700 }}>{stats.onePctText}</span> (${stats.onePctDollars})</li>
              <li><strong>Assumed Winrate &amp; Volatility:</strong> {stats.wr} BB/100 Winrate At {stats.sd} BB/100 Standard Deviation</li>
            </ul>
            <p style={{ margin: '14px 0 0 0', fontSize: 12, lineHeight: 1.6, color: '#94a3b8' }}>
              {BANKROLL_MODEL_NOTE}
            </p>
          </div>
        </section>

        <div style={{ marginBottom: 32 }}>
          <SmarterCalculatorSaveBar
            toolSlug="bankroll-calculator"
            toolName="Bankroll & Risk Of Ruin Calculator"
            eyebrow="Free Bankroll Cloud Sync"
            title="Save This Bankroll & Risk Of Ruin Plan Free"
            description="Keep Winrate, Standard Deviation & Buy-In Thresholds Synced With Your Free Bankroll Manager."
            ctaLabel="Save Bankroll Plan Free"
            summaryText={`${stats.bi} Buy-Ins ($${stats.totalBankrollDollars}) At ${stats.wr} BB/100 (${stats.sd} SD): Risk Of Ruin ${stats.rorPct}%, 1% Threshold ${stats.buyInsForOnePctRor} Buy-Ins`}
            redirectPath={canonicalPath}
          />
          <SmarterAccountUnlockGate
            variant="calculator-pro"
            context="tools-bankroll-calculator"
            redirectPath={canonicalPath}
          />
        </div>

        {/* Reference Table */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Standard Deviation &amp; Buy-In Requirements By Poker Format
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#0f172a', borderRadius: 0 }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                Buy-Ins Computed By The Risk Of Ruin Formula From The Winrate And Standard Deviation Shown In Each Row. Cash Games Only; Tournaments Are Not Modelled.
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#38bdf8', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Poker Format &amp; Structure</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Assumed Standard Deviation</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Assumed Winrate</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Buy-Ins For 1% Risk Of Ruin</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Buy-Ins For 5% Risk Of Ruin</th>
                </tr>
              </thead>
              <tbody>
                {VARIANCE_BENCHMARKS.map((row) => (
                  <tr key={row.format} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{row.format}</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{row.stdDev} BB/100</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{row.winrate.toFixed(1)} BB/100</td>
                    <td style={{ padding: '10px 14px', color: '#34d399', fontWeight: 700 }}>{row.buyInsForOnePct} Buy-Ins</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{row.buyInsForFivePct} Buy-Ins</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Link Navigation */}
        <section style={{ marginBottom: 32, padding: 20, background: '#0f172a', borderRadius: 0, border: '1px solid #1e293b' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Related Smarter.Poker Calculators &amp; Research Studies
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/hub/bankroll-manager" style={{ padding: '8px 14px', background: '#1f6feb', color: '#fff', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Open Full Bankroll &amp; Tax Tracker
            </Link>
            <Link href="/tools/pot-odds-calculator" style={{ padding: '8px 14px', background: '#1e293b', color: '#e2e8f0', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Pot Odds &amp; MDF Calculator
            </Link>
            <Link href="/tools/icm-calculator" style={{ padding: '8px 14px', background: '#1e293b', color: '#e2e8f0', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Tournament ICM Calculator
            </Link>
            <Link href="/research/pot-limit-omaha-plo4-plo5-plo6-equity-and-variance-study" style={{ padding: '8px 14px', background: '#1e293b', color: '#38bdf8', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Research: Equity Variance &amp; Bankroll Risk Of Ruin Study
            </Link>
            <Link href="/learn/risk-of-ruin" style={{ padding: '8px 14px', background: '#1e293b', color: '#38bdf8', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Lesson: Bankroll Management &amp; Risk Of Ruin
            </Link>
          </div>
        </section>

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Track Your Live Bankroll & Risk Of Ruin Free"
          description="Log Cash & Tournament Sessions In Bankroll Manager, Monitor Live Variance, And Unlock 107 Free GTO Games."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/bankroll-calculator&src=bankroll-calc"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/bankroll-calculator"
        />

        <FaqSection faqs={BANKROLL_CALCULATOR_FAQS} />

        <CitationBacklinkBox
          title="Poker Bankroll Management & Risk Of Ruin Calculator"
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel="Variance & RoR Engine"
          badgeValue="Brownian Risk Of Ruin Formula"
          summary="Interactive Poker Bankroll Risk Of Ruin And Required Buy-In Calculator From Winrate And Standard Deviation."
          slug="bankroll-calculator"
        />

        <AiPromptLauncher
          title="Poker Bankroll Management & Risk Of Ruin Calculator"
          canonicalUrl={canonicalUrl}
          markdownUrl={`${canonicalUrl}.md`}
        />
      </main>
    </div>
  );
}

export async function getServerSideProps({ req, res, query }) {
  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested =
    acceptHeader.includes('text/markdown') ||
    query?.format === 'md' ||
    req?.url?.includes('format=md');

  if (isMarkdownRequested) {
    const { renderBankrollCalculatorMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    // The page writes wr / sd / bi / dollars to the URL; the module also
    // accepts the older winrate / stdDev / buyIns names.
    const mdContent = renderBankrollCalculatorMarkdown(query || {});
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  setPublicSeoHtmlCache(res);
  const initial = solveBankroll(query || {});
  return {
    props: {
      initialWinrate: initial.winrate,
      initialStdDev: initial.stdDev,
      initialBuyIns: initial.buyIns,
      initialBuyInDollars: initial.buyInDollars,
    },
  };
}
