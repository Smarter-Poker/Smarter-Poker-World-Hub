/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  TOURNAMENT M-RATIO, EFFECTIVE M & Q-RATIO SURVIVAL CALCULATOR (/tools/m-ratio-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Computes Cost Per Orbit, Dan Harrington's M-Ratio, Short-Handed Effective M,
 * Q-Ratio (Stack / Average Stack), Harrington Zone Classification, and Estimated
 * Orbits & Minutes Before Blinding Out.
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
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import r3 from '../../src/components/tools/ToolPagesR3.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { renderMRatioCalculatorMarkdown } from '../../src/lib/seo/markdownIngestion.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  M_RATIO_METHOD_LINE,
  numberOr,
  solveMRatio,
  zoneReferenceRows,
} from '../../src/lib/poker/tools/m-ratio-calculator.mjs';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

// Strategy wording per zone. The zone itself, its range, its big blind
// equivalent and its orbit window come from the shared M-ratio module.
const ZONE_PRESENTATION = {
  green: {
    tacticalPosture: 'Full Postflop Flexibility: Play Suited Connectors, Set-Mine, And Multi-Street Bluff',
    strategy:
      'Full Postflop Playability: Open Standard Ranges, Defend Big Blind Widely, And Execute Multi-Street Plans.',
  },
  yellow: {
    tacticalPosture: 'Aggressive Steal & 3-Bet Re-Steal Phase: Avoid Passive Speculative Calls Out Of Position',
    strategy:
      'Active Steal Zone: Attack Medium Stacks On Bubbles, Fold Small Pairs To 3-Bets, And Preserve 3-Bet Jam Leverage.',
  },
  orange: {
    tacticalPosture: 'First-In Fold Equity Focus: Prioritize 3-Bet Shoves Over Flatting Raises',
    strategy:
      'Re-Steal & Stop-And-Go Zone: Tighten Speculative Calls And Look For 3-Bet All-In Re-Steal Spots Over Late-Position Opens.',
  },
  red: {
    tacticalPosture: 'Strict Push-Or-Fold Mode: Open-Shove Before The Big Blind And Ante Consume Your Stack',
    strategy:
      'Strict Push-Or-Fold Mode: Open-Shove Your Profitable Hands Directly To Maximize First-In Fold Equity.',
  },
  dead: {
    tacticalPosture: 'Zero Fold Equity: Commit With Any Two Live High Cards In First-In Spots',
    strategy:
      'Critical Emergency: Zero Fold Equity Remains. Commit Immediately With Any Two Live High Cards Before Paying The Next Big Blind.',
  },
};

const M_RATIO_BENCHMARK_TABLE = zoneReferenceRows().map((row) => ({
  zone: `${row.name} (${row.rangeLabel})`,
  approxBb: `${row.approxBb} (With Big Blind Ante)`,
  orbitWindow: row.orbitWindow,
  tacticalPosture: ZONE_PRESENTATION[row.id].tacticalPosture,
}));

const M_RATIO_FAQS = [
  {
    question: 'How Do You Calculate Dan Harrington M-Ratio In A Poker Tournament?',
    answer:
      'M-Ratio Equals Your Current Chip Stack Divided By The Total Cost Of One Full Orbit (Small Blind + Big Blind + Total Antes Paid Per Orbit). In Modern Big Blind Ante (BBA) Events, You Pay The Big Blind Ante Once Per Orbit, So Orbit Cost Equals Small Blind + Big Blind + Big Blind Ante.',
  },
  {
    question: 'Why Must You Adjust M-Ratio To Effective M When Playing Short-Handed?',
    answer:
      'When A Table Breaks From 9 Or 10 Players Down To 5 Or 6 Players, The Blinds And Big Blind Ante Hit Your Seat Nearly Twice As Fast. Effective M Multiplies Your Raw M-Ratio By (Players At Table / 10) To Reflect Your True Survival Runway.',
  },
  {
    question: 'What Is The Q-Ratio In Tournament Poker?',
    answer:
      'Q-Ratio Divides Your Current Stack By The Tournament Average Stack (Q = Stack / Average Stack). Combining Effective M With Q-Ratio Shows Whether You Are Short Relative To The Blinds, Short Relative To Your Opponents, Or Both.',
  },
];

