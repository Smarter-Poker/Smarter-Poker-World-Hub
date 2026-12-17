/**
 * POKER PUSH/FOLD SHORT-STACK CHART CALCULATOR (/tools/push-fold-calculator)
 *
 * Every number on this page is read from src/lib/poker/tools/push-fold-calculator.mjs.
 * Small blind against big blind is the heads-up push or fold Nash equilibrium.
 * Every other seat is an approximate single-caller chart and is labelled so.
 * No formula and no typed-in result lives in this file.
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
  PUSH_FOLD_CHART_METHOD_LINE,
  PUSH_FOLD_NOT_MODELLED_LINE,
  PUSH_FOLD_POSITION_KEYS,
  PUSH_FOLD_SB_METHOD_LINE,
  normalizeAnte,
  normalizePushFoldPosition,
  normalizeStackBb,
  pushFoldReferenceTable,
  pushFoldSummaryText,
  solvePushFold,
} from '../../src/lib/poker/tools/push-fold-calculator.mjs';

// Both reference tables are generated from the module for the rows shown. Never typed in.
const REFERENCE_STACKS = [15, 12, 10, 8, 5];
const POSITION_SHOVE_TABLE = pushFoldReferenceTable(REFERENCE_STACKS, 'bba');
const TEN_BB_RANGES = PUSH_FOLD_POSITION_KEYS.map((position) => solvePushFold({ stackBb: 10, position, ante: 'bba' }));

const PUSH_FOLD_CALCULATOR_FAQS = [
  {
    question: 'When Should You Enter Push/Fold Mode In A Poker Tournament?',
    answer:
      'Players Typically Move To A Push Or Fold Strategy Below About 12 To 15 Big Blinds. At That Depth A Standard Open Raise Commits A Large Share Of The Stack And Leaves Little Room To Fold To A Re-Raise Or Play After The Flop.',
  },
  {
    question: 'How Does A Big Blind Ante Affect Push/Fold Ranges?',
    answer:
      'A Big Blind Ante Adds One Big Blind Of Dead Money, Raising The Pot Before The Push From 1.5 To 2.5 Big Blinds. Every Pushing Range Widens Because More Is Won When Everyone Folds. Switch The Ante Control Above To Compare The Two Structures For Any Seat And Stack.',
  },
  {
    question: 'Which Numbers Here Are Nash And Which Are Approximate?',
    answer:
      'Small Blind Against Big Blind Is A Two-Player Game, So That Seat Shows The Nash Equilibrium Of Heads-Up Push Or Fold. Every Other Seat Has Two Or More Players Left To Act. Those Seats Show An Approximate Chart From A Simplified Model In Which At Most One Player Calls. It Is A Study Aid, Not A Multi-Player Nash Solve.',
  },
  {
    question: 'Why Is Calling An All-In Tighter Than Pushing Yourself?',
    answer:
      'When You Push, You Win Either By Everyone Folding Or At Showdown. When You Call, You Can Only Win At Showdown, Against A Range That Chose To Put Its Stack In.',
  },
];

export default function PushFoldCalculatorPage({
  initialStackBb = 10,
  initialPosition = 'BTN',
  initialAnte = 'bba',
}) {
  const [stackBb, setStackBb] = useState(initialStackBb);
  const [position, setPosition] = useState(normalizePushFoldPosition(initialPosition));
  const [ante, setAnte] = useState(normalizeAnte(initialAnte, 'bba'));

  useSolvedSpotUrlSync(
    { stack: stackBb, pos: position, ante },
    {
      stack: (v) => setStackBb(normalizeStackBb(v, 10)),
      pos: (v) => setPosition(normalizePushFoldPosition(v)),
      ante: (v) => setAnte(normalizeAnte(v, 'bba')),
    }
  );

  const metrics = useMemo(() => {
    const solved = solvePushFold({ stackBb, position, ante });
    return {
      ...solved,
      safeBb: solved.stackBb,
      posKey: solved.position,
      posLabel: solved.positionLabel,
      shovePctText: solved.shovePct.toFixed(1),
      callPctText: solved.bbCallPct.toFixed(1),
      deadMoneyBbText: solved.deadMoneyBb.toFixed(2),
      riskRewardRatioText: solved.riskRewardRatio.toFixed(2),
      foldEquityNeededIfZeroEq: solved.zeroEquityFoldPct.toFixed(1),
      mRatioText: solved.mRatio.toFixed(2),
      summary: pushFoldSummaryText({ stackBb, position, ante }),
    };
  }, [stackBb, position, ante]);

  const canonicalPath = '/tools/push-fold-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Poker Push/Fold Short-Stack Chart Calculator';
  const pageDesc =
    'Short-Stack Push/Fold Ranges For 1 To 20 Big Blinds: Heads-Up Nash For Small Blind Vs Big Blind, An Approximate Chart For Every Other Seat, Plus Dead Money And M-Ratio.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker Short-Stack Push/Fold Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Tournament Push Fold Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools/poker-odds-calculator'],
        ['Push/Fold Short-Stack Calculator', canonicalPath],
      ],
      faqs: PUSH_FOLD_CALCULATOR_FAQS,
      howTo: {
        name: 'How To Read Short-Stack Push/Fold Ranges By Seat',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Effective Stack Size In Big Blinds (BB)',
            text: 'Input The Effective Short Stack Depth Between 2 BB And 25 BB To Compute Risk-To-Reward Ratios.',
          },
          {
            name: 'Select Table Position And Ante Structure',
            text: 'Choose Your Seat From Under The Gun (UTG) Through Small Blind (SB) And Set The Table Ante Percentage.',
          },
          {
            name: 'Review The Push And Call Ranges',
            text: 'Inspect The Recommended Open-Shove Percentage, Combo Count, M-Ratio, And Big Blind Calling Threshold.',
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
          <span>Push/Fold Short-Stack Calculator</span>
        </nav>

        <h1 style={{ fontSize: 32, fontWeight: 800, color: '#f8fafc', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          Poker Push/Fold Short-Stack Chart Calculator
        </h1>

        <p style={{ fontSize: 17, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 22px 0' }}>
          Short-Stack Push/Fold Strategy Covers Tournament Play Below About 15 Big Blinds. Enter Your Effective Stack, Seat, And Ante Structure To See The Pushing Range, The Big Blind Calling Range, And The Dead-Money Arithmetic. Small Blind Against Big Blind Is The Heads-Up Push Or Fold Nash Equilibrium. Every Other Seat Is An Approximate Chart From A Simplified Single-Caller Model, And Is Labelled That Way.
        </p>

        <CalculatorShareAndPresets
          toolTitle="Poker Push/Fold Short-Stack Chart Calculator"
          toolPath={canonicalPath}
          summaryText={metrics.summary}
          presets={[
            { id: 'p_10bb_btn', label: '10 BB Button Push With Big Blind Ante', stack: 10, pos: 'BTN', ante: 'bba' },
            { id: 'p_8bb_sb', label: '8 BB Small Blind Vs Big Blind (Heads-Up Nash)', stack: 8, pos: 'SB', ante: 'bba' },
            { id: 'p_12bb_co', label: '12 BB Cutoff Push With Big Blind Ante', stack: 12, pos: 'CO', ante: 'bba' },
            { id: 'p_6bb_utg', label: '6 BB Under The Gun Push With Big Blind Ante', stack: 6, pos: 'UTG', ante: 'bba' },
          ]}
          onSelectPreset={(p) => {
            setStackBb(p.stack);
            setPosition(p.pos);
            setAnte(p.ante);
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
              1. Short-Stack Spot Inputs (BB, Seat &amp; Antes)
            </h2>

            <div style={{ marginBottom: 16 }}>
              <label htmlFor="stack-bb-input" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                Effective Stack Depth (1 To 20 Big Blinds)
              </label>
              <input
                id="stack-bb-input"
                type="number"
                min="1"
                max="20"
                step="1"
                value={stackBb}
                onChange={(e) => setStackBb(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  background: '#070b14',
                  border: '1px solid #334155',
                  borderRadius: 0,
                  color: '#f8fafc',
                  fontSize: 16,
                  fontWeight: 700,
                }}
              />
            </div>

            <div style={{ marginBottom: 16 }}>
              <label htmlFor="position-select" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                Unopened Table Position
              </label>
              <select
                id="position-select"
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  background: '#070b14',
                  border: '1px solid #334155',
                  borderRadius: 0,
                  color: '#f8fafc',
                  fontSize: 16,
                  fontWeight: 700,
                }}
              >
                <option value="UTG">Under The Gun (UTG)</option>
                <option value="MP">Middle Position (MP)</option>
                <option value="HJ">Hijack (HJ)</option>
                <option value="CO">Cutoff (CO)</option>
                <option value="BTN">Button (BTN)</option>
                <option value="SB">Small Blind (SB Vs BB)</option>
              </select>
            </div>

            <div>
              <label htmlFor="ante-input" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                Ante Structure
              </label>
              <select
                id="ante-input"
                value={ante}
                onChange={(e) => setAnte(normalizeAnte(e.target.value, 'bba'))}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  background: '#070b14',
                  border: '1px solid #334155',
                  borderRadius: 0,
                  color: '#f8fafc',
                  fontSize: 16,
                  fontWeight: 700,
                }}
              >
                <option value="bba">Big Blind Ante (1 BB Dead)</option>
                <option value="none">No Ante</option>
              </select>
            </div>
          </div>

          <div style={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 0, padding: 24 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 16px 0' }}>
              2. Push/Fold Output ({metrics.safeBb} BB At {metrics.posKey})
            </h2>
            <p data-testid="push-fold-model-label" style={{ margin: '0 0 10px 0', fontSize: 13, fontWeight: 700, color: metrics.isNash ? '#34d399' : '#38bdf8' }}>
              {metrics.modelLabel}
            </p>
            <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9, color: '#cbd5e1', fontSize: 15 }}>
              <li><strong>{metrics.isNash ? 'Nash Push Frequency' : 'Approximate Push Frequency'}:</strong> <span style={{ color: '#34d399', fontWeight: 700 }}>{metrics.shovePctText}%</span> ({metrics.shoveCombos} Of 1,326 Combos)</li>
              <li><strong>{metrics.isNash ? 'Big Blind Nash Call Frequency' : 'Approximate Big Blind Call Frequency'}:</strong> <span style={{ color: '#38bdf8', fontWeight: 700 }}>{metrics.callPctText}%</span> ({metrics.playersBehind} {metrics.playersBehind === 1 ? 'Player' : 'Players'} Left To Act)</li>
              <li><strong>Dead Money In Pot Before The Push:</strong> <span style={{ color: '#38bdf8', fontWeight: 700 }}>{metrics.deadMoneyBbText} BB</span> (M-Ratio: {metrics.mRatioText})</li>
              <li><strong>Risk-To-Reward Ratio:</strong> {metrics.riskRewardRatioText} : 1 ({metrics.foldEquityNeededIfZeroEq}% Zero-Equity Fold Threshold)</li>
              <li><strong>{metrics.isNash ? 'Nash Push Range' : 'Approximate Push Range'}:</strong> <span style={{ color: '#f8fafc', fontWeight: 600 }}>{metrics.shoveRange}</span></li>
              <li><strong>{metrics.isNash ? 'Big Blind Nash Call Range' : 'Approximate Big Blind Call Range'}:</strong> <span style={{ color: '#f8fafc', fontWeight: 600 }}>{metrics.bbCallRange}</span></li>
            </ul>
            <p data-testid="push-fold-method-line" style={{ margin: '12px 0 0 0', fontSize: 12, lineHeight: 1.6, color: '#94a3b8' }}>
              {metrics.methodLine} {PUSH_FOLD_NOT_MODELLED_LINE}
            </p>
          </div>
        </section>

        <div style={{ marginBottom: 32 }}>
          <SmarterCalculatorSaveBar
            toolSlug="push-fold-calculator"
            toolName="Push/Fold Short-Stack Calculator"
            eyebrow="Free Push/Fold Cloud Sync"
            title="Save This Short-Stack Push/Fold Spot Free"
            description="Sync 1 To 20 BB Push Ranges, Calling Ranges & M-Ratios Across Phone & Desktop."
            ctaLabel="Save Push/Fold Spot Free"
            summaryText={metrics.summary}
            redirectPath={canonicalPath}
          />
          <SmarterAccountUnlockGate
            variant="calculator-pro"
            context="tools-push-fold-calculator"
            redirectPath={canonicalPath}
          />
        </div>

        {/* Reference Table 1: push frequency by seat and stack, generated from the module */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Push Percentages By Seat &amp; Stack Depth (Big Blind Ante)
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#0f172a', borderRadius: 0 }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                Small Blind Row: Heads-Up Push Or Fold Nash. All Other Rows: Approximate Single-Caller Chart, Not A Multi-Player Nash Solve.
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#38bdf8', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Seat</th>
                  {REFERENCE_STACKS.map((stack) => (
                    <th key={stack} scope="col" style={{ padding: '10px 14px' }}>{stack} BB Stack</th>
                  ))}
                  <th scope="col" style={{ padding: '10px 14px' }}>Model</th>
                </tr>
              </thead>
              <tbody>
                {POSITION_SHOVE_TABLE.map((row) => (
                  <tr key={row.position} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{row.positionLabel}</td>
                    {row.cells.map((cell) => (
                      <td key={cell.stackBb} style={{ padding: '10px 14px', color: cell.stackBb === 10 ? '#34d399' : '#cbd5e1', fontWeight: cell.stackBb === 10 ? 700 : 400 }}>{cell.shovePct.toFixed(1)}%</td>
                    ))}
                    <td style={{ padding: '10px 14px', color: '#94a3b8' }}>{row.modelLabel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Reference Table 2: the 10 BB ranges by seat, generated from the module */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            10 BB Push And Big Blind Call Ranges By Seat (Big Blind Ante)
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#0f172a', borderRadius: 0 }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                The Same Ranges The Calculator Above Shows At 10 Big Blinds
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#38bdf8', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Seat</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Model</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Push Range</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Big Blind Call Range</th>
                </tr>
              </thead>
              <tbody>
                {TEN_BB_RANGES.map((item) => (
                  <tr key={item.position} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{item.positionLabel}</td>
                    <td style={{ padding: '10px 14px', color: '#94a3b8' }}>{item.modelLabel}</td>
                    <td style={{ padding: '10px 14px', color: '#34d399' }}>{item.shovePct.toFixed(1)}%: {item.shoveRange}</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8' }}>{item.bbCallPct.toFixed(1)}%: {item.bbCallRange}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ margin: '10px 0 0 0', fontSize: 12, lineHeight: 1.6, color: '#94a3b8' }}>
            {PUSH_FOLD_SB_METHOD_LINE} {PUSH_FOLD_CHART_METHOD_LINE} {PUSH_FOLD_NOT_MODELLED_LINE}
          </p>
        </section>

        {/* Cross-Link Navigation */}
        <section style={{ marginBottom: 32, padding: 20, background: '#0f172a', borderRadius: 0, border: '1px solid #1e293b' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Related Smarter.Poker Calculators &amp; Strategy Guides
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/tools/poker-odds-calculator" style={{ padding: '8px 14px', background: '#1f6feb', color: '#fff', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Multiway Equity Calculator
            </Link>
            <Link href="/tools/icm-calculator" style={{ padding: '8px 14px', background: '#1e293b', color: '#e2e8f0', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Tournament ICM Calculator
            </Link>
            <Link href="/tools/pot-odds-calculator" style={{ padding: '8px 14px', background: '#1e293b', color: '#e2e8f0', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Pot Odds &amp; MDF Calculator
            </Link>
            <Link href="/tools/bankroll-calculator" style={{ padding: '8px 14px', background: '#1e293b', color: '#e2e8f0', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Bankroll &amp; Risk Of Ruin Calculator
            </Link>
            <Link href="/tools/preflop-ranges" style={{ padding: '8px 14px', background: '#1e293b', color: '#e2e8f0', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              13x13 GTO Preflop Ranges
            </Link>
            <Link href="/learn/hands" style={{ padding: '8px 14px', background: '#1e293b', color: '#38bdf8', borderRadius: 0, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              169 Starting Hand Guides
            </Link>
          </div>
        </section>

        <SmarterConversionCta
          eyebrow="Free Smarter.Poker Account"
          title="Save Your Push/Fold Spots & Drill Short-Stack ICM Free"
          description="Bookmark 1 To 20 BB Push/Fold Ranges, Drill Short-Stack Final Table Spots In 107 Free GTO Games, And Track Tournament Results."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/push-fold-calculator&src=push-fold"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/push-fold-calculator"
          highlights={['100% Free Forever', '107 GTO Drills', 'Short-Stack ICM']}
        />

        <FaqSection faqs={PUSH_FOLD_CALCULATOR_FAQS} />

        <CitationBacklinkBox
          title="Poker Push/Fold Short-Stack Chart Calculator"
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel="Push/Fold Chart"
          badgeValue="1 To 20 BB By Seat"
          summary="Short-Stack Push/Fold Ranges For 1 To 20 Big Blinds: Heads-Up Nash For Small Blind Vs Big Blind And An Approximate Single-Caller Chart For Every Other Seat."
          slug="push-fold-calculator"
        />

        <AiPromptLauncher
          title="Poker Push/Fold Short-Stack Chart Calculator"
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
    const { renderPushFoldCalculatorMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    // The page writes stack, pos and ante to the address bar; stackBb, position and antePct are the older names.
    const mdContent = renderPushFoldCalculatorMarkdown({
      stackBb: query?.stack ?? query?.stackBb ?? query?.bb,
      position: query?.pos ?? query?.position,
      ante: query?.ante ?? query?.antePct,
    });
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }

  setPublicSeoHtmlCache(res);
  return {
    props: {
      initialStackBb: normalizeStackBb(query?.stack ?? query?.stackBb ?? query?.bb, 10),
      initialPosition: normalizePushFoldPosition(query?.pos ?? query?.position),
      initialAnte: normalizeAnte(query?.ante ?? query?.antePct, 'bba'),
    },
  };
}
