/**
 * HEADS-UP PUSH OR FOLD NASH CHART (pages/tools/heads-up-push-fold-calculator.js)
 *
 * Every number on this page is read from src/lib/poker/tools/heads-up-push-fold-calculator.mjs,
 * which reads the generated Nash table (scripts/tools/generate-heads-up-nash.mjs).
 * No formula and no typed-in result lives in this file.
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
  HEADS_UP_METHOD_LINE,
  HEADS_UP_NOT_MODELLED_LINE,
  headsUpReferenceRows,
  normalizeAnte,
  normalizeHeadsUpRole,
  normalizeStackBb,
  solveHeadsUpPushFold,
} from '../../src/lib/poker/tools/heads-up-push-fold-calculator.mjs';

const HU_PRESETS = [
  { id: 'hu_sb_10bb', label: '10 BB Small Blind Push (No Ante)', bb: 10, role: 'SB_PUSH', ante: 'none' },
  { id: 'hu_bb_10bb_call', label: '10 BB Big Blind Call Vs All-In (No Ante)', bb: 10, role: 'BB_CALL', ante: 'none' },
  { id: 'hu_sb_15bb_bba', label: '15 BB Small Blind Push (Big Blind Ante)', bb: 15, role: 'SB_PUSH', ante: 'bba' },
  { id: 'hu_sb_6bb_bba', label: '6 BB Small Blind Push (Big Blind Ante)', bb: 6, role: 'SB_PUSH', ante: 'bba' },
];

// Generated from the Nash table for the stacks shown. Never typed in.
const HU_REFERENCE_NO_ANTE = headsUpReferenceRows([3, 5, 8, 10, 12, 15, 20], 'none');
const HU_REFERENCE_BBA = headsUpReferenceRows([3, 5, 8, 10, 12, 15, 20], 'bba');
const HU_TEN_BB = solveHeadsUpPushFold({ stackBb: 10, ante: 'none' });

const HU_PUSH_FOLD_FAQS = [
  {
    question: 'Why Can You Push So Much Wider Heads-Up Than From The Button At A Full Table?',
    answer:
      `Heads-Up The Small Blind Has Already Posted Half A Big Blind And Has Only One Hand To Get Through. In The Push Or Fold Game At 10 Big Blinds With No Ante, The Nash Equilibrium Has The Small Blind Pushing ${HU_TEN_BB.pushPct.toFixed(1)}% Of Hands And The Big Blind Calling ${HU_TEN_BB.callPct.toFixed(1)}%.`,
  },
  {
    question: 'Is Pushing Or Folding The Best Strategy At Every Stack Depth?',
    answer:
      'No. This Chart Solves The Game In Which The Small Blind May Only Push All In Or Fold. At Short Stacks That Is Close To Best Play. As Stacks Grow Toward 15 To 20 Big Blinds, Limps And Small Raises Become Part Of Good Strategy, And Those Lines Are Not Modelled Here.',
  },
  {
    question: 'How Does A Big Blind Ante Change The Ranges?',
    answer:
      'A Big Blind Ante Adds One Big Blind Of Dead Money, Raising The Pot Before The Push From 1.5 To 2.5 Big Blinds. Both Ranges Widen: The Small Blind Wins More When The Push Gets Through, And The Big Blind Is Laid A Better Price To Call. Switch The Ante Control To See Both Equilibria Side By Side In The Table Below.',
  },
];

export default function HeadsUpPushFoldCalculatorPage({
  initialBb = 10,
  initialRole = 'SB_PUSH',
  initialAnte = 'none',
}) {
  const router = useRouter();
  const [bb, setBb] = useState(initialBb);
  const [role, setRole] = useState(initialRole);
  const [ante, setAnte] = useState(normalizeAnte(initialAnte, 'none'));
  const [activePresetId, setActivePresetId] = useState('hu_sb_10bb');

  useSolvedSpotUrlSync(
    { bb, role, ante },
    {
      bb: (v) => setBb(normalizeStackBb(v, 10)),
      role: (v) => setRole(normalizeHeadsUpRole(v)),
      ante: (v) => setAnte(normalizeAnte(v, 'none')),
    }
  );

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setBb(preset.bb);
    setRole(preset.role);
    setAnte(preset.ante);
  };

  const metrics = useMemo(() => {
    const solved = solveHeadsUpPushFold({ stackBb: bb, role, ante });
    return {
      ...solved,
      safeBb: String(solved.stackBb),
      safeRole: solved.role,
      actionPctText: solved.actionPct.toFixed(1),
      pushPctText: solved.pushPct.toFixed(1),
      callPctText: solved.callPct.toFixed(1),
      deadPotBbText: solved.deadPotBb.toFixed(1),
    };
  }, [bb, role, ante]);

  const canonicalPath = '/tools/heads-up-push-fold-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Heads-Up Push Fold Nash Chart';
  const pageDesc =
    'Heads-Up Push Or Fold Nash Equilibrium For 1 To 20 Big Blinds, With And Without A Big Blind Ante: Small Blind Push And Big Blind Call Ranges On A 13x13 Grid.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: pageTitle,
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Heads-Up Push Or Fold Nash Equilibrium 13x13 Chart',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Heads-Up Push Fold Nash Chart', canonicalPath],
      ],
      faqs: HU_PUSH_FOLD_FAQS,
      howTo: {
        name: 'How To Use The Heads-Up 1 To 20 BB Push Or Fold Nash Chart',
        description: pageDesc,
        steps: [
          {
            name: 'Select Effective Stack Depth From 1 BB To 20 BB',
            text: 'Set The Effective Stack In Whole Big Blinds, Counting The Blind Already Posted.',
          },
          {
            name: 'Choose Small Blind Push Or Big Blind Call, And The Ante',
            text: 'Toggle Between The Small Blind Pushing Range And The Big Blind Calling Range, With No Ante Or A Big Blind Ante.',
          },
          {
            name: 'Read The 13x13 Nash Push And Call Grid',
            text: 'Highlighted Hands Are In The Equilibrium Range. The Percentage Is The Share Of All 1,326 Starting Combinations.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const summaryText = `Heads-Up ${metrics.safeBb} BB (${metrics.roleLabel}, ${metrics.anteLabel}): Push Or Fold Nash ${metrics.safeRole === 'BB_CALL' ? 'Call' : 'Push'} Frequency = ${metrics.actionPctText}% (${metrics.actionCombos} Combos)`;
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
            <span>Heads-Up Push Fold Nash Chart</span>
          </nav>
        )}

        <h1 style={{ fontSize: isEmbed ? 22 : 32, fontWeight: 800, color: '#f8fafc', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          Heads-Up Push Or Fold Nash Equilibrium Chart (1 To 20 BB)
        </h1>

        {!isEmbed && (
          <>
            <p style={{ fontSize: 16, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 24px 0' }}>
              <strong>Direct Answer:</strong> In Heads-Up Push Or Fold At <strong>10 Big Blinds With No Ante</strong>, The Nash Equilibrium Has The Small Blind Pushing <strong>{HU_TEN_BB.pushPct.toFixed(1)}% Of All Starting Hands ({HU_TEN_BB.pushCombos} Combos)</strong> And The Big Blind Calling <strong>{HU_TEN_BB.callPct.toFixed(1)}% ({HU_TEN_BB.callCombos} Combos)</strong>. Limps And Small Raises Are Not Part Of This Game.
            </p>

            <CalculatorShareAndPresets
              toolTitle="Heads-Up Push Fold Nash Chart"
              toolPath={canonicalPath}
              summaryText={summaryText}
              presets={HU_PRESETS}
              onSelectPreset={handleSelectPreset}
              activePresetId={activePresetId}
            />
          </>
        )}

        <section
          aria-label="Interactive Heads-Up Push/Fold Nash Matrix"
          style={{
            background: '#101a20',
            border: '1px solid #1e293b',
            borderRadius: '2px',
            padding: 24,
            marginBottom: 36,
          }}
        >
          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#25c8ff', margin: '0 0 18px 0' }}>
            Configure Heads-Up Stack Depth (1-20 BB), Role &amp; Ante
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14, marginBottom: 22 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Effective Stack Depth (1 To 20 BB)
                <input
                  type="number"
                  min="1"
                  max="20"
                  step="1"
                  value={bb}
                  onChange={(e) => setBb(e.target.value)}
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
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Heads-Up Decision Role
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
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
                  <option value="SB_PUSH">Small Blind Push Range</option>
                  <option value="BB_CALL">Big Blind Call Vs SB All-In</option>
                </select>
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Ante
                <select
                  value={ante}
                  onChange={(e) => setAnte(normalizeAnte(e.target.value, 'none'))}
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
                >
                  <option value="none">No Ante</option>
                  <option value="bba">Big Blind Ante (1 BB Dead)</option>
                </select>
              </label>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))', gap: 14, marginBottom: 20 }}>
            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #34d399' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Nash {metrics.safeRole === 'BB_CALL' ? 'Calling' : 'Push'} Frequency
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#34d399', marginTop: 4 }}>
                {metrics.actionPctText}% ({metrics.actionCombos} Combos)
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Out Of 1,326 Total Starting Combinations
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #38bdf8' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                {metrics.safeRole === 'BB_CALL' ? 'Small Blind Push Frequency' : 'Big Blind Call Frequency'}
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#38bdf8', marginTop: 4 }}>
                {metrics.safeRole === 'BB_CALL' ? metrics.pushPctText : metrics.callPctText}%
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                The Other Side Of The Same Equilibrium
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #25c8ff' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Dead Money Before The Push
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: '#25c8ff', marginTop: 4 }}>
                {metrics.deadPotBbText} BB
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                0.5 BB + 1.0 BB Blinds{metrics.deadAnteBb > 0 ? ' + 1.0 BB Ante' : ''}
              </div>
            </div>
          </div>

          <p data-testid="hu-range-readout" style={{ fontSize: 13, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 8px 0' }}>
            <strong>{metrics.safeRole === 'BB_CALL' ? 'Big Blind Calls' : 'Small Blind Pushes'}:</strong> {metrics.actionRange}
          </p>
          <p data-testid="hu-method-line" style={{ fontSize: 12, lineHeight: 1.6, color: '#94a3b8', margin: '0 0 16px 0' }}>
            {HEADS_UP_METHOD_LINE} {HEADS_UP_NOT_MODELLED_LINE}
          </p>

          <div style={{ overflowX: 'auto' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(13, minmax(46px, 1fr))', gap: 3, minWidth: 620 }}>
              {metrics.grid.map((cell) => {
                const bg = cell.active ? 'rgba(52, 211, 153, 0.22)' : '#020608';
                const borderCol = cell.active ? '#34d399' : '#1e293b';
                return (
                  <div
                    key={cell.label}
                    style={{
                      background: bg,
                      border: `1px solid ${borderCol}`,
                      borderRadius: 2,
                      padding: '5px 3px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 11.5, fontWeight: 800, color: '#f8fafc' }}>{cell.label}</div>
                    <div style={{ fontSize: 9.5, color: '#94a3b8' }}>
                      {cell.active ? (metrics.safeRole === 'BB_CALL' ? 'Call' : 'Push') : 'Fold'}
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
              toolSlug="heads-up-push-fold-calculator"
              toolName="Heads-Up Push/Fold Nash Chart"
              eyebrow="Free Heads-Up Cloud Sync"
              title="Save This Heads-Up Nash Push/Fold Spot Free"
              description="Sync Heads-Up Push Ranges, Big Blind Calling Ranges & Short-Stack Endgame Charts Across Devices."
              ctaLabel="Save Heads-Up Spot Free"
              summaryText={summaryText}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-heads-up-push-fold-calculator"
              redirectPath={canonicalPath}
            />
          </div>
        )}

        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Heads-Up Push Or Fold Nash Frequencies By Stack Depth
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                Read From The Same Nash Table As The Grid Above. Percent Of All 1,326 Starting Combinations.
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#25c8ff', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Effective Stack</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Small Blind Push (No Ante)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Big Blind Call (No Ante)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Small Blind Push (Big Blind Ante)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Big Blind Call (Big Blind Ante)</th>
                </tr>
              </thead>
              <tbody>
                {HU_REFERENCE_NO_ANTE.map((row, i) => (
                  <tr key={row.stackBb} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{row.stackBb} BB</td>
                    <td style={{ padding: '10px 14px', color: '#34d399', fontWeight: 700 }}>{row.pushPct.toFixed(1)}%</td>
                    <td style={{ padding: '10px 14px', color: '#25c8ff', fontWeight: 700 }}>{row.callPct.toFixed(1)}%</td>
                    <td style={{ padding: '10px 14px', color: '#34d399', fontWeight: 700 }}>{HU_REFERENCE_BBA[i].pushPct.toFixed(1)}%</td>
                    <td style={{ padding: '10px 14px', color: '#25c8ff', fontWeight: 700 }}>{HU_REFERENCE_BBA[i].callPct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section style={{ marginBottom: 32, padding: 20, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Related Smarter.Poker Short-Stack &amp; Preflop Calculators
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/tools/push-fold-calculator" style={{ padding: '8px 14px', background: '#25c8ff', color: '#020608', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Push/Fold Chart By Seat
            </Link>
            <Link href="/tools/blind-vs-blind-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#38bdf8', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              Blind Vs Blind SB/BB Explorer
            </Link>
            <Link href="/tools/m-ratio-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Harrington M-Ratio Calculator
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
              title="Save Heads-Up Nash Ranges & Drill Short-Stack Spots Free"
              description="Bookmark 1 To 20 BB Heads-Up Push And Call Charts And Practice 107 Free GTO Training Games."
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/heads-up-push-fold-calculator&src=hu-push-fold"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/heads-up-push-fold-calculator"
            />

            <FaqSection faqs={HU_PUSH_FOLD_FAQS} />

            <HubPageSummary page="poker-tools" path={canonicalPath} />

            <CitationBacklinkBox
              title="Heads-Up Push Fold Nash Chart"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="Heads-Up Push Or Fold Nash"
              badgeValue="1 To 20 BB, Push And Call"
              summary="Heads-Up Push Or Fold Nash Equilibrium For 1 To 20 Big Blinds, Computed By Fictitious Play Over Exactly Enumerated Equity."
              slug="heads-up-push-fold-calculator"
            />

            <AiPromptLauncher
              title="Heads-Up Push Fold Nash Chart"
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
    const md = renderHubToolMarkdown('/tools/heads-up-push-fold-calculator', query);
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
      initialBb: normalizeStackBb(query?.bb ?? query?.stack, 10),
      initialRole: normalizeHeadsUpRole(query?.role),
      initialAnte: normalizeAnte(query?.ante, 'none'),
    },
  };
}
