/**
 * BLIND VS BLIND (SB VS BB) EXPLORER (pages/tools/blind-vs-blind-calculator.js)
 *
 * Every number on this page is read from src/lib/poker/tools/blind-vs-blind-calculator.mjs.
 * Pot odds and minimum defence frequency are exact pot arithmetic. The 13x13
 * chart is an approximate hand-score rule of thumb and is labelled so; it is
 * never called solver, GTO or equilibrium. No formula lives in this file.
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
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  BVB_CHART_LABEL,
  BVB_CHART_RULE,
  BVB_METHOD_LINE,
  BVB_NOT_MODELLED_LINE,
  BVB_REFERENCE_NODES,
  bvbChartLine,
  bvbPotOddsRows,
  bvbReferenceRows,
  normalizeBvbAction,
  normalizeBvbSizing,
  normalizeBvbStack,
  solveBlindVsBlind,
} from '../../src/lib/poker/tools/blind-vs-blind-calculator.mjs';

// Presets, the reference table and the pot-odds table are generated from the module. Never typed in.
const BVB_PRESET_IDS = ['bvb_100bb_sb_3bb_rfi', 'bvb_100bb_sb_mixed_limp', 'bvb_50bb_bb_defend_vs_3bb', 'bvb_25bb_bb_iso_vs_limp'];
const BVB_PRESETS = BVB_REFERENCE_NODES.map((node, i) => ({
  id: BVB_PRESET_IDS[i],
  label: bvbChartLine(node),
  bb: node.stackBb,
  action: node.action,
  sizing: node.sizing,
}));
const BVB_REFERENCE_ROWS = bvbReferenceRows();
const BVB_POT_ODDS_ROWS = bvbPotOddsRows([2.0, 2.5, 3.0, 3.5, 4.0]);
const ODDS_2 = BVB_POT_ODDS_ROWS[0];
const ODDS_3 = BVB_POT_ODDS_ROWS[2];
const ODDS_35 = BVB_POT_ODDS_ROWS[3];

const BVB_FAQS = [
  {
    question: 'Why Do Players Open Larger From The Small Blind Than From Other Seats?',
    answer:
      `The Small Blind Plays Every Later Street Out Of Position Against A Player Who Already Has One Big Blind In The Pot. A Bigger Open Gives The Big Blind A Worse Price: ${ODDS_2.bbPotOddsRatio.toFixed(1)} To 1 Against A 2.0 BB Open, ${ODDS_3.bbPotOddsRatio.toFixed(1)} To 1 Against 3.0 BB, And ${ODDS_35.bbPotOddsRatio.toFixed(1)} To 1 Against 3.5 BB (No Ante).`,
  },
  {
    question: 'How Is Minimum Defence Frequency Worked Out Blind Versus Blind?',
    answer:
      `The Small Blind Risks The Open Size Minus The Half Big Blind Already Posted To Win The 1.5 Big Blinds In The Pot. Minimum Defence Frequency Is Pot Divided By Pot Plus Risk, Which Is 1.5 Divided By The Open Size Plus 1. Against A 3.0 BB Open That Is ${ODDS_3.bbMdfPct.toFixed(1)}%.`,
  },
  {
    question: 'Is The Hand Chart On This Page A Solver Output?',
    answer:
      'No. The Chart Ranks Hands By A Simple Score And Cuts The List At Fixed Thresholds. It Is A Rule Of Thumb For Which Hands Sit Near The Top Of Each Range. It Does Not Model Rake, Antes, Mixed Frequencies Or Postflop Play, So Use It As A Starting Point And Not As A Solved Strategy.',
  },
];

export default function BlindVsBlindCalculatorPage({
  initialBb = 100,
  initialAction = 'SB_RFI',
  initialSizing = 3.0,
}) {
  const router = useRouter();
  const [bb, setBb] = useState(initialBb);
  const [action, setAction] = useState(initialAction);
  const [sizing, setSizing] = useState(initialSizing);
  const [activePresetId, setActivePresetId] = useState('bvb_100bb_sb_3bb_rfi');

  useSolvedSpotUrlSync(
    { bb, action, sizing },
    {
      bb: (v) => setBb(normalizeBvbStack(v, 100)),
      // The action in the address bar is restored here. It accepts this page's spelling and the Markdown route's.
      action: (v) => setAction(normalizeBvbAction(v, new URLSearchParams(window.location.search).get('sizing'))),
      sizing: (v) => setSizing(normalizeBvbSizing(v, 3.0)),
    }
  );

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setBb(preset.bb);
    setAction(preset.action);
    setSizing(preset.sizing);
  };

  const metrics = useMemo(() => {
    const solved = solveBlindVsBlind({ stackBb: bb, action, sizing });
    return {
      ...solved,
      safeBb: solved.stackBb,
      safeAction: solved.action,
      safeSizing: solved.sizing.toFixed(1),
      raisePctText: solved.raisePct.toFixed(1),
      passivePctText: solved.passivePct.toFixed(1),
      continuePctText: solved.continuePct.toFixed(1),
      bbReqEqPct: solved.bbRequiredEquityPct.toFixed(1),
      bbMdfPctText: solved.bbMdfPct.toFixed(1),
    };
  }, [bb, action, sizing]);

  const canonicalPath = '/tools/blind-vs-blind-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Blind Vs Blind SB BB Explorer';
  const pageDesc =
    'Blind Vs Blind (SB Vs BB) Explorer: Exact Big Blind Pot Odds And Minimum Defence Frequency By Open Size, Plus An Approximate 13x13 Hand Chart For 100BB, 50BB And 25BB.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: pageTitle,
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Blind-Vs-Blind SB Vs BB Preflop Chart',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Blind Vs Blind SB BB Explorer', canonicalPath],
      ],
      faqs: BVB_FAQS,
      howTo: {
        name: 'How To Study Blind-Vs-Blind (SB Vs BB) Preflop Ranges',
        description: pageDesc,
        steps: [
          {
            name: 'Select Stack Depth (100 BB, 50 BB, Or 25 BB)',
            text: 'Choose Between Deep-Stack Cash Game And Mid/Short-Stack Tournament Blind-Vs-Blind Regimes.',
          },
          {
            name: 'Pick SB Open-Raise, SB Mixed Limp, BB Defense, Or BB Iso-Raise Node',
            text: 'Toggle Between Small Blind First-In Strategy And Big Blind Counter-Defense In Position.',
          },
          {
            name: 'Adjust Open-Raise Sizing And Inspect The 13x13 Range Matrix',
            text: 'See How 2.5 BB, 3.0 BB, And 3.5 BB Sizings Shift BB Pot Odds, MDF, And Continuing Combos.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const summaryText = `Blind-Vs-Blind ${bvbChartLine({ stackBb: bb, action, sizing })} (Approximate Chart) | BB Needs ${metrics.bbReqEqPct}% Equity, MDF ${metrics.bbMdfPctText}%`;
  const isEmbed = router.query?.embed === 'true';

  return (
    <div style={{ minHeight: isEmbed ? 'auto' : '100vh', background: '#020608', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title={pageTitle}
        description={pageDesc}
        canonical={canonicalUrl}
        jsonLd={schema}
      />

      <main style={{ maxWidth: 1060, margin: '0 auto', padding: isEmbed ? '16px 14px 24px' : '40px 20px 80px' }}>
        {!isEmbed && (
          <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 18 }}>
            <Link href="/" style={{ color: '#25c8ff', textDecoration: 'none' }}>Smarter.Poker</Link>
            {' / '}
            <Link href="/tools" style={{ color: '#25c8ff', textDecoration: 'none' }}>Poker Tools</Link>
            {' / '}
            <span>Blind Vs Blind SB BB Explorer</span>
          </nav>
        )}

        <h1 style={{ fontSize: isEmbed ? 22 : 32, fontWeight: 800, color: '#f8fafc', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          Blind-Vs-Blind (SB Vs BB) Pot Odds, MDF &amp; Hand Chart Explorer
        </h1>

        {!isEmbed && (
          <>
            <p style={{ fontSize: 16, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 24px 0' }}>
              <strong>Direct Answer:</strong> Facing A Small Blind Open To <strong>3.0 BB</strong> With No Ante, The Big Blind Calls 2.0 BB Into A 6.0 BB Pot And Needs <strong>{ODDS_3.bbRequiredEquityPct.toFixed(1)}% Equity</strong>; The Minimum Defence Frequency Is <strong>{ODDS_3.bbMdfPct.toFixed(1)}%</strong> (1.5 Divided By 4.0). The Hand Chart Below Is An Approximate Rule Of Thumb, Not A Solver Output.
            </p>

            <CalculatorShareAndPresets
              toolTitle="Blind Vs Blind SB BB Explorer"
              toolPath={canonicalPath}
              summaryText={summaryText}
              presets={BVB_PRESETS}
              onSelectPreset={handleSelectPreset}
              activePresetId={activePresetId}
            />
          </>
        )}

        <section
          aria-label="Interactive Blind-Vs-Blind 13x13 Matrix Explorer"
          style={{
            background: '#101a20',
            border: '1px solid #1e293b',
            borderRadius: '2px',
            padding: 24,
            marginBottom: 36,
          }}
        >
          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#25c8ff', margin: '0 0 18px 0' }}>
            Configure Stack Depth, BvB Decision Node &amp; Open-Raise Sizing
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14, marginBottom: 22 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Effective Stack Depth
                <select
                  value={bb}
                  onChange={(e) => setBb(normalizeBvbStack(e.target.value, 100))}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#25c8ff',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                >
                  <option value={100}>100 BB Deep Cash / MTT</option>
                  <option value={50}>50 BB Mid-Stage MTT</option>
                  <option value={25}>25 BB Short-Stack BvB</option>
                </select>
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Blind-Vs-Blind Decision Node
                <select
                  value={action}
                  onChange={(e) => setAction(e.target.value)}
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
                >
                  <option value="SB_RFI">SB Raise-Or-Fold (Pure Open)</option>
                  <option value="SB_MIXED_LIMP">SB Mixed Limp + Open-Raise</option>
                  <option value="BB_DEFEND">BB Defense Vs SB Open-Raise</option>
                  <option value="BB_ISO_VS_LIMP">BB Iso-Raise &amp; Check Vs SB Limp</option>
                </select>
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                SB Open / BB Iso Sizing (BB)
                <input
                  type="number"
                  min="2.0"
                  max="5.0"
                  step="0.5"
                  value={sizing}
                  onChange={(e) => setSizing(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#38bdf8',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))', gap: 14, marginBottom: 20 }}>
            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #25c8ff' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                {metrics.raiseWord} Share (Approximate Chart)
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#25c8ff', marginTop: 4 }}>
                {metrics.raisePctText}% ({metrics.raiseCombos} Combos)
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Blue Cells In 13x13 Chart Below
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #34d399' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                {metrics.hasPassive ? `${metrics.passiveWord} Share (Approximate Chart)` : 'Fold Share (Approximate Chart)'}
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#34d399', marginTop: 4 }}>
                {metrics.hasPassive ? `${metrics.passivePctText}% (${metrics.passiveCombos} Combos)` : `${metrics.foldPct.toFixed(1)}%`}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                {metrics.safeAction === 'BB_ISO_VS_LIMP' ? 'The Big Blind Checks For Free With The Rest' : `Total Played: ${metrics.continuePctText}%`}
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #38bdf8' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                BB Pot Odds &amp; MDF Vs {metrics.safeSizing} BB Open (Exact)
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#38bdf8', marginTop: 4 }}>
                {metrics.bbReqEqPct}% Eq • {metrics.bbMdfPctText}% MDF
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                BB Calls {(metrics.sizing - 1).toFixed(1)} BB Into {(metrics.sizing * 2).toFixed(1)} BB; MDF = 1.5 / ({metrics.safeSizing} + 1)
              </div>
            </div>
          </div>

          <p data-testid="bvb-chart-label" style={{ fontSize: 13, fontWeight: 700, color: '#38bdf8', margin: '0 0 6px 0' }}>
            {BVB_CHART_LABEL}
          </p>
          <p data-testid="bvb-method-line" style={{ fontSize: 12, lineHeight: 1.6, color: '#94a3b8', margin: '0 0 14px 0' }}>
            {BVB_METHOD_LINE} {BVB_CHART_RULE} {BVB_NOT_MODELLED_LINE}
          </p>

          <div style={{ overflowX: 'auto' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(13, minmax(46px, 1fr))', gap: 3, minWidth: 620 }}>
              {metrics.grid.map((cell) => {
                const bg =
                  cell.cellType === 'RAISE'
                    ? 'rgba(37, 200, 255, 0.24)'
                    : cell.cellType === 'LIMP_CALL' || cell.cellType === 'CHECK'
                    ? 'rgba(52, 211, 153, 0.20)'
                    : '#020608';
                const borderCol =
                  cell.cellType === 'RAISE'
                    ? '#25c8ff'
                    : cell.cellType === 'LIMP_CALL' || cell.cellType === 'CHECK'
                    ? '#34d399'
                    : '#1e293b';
                return (
                  <div
                    key={cell.label}
                    style={{
                      background: bg,
                      border: `1px solid ${borderCol}`,
                      borderRadius: 2,
                      padding: '6px 3px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 11.5, fontWeight: 800, color: '#f8fafc' }}>{cell.label}</div>
                    <div style={{ fontSize: 9, color: '#cbd5e1' }}>
                      {cell.cellType === 'RAISE' ? 'Raise' : cell.cellType === 'CHECK' ? 'Check' : cell.cellType === 'LIMP_CALL' ? metrics.passiveWord : 'Fold'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {!isEmbed && (
          <div style={{ marginBottom: 32 }}>
            <SmarterCalculatorSaveBar
              toolSlug="blind-vs-blind-calculator"
              toolName="Blind Vs Blind SB BB Explorer"
              eyebrow="Free SB Vs BB Cloud Sync"
              title="Save This Blind Vs Blind Strategy Spot Free"
              description="Sync SB Limp, Open-Raise & BB Defense Ranges Across Stack Depths In Your Free Cloud Library."
              ctaLabel="Save SB Vs BB Spot Free"
              summaryText={summaryText}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-blind-vs-blind-calculator"
              redirectPath={canonicalPath}
            />
          </div>
        )}

        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Big Blind Pot Odds &amp; Minimum Defence Frequency By Open Size (Exact, No Ante)
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                Required Equity = (Size - 1) / (2 × Size). Minimum Defence Frequency = 1.5 / (Size + 1).
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#25c8ff', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Small Blind Open</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Big Blind Pot Odds</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Equity Needed To Call</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Minimum Defence Frequency</th>
                </tr>
              </thead>
              <tbody>
                {BVB_POT_ODDS_ROWS.map((row) => (
                  <tr key={row.sizing} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{row.sizing.toFixed(1)} BB</td>
                    <td style={{ padding: '10px 14px', color: '#25c8ff', fontWeight: 700 }}>{row.bbPotOddsRatio.toFixed(2)} : 1</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{row.bbRequiredEquityPct.toFixed(1)}%</td>
                    <td style={{ padding: '10px 14px', color: '#34d399', fontWeight: 700 }}>{row.bbMdfPct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Approximate Hand Chart Shares For The Four Preset Nodes
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                Rule Of Thumb, Not A Solver Output. The Same Figures The Chart Above Shows For Each Preset.
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#25c8ff', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Node</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Size</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Raise Share</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Limp / Call / Check Share</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Fold Share</th>
                </tr>
              </thead>
              <tbody>
                {BVB_REFERENCE_ROWS.map((row) => (
                  <tr key={`${row.stackBb}-${row.action}`} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{row.stackBb} BB {row.actionLabel}</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{row.sizing.toFixed(1)} BB</td>
                    <td style={{ padding: '10px 14px', color: '#25c8ff', fontWeight: 700 }}>{row.raiseWord} {row.raisePct.toFixed(1)}%</td>
                    <td style={{ padding: '10px 14px', color: '#34d399', fontWeight: 700 }}>{row.hasPassive ? `${row.passiveWord} ${row.passivePct.toFixed(1)}%` : 'None'}</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{row.foldPct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section style={{ marginBottom: 32, padding: 20, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Related Smarter.Poker Preflop &amp; Short-Stack Calculators
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/tools/preflop-ranges" style={{ padding: '8px 14px', background: '#25c8ff', color: '#020608', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              6-Max 13x13 Preflop Ranges
            </Link>
            <Link href="/tools/heads-up-push-fold-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#38bdf8', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Heads-Up Push/Fold Nash Chart
            </Link>
            <Link href="/tools/3bet-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              3-Bet &amp; 4-Bet Sizing Calculator
            </Link>
            <Link href="/tools" style={{ padding: '8px 14px', background: '#020608', color: '#34d399', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Explore All 52 Free Poker Calculators
            </Link>
          </div>
        </section>

        {!isEmbed && (
          <>
            <SmarterConversionCta
              compact
              eyebrow="Free Smarter.Poker Account"
              title="Save Blind-Vs-Blind Ranges & Drill SB Vs BB Free"
              description="Bookmark Limp, Open-Raise, And 3-Bet Defense Matrices And Practice 107 Free GTO Training Games."
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/blind-vs-blind-calculator&src=bvb-calc"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/blind-vs-blind-calculator"
            />

            <FaqSection faqs={BVB_FAQS} />

            <HubPageSummary page="poker-tools" path={canonicalPath} />

            <CitationBacklinkBox
              title="Blind Vs Blind SB BB Explorer"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="Blind-Vs-Blind Explorer"
              badgeValue="Pot Odds, MDF & Approximate Chart"
              summary="Blind-Vs-Blind Explorer: Exact Big Blind Pot Odds And Minimum Defence Frequency, Plus An Approximate 13x13 Hand Chart."
              slug="blind-vs-blind-calculator"
            />

            <AiPromptLauncher
              title="Blind Vs Blind SB BB Explorer"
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
    const { renderHubToolMarkdown } = await import('../api/hub-tool-markdown');
    const md = renderHubToolMarkdown('/tools/blind-vs-blind-calculator', query);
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
      initialBb: normalizeBvbStack(query?.bb ?? query?.stack, 100),
      initialAction: normalizeBvbAction(query?.action, query?.sizing),
      initialSizing: normalizeBvbSizing(query?.sizing, normalizeBvbAction(query?.action, query?.sizing) === 'SB_MIXED_LIMP' ? 3.5 : 3.0),
    },
  };
}
