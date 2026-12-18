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
import ToolPageShell from '../../src/components/tools/ToolPageShell';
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
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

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
  const isEmbed = isEmbedQuery(router.query?.embed);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> In Heads-Up Push Or Fold At <strong>10 Big Blinds With No Ante</strong>, The Nash Equilibrium Has The Small Blind Pushing <strong>{HU_TEN_BB.pushPct.toFixed(1)}% Of All Starting Hands ({HU_TEN_BB.pushCombos} Combos)</strong> And The Big Blind Calling <strong>{HU_TEN_BB.callPct.toFixed(1)}% ({HU_TEN_BB.callCombos} Combos)</strong>. Limps And Small Raises Are Not Part Of This Game.
    </p>
  );
  const actionWord = metrics.safeRole === 'BB_CALL' ? 'Call' : 'Push';

  return (
    <>
      <SEOHead
        title={pageTitle}
        description={pageDesc}
        canonical={canonicalUrl}
        jsonLd={schema}
      />

      <ToolPageShell
        slug="heads-up-push-fold-calculator"
        crumb="Heads-Up Push Fold Nash Chart"
        heading="Heads-Up Push Or Fold Nash Equilibrium Chart (1 To 20 BB)"
        helpAnswer={directAnswer}
        faqs={HU_PUSH_FOLD_FAQS}
        intro={isEmbed ? null : directAnswer}
        embed={isEmbed}
      >
        {!isEmbed && (
          <CalculatorShareAndPresets
            toolTitle="Heads-Up Push Fold Nash Chart"
            toolPath={canonicalPath}
            summaryText={summaryText}
            presets={HU_PRESETS}
            onSelectPreset={handleSelectPreset}
            activePresetId={activePresetId}
          />
        )}

        <section
          aria-label="Interactive Heads-Up Push/Fold Nash Matrix"
          className="sd-panel sd-tool-panel"
        >
          <h2 className="sd-section-title">
            Configure Heads-Up Stack Depth (1-20 BB), Role &amp; Ante
          </h2>

          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Effective Stack Depth (1 To 20 BB)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="numeric"
                min="1"
                max="20"
                step="1"
                value={bb}
                onChange={(e) => setBb(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Heads-Up Decision Role</span>
              <select
                className="sd-select"
                value={role}
                onChange={(e) => setRole(e.target.value)}
              >
                <option value="SB_PUSH">Small Blind Push Range</option>
                <option value="BB_CALL">Big Blind Call Vs SB All-In</option>
              </select>
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Ante</span>
              <select
                className="sd-select"
                value={ante}
                onChange={(e) => setAnte(normalizeAnte(e.target.value, 'none'))}
              >
                <option value="none">No Ante</option>
                <option value="bba">Big Blind Ante (1 BB Dead)</option>
              </select>
            </label>
          </div>

          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">
                Nash {metrics.safeRole === 'BB_CALL' ? 'Calling' : 'Push'} Frequency
              </span>
              <span className="sd-metric-value sd-emphasis">
                {metrics.actionPctText}<span className="sd-metric-unit">%</span>
                <span className="sd-metric-unit">({metrics.actionCombos} Combos)</span>
              </span>
              <span className="sd-metric-note">
                Out Of 1,326 Total Starting Combinations
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">
                {metrics.safeRole === 'BB_CALL' ? 'Small Blind Push Frequency' : 'Big Blind Call Frequency'}
              </span>
              <span className="sd-metric-value">
                {metrics.safeRole === 'BB_CALL' ? metrics.pushPctText : metrics.callPctText}<span className="sd-metric-unit">%</span>
              </span>
              <span className="sd-metric-note">
                The Other Side Of The Same Equilibrium
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">
                Dead Money Before The Push
              </span>
              <span className="sd-metric-value">
                {metrics.deadPotBbText}<span className="sd-metric-unit">BB</span>
              </span>
              <span className="sd-metric-note">
                0.5 BB + 1.0 BB Blinds{metrics.deadAnteBb > 0 ? ' + 1.0 BB Ante' : ''}
              </span>
            </div>
          </div>

          <p data-testid="hu-range-readout" className="sd-tool-readout">
            <strong>{metrics.safeRole === 'BB_CALL' ? 'Big Blind Calls' : 'Small Blind Pushes'}:</strong> {metrics.actionRange}
          </p>
          <p data-testid="hu-method-line" className="sd-tool-note">
            {HEADS_UP_METHOD_LINE} {HEADS_UP_NOT_MODELLED_LINE}
          </p>

          <div className="sd-hand-legend" aria-hidden="true">
            <span><i className="is-active" /> {actionWord}</span>
            <span><i /> Fold</span>
          </div>
          <div className="sd-hand-grid-frame">
            <div className="sd-hand-grid" role="list" aria-label={`13x13 Heads-Up ${actionWord} Or Fold Grid`}>
              {metrics.grid.map((cell) => (
                <div
                  key={cell.label}
                  role="listitem"
                  className={'sd-hand-cell' + (cell.active ? ' is-active' : '')}
                >
                  <span className="sd-hand-label">{cell.label}</span>
                  <span className="sd-hand-action">
                    {cell.active ? actionWord : 'Fold'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {!isEmbed && (
          <>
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
          </>
        )}

        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Heads-Up Push Or Fold Nash Frequencies By Stack Depth
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Read From The Same Nash Table As The Grid Above. Percent Of All 1,326 Starting Combinations.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Effective Stack</th>
                  <th scope="col">Small Blind Push (No Ante)</th>
                  <th scope="col">Big Blind Call (No Ante)</th>
                  <th scope="col">Small Blind Push (Big Blind Ante)</th>
                  <th scope="col">Big Blind Call (Big Blind Ante)</th>
                </tr>
              </thead>
              <tbody>
                {HU_REFERENCE_NO_ANTE.map((row, i) => (
                  <tr key={row.stackBb}>
                    <td className="sd-cell-head" data-label="Effective Stack">{row.stackBb} BB</td>
                    <td className="sd-cell-emphasis" data-label="Small Blind Push (No Ante)">{row.pushPct.toFixed(1)}%</td>
                    <td className="sd-cell-value" data-label="Big Blind Call (No Ante)">{row.callPct.toFixed(1)}%</td>
                    <td className="sd-cell-emphasis" data-label="Small Blind Push (Big Blind Ante)">{HU_REFERENCE_BBA[i].pushPct.toFixed(1)}%</td>
                    <td className="sd-cell-value" data-label="Big Blind Call (Big Blind Ante)">{HU_REFERENCE_BBA[i].callPct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Short-Stack &amp; Preflop Calculators
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/push-fold-calculator" className="sd-button sd-primary">
              Push/Fold Chart By Seat
            </Link>
            <Link href="/tools/blind-vs-blind-calculator" className="sd-button">
              Blind Vs Blind SB/BB Explorer
            </Link>
            <Link href="/tools/m-ratio-calculator" className="sd-button">
              Harrington M-Ratio Calculator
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