export default function MRatioCalculatorPage({
  initialStack = 24000,
  initialSb = 400,
  initialBb = 800,
  initialAnte = 800,
  initialPlayers = 9,
  initialAvgStack = 35000,
  initialLevelMins = 30,
  initialHandsPerHour = 28,
}) {
  const router = useRouter();
  const [stack, setStack] = useState(initialStack);
  const [sb, setSb] = useState(initialSb);
  const [bb, setBb] = useState(initialBb);
  const [ante, setAnte] = useState(initialAnte);
  const [players, setPlayers] = useState(initialPlayers);
  const [avgStack, setAvgStack] = useState(initialAvgStack);
  const [levelMins, setLevelMins] = useState(initialLevelMins);
  const [handsPerHour, setHandsPerHour] = useState(initialHandsPerHour);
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
    if (q.stack !== undefined) setStack(Math.max(100, Number(q.stack) || 24000));
    if (q.sb !== undefined) setSb(Math.max(1, Number(q.sb) || 400));
    if (q.bb !== undefined) setBb(Math.max(2, Number(q.bb) || 800));
    // An ante of 0 is a real value (a level with no ante), so it is kept.
    if (q.ante !== undefined) setAnte(Math.max(0, numberOr(q.ante, 800)));
    if (q.players !== undefined) setPlayers(Math.max(2, Math.min(10, Math.round(Number(q.players) || 9))));
    if (q.avg !== undefined) setAvgStack(Math.max(100, Number(q.avg) || 35000));
    if (q.level !== undefined) setLevelMins(Math.max(5, Math.min(120, Number(q.level) || 30)));
    if (q.hph !== undefined) setHandsPerHour(Math.max(10, Math.min(90, Number(q.hph) || 28)));
  }, [router.isReady, router.query]);

  useSolvedSpotUrlSync({
    stack,
    sb,
    bb,
    ante,
    players,
    avg: avgStack,
    // Every input restored from the URL is written back to it.
    level: levelMins,
    hph: handsPerHour,
  });

  const metrics = useMemo(() => {
    // One shared module computes M, effective M, Q and the zone for the page,
    // its Markdown twin, the share card, the MCP tool and the stream command.
    const m = solveMRatio({
      stack: Math.max(1, Number(stack) || 24000),
      sb: Math.max(1, Number(sb) || 400),
      bb: Math.max(1, Number(bb) || 800),
      ante: Math.max(0, numberOr(ante, 800)),
      players,
      avgStack: Math.max(1, Number(avgStack) || 35000),
      levelMinutes: Math.max(5, Math.min(120, Number(levelMins) || 30)),
      handsPerHour: Math.max(10, Math.min(90, Number(handsPerHour) || 28)),
    });
    const minutesBeforeBlindOut = Math.round(m.minutesBeforeBlindOut);
    const presentation = ZONE_PRESENTATION[m.zone.id];

    return {
      safeStack: m.stack,
      safeSb: m.sb,
      safeBb: m.bb,
      safeAnte: m.ante,
      safePlayers: m.players,
      safeAvg: m.avgStack,
      safeLevel: m.levelMinutes,
      safeHph: m.handsPerHour,
      orbitCost: m.orbitCost,
      mRatio: m.mRatio.toFixed(2),
      effectiveM: m.effectiveM.toFixed(2),
      qRatio: m.qRatio.toFixed(2),
      stackBb: m.stackBb.toFixed(1),
      orbitsLeft: m.mRatio.toFixed(1),
      minutesBeforeBlindOut,
      levelsBeforeBlindOut: (minutesBeforeBlindOut / m.levelMinutes).toFixed(1),
      zoneLabel: `${m.zone.name} ${m.zone.rangeLabel}`,
      zoneId: m.zone.id,
      zoneStrategy: presentation.strategy,
    };
  }, [stack, sb, bb, ante, players, avgStack, levelMins, handsPerHour]);

  const handleCopyScenarioLink = () => {
    if (typeof window === 'undefined' || !navigator?.clipboard) return;
    const shareUrl = `${window.location.origin}/tools/m-ratio-calculator?stack=${metrics.safeStack}&sb=${metrics.safeSb}&bb=${metrics.safeBb}&ante=${metrics.safeAnte}&players=${metrics.safePlayers}&avg=${metrics.safeAvg}&level=${metrics.safeLevel}&hph=${metrics.safeHph}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const canonicalPath = '/tools/m-ratio-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Tournament M-Ratio, Effective M & Q-Ratio Survival Calculator';
  const pageDesc =
    'Calculate Dan Harrington M-Ratio, Short-Handed Effective M, Q-Ratio, Cost Per Orbit, And Harrington Zone Survival Strategy For Live And Online Tournaments.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: pageTitle,
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Tournament M-Ratio & Survival Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Tournament M-Ratio Calculator', canonicalPath],
      ],
      faqs: M_RATIO_FAQS,
      howTo: {
        name: 'How To Calculate Tournament M-Ratio, Effective M, And Q-Ratio',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Current Chip Stack, Blinds, And Big Blind Ante',
            text: 'Input Your Current Tournament Chip Count, Small Blind, Big Blind, And Big Blind Ante (Or Total Orbit Ante).',
          },
          {
            name: 'Specify Active Players At Your Table And Average Tournament Stack',
            text: 'Select Between 2 And 10 Players At Your Table And Enter The Overall Tournament Average Stack.',
          },
          {
            name: 'Review Effective M, Q-Ratio, And Harrington Zone Strategy',
            text: 'Check Your Harrington Zone Classification And The Minutes Before Blinding Out At The Current Blinds.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const isEmbed = isEmbedQuery(router.query?.embed);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> Dan Harrington <strong>M-Ratio</strong> Divides Your Chip Stack By The Cost Of One Full Orbit (<strong>Small Blind + Big Blind + Orbit Antes</strong>). Multiply M By <strong>(Players At Table / 10)</strong> To Compute <strong>Effective M</strong> For Short-Handed Tables, And Divide Your Stack By The Tournament Average To Track Your <strong>Q-Ratio</strong>.
    </p>
  );

  return (
    <>
      <SEOHead
        title="Tournament M-Ratio And Q-Ratio Calculator"
        description="Calculate Dan Harrington M-Ratio, Short-Handed Effective M, Q-Ratio, Cost Per Orbit, And Harrington Zone Survival Strategy For Live And Online Tournaments."
        canonical="/tools/m-ratio-calculator"
        jsonLd={schema}
      />

      <ToolPageShell
        slug="m-ratio-calculator"
        crumb="Tournament M-Ratio Calculator"
        heading="Tournament M-Ratio, Effective M & Q-Ratio Survival Calculator"
        helpAnswer={directAnswer}
        faqs={M_RATIO_FAQS}
        embed={isEmbed}
        intro={isEmbed ? null : (
          <>
            {directAnswer}
            <div className={r3.inlineRow}>
              <Link href="/search" className="sd-button">
                Press Cmd+K To Search All 400+ Tools &amp; Guides
              </Link>
            </div>
          </>
        )}
      >
        {!isEmbed && (
          <CalculatorShareAndPresets
            toolTitle="Tournament M-Ratio And Q-Ratio Calculator"
            toolPath={canonicalPath}
            summaryText={`Stack ${metrics.safeStack} (${metrics.stackBb}BB) At ${metrics.safeSb}/${metrics.safeBb}/${metrics.safeAnte} (${metrics.safePlayers}-Handed): M = ${metrics.mRatio} | Effective M = ${metrics.effectiveM} (${metrics.zoneLabel}) | Q-Ratio = ${metrics.qRatio}`}
            presets={[
              { id: 'green_deep', label: 'Green Zone Deep Stack (60,000 At 400/800/800)', stack: 60000, sb: 400, bb: 800, ante: 800, players: 9, avg: 45000 },
              { id: 'orange_re_steal', label: 'Orange Zone Re-Steal (16,000 At 500/1000/1000)', stack: 16000, sb: 500, bb: 1000, ante: 1000, players: 9, avg: 35000 },
              { id: 'red_push_fold', label: 'Red Zone Push/Fold (11,000 At 1000/2000/2000)', stack: 11000, sb: 1000, bb: 2000, ante: 2000, players: 8, avg: 48000 },
              { id: 'ft_short_5h', label: 'Final Table 5-Handed (120,000 At 5000/10000/10000)', stack: 120000, sb: 5000, bb: 10000, ante: 10000, players: 5, avg: 240000 },
            ]}
            onSelectPreset={(p) => {
              setStack(p.stack);
              setSb(p.sb);
              setBb(p.bb);
              setAnte(p.ante);
              setPlayers(p.players);
              setAvgStack(p.avg);
            }}
          />
        )}

        <section className="sd-panel sd-tool-panel" aria-label="Interactive Tournament M-Ratio Calculator">
          <div className="sd-tool-panel-head">
            <h2 className="sd-section-title">
              Interactive Harrington M-Ratio, Effective M &amp; Q-Ratio Solver
            </h2>
            <button
              type="button"
              className="sd-button sd-primary"
              onClick={handleCopyScenarioLink}
            >
              {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
            </button>
          </div>

          <div className="sd-tool-fields">
            {[
              { label: 'Hero Chip Stack', val: stack, set: setStack, step: 1000 },
              { label: 'Small Blind', val: sb, set: setSb, step: 100 },
              { label: 'Big Blind', val: bb, set: setBb, step: 100 },
              { label: 'Big Blind Ante (Orbit Ante)', val: ante, set: setAnte, step: 100 },
              { label: 'Average Stack At Table', val: avgStack, set: setAvgStack, step: 1000 },
              { label: 'Level Duration (Minutes)', val: levelMins, set: setLevelMins, step: 5 },
              { label: 'Hands Dealt Per Hour', val: handsPerHour, set: setHandsPerHour, step: 2 },
            ].map((input) => (
              <label key={input.label} className="sd-field">
                <span className="sd-field-label">{input.label}</span>
                <input
                  className="sd-input"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step={input.step}
                  value={input.val}
                  onChange={(e) => input.set(e.target.value)}
                />
              </label>
            ))}

            <label className="sd-field">
              <span className="sd-field-label">Players At Table (2 To 10)</span>
              <select
                className="sd-select"
                value={players}
                onChange={(e) => setPlayers(Number(e.target.value))}
              >
                {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                  <option key={num} value={num}>
                    {num} Players At Table
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* KPI Output Grid */}
          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Harrington M-Ratio &amp; Orbit Cost</span>
              <span className="sd-metric-value sd-emphasis">M = {metrics.mRatio}</span>
              <span className="sd-metric-note">Cost Per Orbit: {metrics.orbitCost.toLocaleString('en-US')} Chips ({metrics.stackBb} BB)</span>
            </div>

            <div className={'sd-metric ' + r3.zoneTile} data-zone={metrics.zoneId}>
              <span className="sd-metric-label">Short-Handed Effective M</span>
              <span className="sd-metric-value">Eff M = {metrics.effectiveM}</span>
              <span className="sd-metric-note">{metrics.zoneLabel} ({metrics.safePlayers}-Handed Table)</span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Q-Ratio (Vs Average Stack)</span>
              <span className="sd-metric-value">Q = {metrics.qRatio}</span>
              <span className="sd-metric-note">{Number(metrics.qRatio) >= 1 ? 'Above Average Field Stack' : 'Below Average Field Stack'}</span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Survival Runway Before Blind-Out</span>
              <span className="sd-metric-value">{metrics.orbitsLeft}<span className="sd-metric-unit">Orbits ({metrics.minutesBeforeBlindOut} Mins)</span></span>
              <span className="sd-metric-note">Approx {metrics.levelsBeforeBlindOut} Blind Levels At Current Pace</span>
            </div>
          </div>

          <div className={r3.card + ' ' + r3.zonePlan} data-zone={metrics.zoneId}>
            <h3 className={r3.cardTitle}>
              Recommended Harrington Zone Tactical Plan ({metrics.zoneLabel})
            </h3>
            <p className="sd-tool-readout">
              {metrics.zoneStrategy}
            </p>
          </div>
          <p data-m-ratio-method-line="true" className="sd-tool-note">
            {M_RATIO_METHOD_LINE} The Zone Plan Is A Strategy Rule Of Thumb.
          </p>
        </section>

        {!isEmbed && (
          <>
            <SmarterCalculatorSaveBar
              toolSlug="m-ratio-calculator"
              toolName="Tournament M-Ratio & Q-Ratio Calculator"
              eyebrow="Free MTT Zone Cloud Sync"
              title="Save This Tournament M-Ratio & Zone Readout Free"
              description="Sync Effective M Calculations, Harrington Survival Zones & Q-Ratio Benchmarks Across Devices."
              ctaLabel="Save M-Ratio Spot Free"
              summaryText={`Stack ${metrics.safeStack} (${metrics.stackBb}BB) At ${metrics.safeSb}/${metrics.safeBb}/${metrics.safeAnte} (${metrics.safePlayers}-Handed): M = ${metrics.mRatio} | Effective M = ${metrics.effectiveM} (${metrics.zoneLabel}) | Q-Ratio = ${metrics.qRatio}`}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-m-ratio-calculator"
              redirectPath={canonicalPath}
            />
          </>
        )}

        {/* Reference Matrix */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Dan Harrington M-Ratio Zone Classification &amp; Strategy Matrix
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Harrington On Holdem M-Ratio Zones, Approximate Big Blind Equivalents, And Optimal Tournament Adjustments
              </caption>
              <thead>
                <tr>
                  <th scope="col">Harrington Zone</th>
                  <th scope="col">Approx Big Blinds</th>
                  <th scope="col">Survival Orbits</th>
                  <th scope="col">Recommended Tournament Strategy</th>
                </tr>
              </thead>
              <tbody>
                {M_RATIO_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.zone}>
                    <td className="sd-cell-head" data-label="Harrington Zone">{row.zone}</td>
                    <td className="sd-cell-emphasis" data-label="Approx Big Blinds">{row.approxBb}</td>
                    <td className="sd-cell-value" data-label="Survival Orbits">{row.orbitWindow}</td>
                    <td data-label="Recommended Tournament Strategy">{row.tacticalPosture}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Short-Stack &amp; Tournament Calculators
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/push-fold-calculator" className="sd-button sd-primary">
              Short-Stack Push/Fold Nash Chart
            </Link>
            <Link href="/tools/icm-calculator" className="sd-button">
              Tournament ICM &amp; Bubble Solver
            </Link>
            <Link href="/tools/satellite-calculator" className="sd-button">
              Satellite Seat-Bubble Calculator
            </Link>
            <Link href="/tools/blind-structure-calculator" className="sd-button">
              Tournament Blind Structure Generator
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
              title="Save M-Ratio Thresholds & Drill Short-Stack MTTs Free"
              description="Bookmark Harrington Zone Playbooks And Practice Push/Fold & Re-Steal Spots In 107 Free GTO Games."
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/m-ratio-calculator&src=m-ratio"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/m-ratio-calculator"
            />

            <FaqSection faqs={M_RATIO_FAQS} />

            <CitationBacklinkBox
              title="Tournament M-Ratio And Q-Ratio Calculator"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="Harrington M-Ratio Engine"
              badgeValue="Effective M & Q-Ratio Solver"
              summary="Interactive Tournament M-Ratio, Short-Handed Effective M, And Q-Ratio Calculator With Harrington Zone Strategy And Blind-Out Timer."
              slug="m-ratio-calculator"
            />

            <AiPromptLauncher
              title="Tournament M-Ratio And Q-Ratio Calculator"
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
    const md = renderMRatioCalculatorMarkdown({
      stack: query?.stack,
      sb: query?.sb,
      bb: query?.bb,
      ante: query?.ante,
      players: query?.players,
      avgStack: query?.avg,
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
  return { props: {} };
}
