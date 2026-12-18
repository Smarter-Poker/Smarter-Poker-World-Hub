/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  LIVE POKER STRADDLE, MISSISSIPPI BUTTON STRADDLE & BOMB POT EV CALCULATOR (/tools/straddle-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Computes Effective Blind Multiplier & Reduced Effective Stack (in Straddled BBs),
 * Breakeven Steal / Defend Frequency for Straddler, Total Bomb Pot Dead Money Pool
 * & SPR, and Minimum Equity Needed to Commit on Flop in Single-Board vs Double-Board
 * Bomb Pots (Quartering & Scoop Math).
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
import r5 from '../../src/components/tools/ToolPagesR5.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { renderStraddleCalculatorMarkdown } from '../../src/lib/seo/markdownIngestion.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { useRoomLabel, withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import {
  BOMB_FORMATS,
  STRADDLE_BLIND_LEVELS as BASE_BLINDS,
  STRADDLE_DEFAULTS,
  STRADDLE_MODEL_LINE,
  STRADDLE_NOT_MODELLED_LINE,
  STRADDLE_REFERENCE_CAPTION,
  STRADDLE_TYPES,
  formatRatio,
  formatStraddleNumber,
  numberOr,
  solveStraddleSpot,
  stealLineLabel,
  straddleInputsFromQuery,
  straddleReferenceRows,
} from '../../src/lib/poker/tools/straddle-calculator.mjs';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

// Every figure in the reference table is computed by
// src/lib/poker/tools/straddle-calculator.mjs. Nothing here is typed in.
const STRADDLE_BENCHMARK_TABLE = straddleReferenceRows({ blinds: '2/5', stack: 1000, bombAnte: 15, bombPlayers: 8, altBombAnte: 25 });

const STRADDLE_FAQS = [
  {
    question: 'Is Posting A Live 2x UTG Straddle Mathematically +EV Or -EV?',
    answer:
      'In Isolation, Posting A Blind 2x UTG Straddle Is Mathematically Negative EV Because You Put In 2 Big Blinds With A Random 100% Hand Range. However, If The Entire Table Agrees To A Mandatory Straddle Orbit Or If Your Straddle Induces Loose Action And Halves Effective Stacks Against Deep-Stack Mistakes, You Can Recover The EV Through Postflop Skill.',
  },
  {
    question: 'How Does A Mississippi Button Straddle Change Pre-Flop Strategy?',
    answer:
      'In A Mississippi Button Straddle, Pre-Flop Action Starts With The Small Blind And Big Blind Acting First While The Button Acts Last Both Pre-Flop And Postflop. Because The Blinds Are Sandwiched Before The Entire Table, They Must Tighten Their Pre-Flop Continuing Ranges Dramatically.',
  },
  {
    question: 'What Is Quartering Risk In A Double-Board PLO Bomb Pot?',
    answer:
      'In A Double-Board Bomb Pot, Half The Pot Is Awarded To Each Board. If You Go All-In Heads Up Holding The Nuts On Board A But Tie Another Player With The Same Hand There While Losing Board B, You Win Only 25% Of The Total Pot (Getting Quartered) After Putting In Half Of The Money That Went In.',
  },
];

function StraddleCalculatorPage({
  initialBlinds = '2/5',
  initialStraddleType = 'MISSISSIPPI_BTN',
  initialStack = 1000,
  initialLimpers = STRADDLE_DEFAULTS.limpers,
  initialRaiseMultiple = STRADDLE_DEFAULTS.raiseMultiple,
  initialBombAnte = 15,
  initialBombPlayers = 8,
  initialBombFormat = 'DOUBLE_PLO4',
}) {
  // This page's room-count read (its venueStats prop, venueStatsContext).
  const roomLabel = useRoomLabel();
  const router = useRouter();
  const [blinds, setBlinds] = useState(initialBlinds);
  const [straddleType, setStraddleType] = useState(initialStraddleType);
  const [stack, setStack] = useState(initialStack);
  // Limpers are real money already in the pot, entered as a count. The old
  // call-frequency input fed an invented pot term and is gone.
  const [limpers, setLimpers] = useState(initialLimpers);
  const [raiseMultiple, setRaiseMultiple] = useState(initialRaiseMultiple);
  const [bombAnte, setBombAnte] = useState(initialBombAnte);
  const [bombPlayers, setBombPlayers] = useState(initialBombPlayers);
  const [bombFormat, setBombFormat] = useState(initialBombFormat);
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

  // Every input is written to the address bar and restored from it. `board`
  // carries the bomb pot format (`format` is reserved for ?format=md; an older
  // shared link that put the bomb pot format there is still read).
  useSolvedSpotUrlSync(
    {
      blinds,
      type: straddleType,
      stack,
      limpers,
      raise: raiseMultiple,
      ante: bombAnte,
      players: bombPlayers,
      board: bombFormat,
    },
    {
      blinds: (v) => { if (BASE_BLINDS.some((b) => b.id === v)) setBlinds(String(v)); },
      type: (v) => { if (STRADDLE_TYPES.some((t) => t.id === v)) setStraddleType(String(v)); },
      stack: (v) => setStack(numberOr(v, STRADDLE_DEFAULTS.stack)),
      limpers: (v) => setLimpers(numberOr(v, STRADDLE_DEFAULTS.limpers)),
      raise: (v) => setRaiseMultiple(numberOr(v, STRADDLE_DEFAULTS.raiseMultiple)),
      ante: (v) => setBombAnte(numberOr(v, STRADDLE_DEFAULTS.bombAnte)),
      players: (v) => setBombPlayers(numberOr(v, STRADDLE_DEFAULTS.bombPlayers)),
      board: (v) => { if (BOMB_FORMATS.some((f) => f.id === v)) setBombFormat(String(v)); },
      format: (v) => { if (BOMB_FORMATS.some((f) => f.id === v)) setBombFormat(String(v)); },
    }
  );

  // All arithmetic lives in src/lib/poker/tools/straddle-calculator.mjs.
  const metrics = useMemo(() => {
    const spot = solveStraddleSpot({
      blinds,
      straddleType,
      stack,
      limpers,
      raiseMultiple,
      bombAnte,
      bombPlayers,
      bombFormat,
    });
    const i = spot.inputs;
    const blindObj = BASE_BLINDS.find((b) => b.id === blinds) || BASE_BLINDS[1];

    const scoopGuidance = spot.isDoubleBoard
      ? 'Double-Board Split Rule: Each Board Awards Half The Pot. Heads Up, Winning Board A And Losing Board B Returns Exactly The Money You Put In After The Flop, So Your Only Profit Is Your Share Of The Dead Money. Rule Of Thumb, Not A Computed Threshold: Want Real Equity On Both Boards Before Stacking Off.'
      : 'Single-Board Winner-Take-All: The Best Hand Takes The Whole Pot. Rule Of Thumb, Not A Computed Threshold: With Many Players To The Flop, One-Pair Hands Are Worth Less Than They Are Heads Up.';

    return {
      spot,
      blindObj,
      safeStack: i.stack,
      safeLimpers: i.limpers,
      safeRaiseMultiple: i.raiseMultiple,
      safeAnte: i.bombAnte,
      safePlayers: i.bombPlayers,
      unstraddledBbs: spot.unstraddledBbs.toFixed(1),
      straddledBbs: spot.straddledBbs.toFixed(1),
      deadStraddlePot: formatStraddleNumber(spot.deadMoney),
      stealLine: stealLineLabel(spot),
      breakevenStealPct: formatRatio(spot.breakevenStealPct, 1),
      bombPool: formatStraddleNumber(spot.bombPool),
      remainingBombStack: formatStraddleNumber(spot.bombStackBehind),
      bombSpr: formatRatio(spot.bombSpr),
      bombPotBet: formatStraddleNumber(spot.bombPotBet),
      minEquitySingleBoard: formatRatio(spot.bombPotBetCallEquityPct, 1),
      isDoubleBoard: spot.isDoubleBoard,
      scoopGuidance,
    };
  }, [blinds, straddleType, stack, limpers, raiseMultiple, bombAnte, bombPlayers, bombFormat]);

  const handleCopyScenarioLink = () => {
    if (typeof window === 'undefined' || !navigator?.clipboard) return;
    const shareUrl = `${window.location.origin}/tools/straddle-calculator?blinds=${encodeURIComponent(blinds)}&type=${straddleType}&stack=${metrics.safeStack}&limpers=${metrics.safeLimpers}&raise=${metrics.safeRaiseMultiple}&ante=${metrics.safeAnte}&players=${metrics.safePlayers}&board=${bombFormat}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const canonicalPath = '/tools/straddle-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Live Poker Straddle, Mississippi Button Straddle & Bomb Pot EV Calculator';
  const pageDesc =
    'Calculate Effective Stack Depth In Straddled Big Blinds, Straddler Steal Breakeven Frequency, Bomb Pot Dead Money SPR, And Double-Board Quartering Equity.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: pageTitle,
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Straddle & Bomb Pot EV Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Straddle & Bomb Pot Calculator', canonicalPath],
      ],
      faqs: STRADDLE_FAQS,
      howTo: {
        name: 'How To Calculate Live Poker Straddle And Bomb Pot EV',
        description: pageDesc,
        steps: [
          {
            name: 'Select Base Blinds, Straddle Type, And Effective Dollar Stack',
            text: 'Choose Between $1/$3, $2/$5, Or $5/$10 Base Blinds And Select UTG, Mississippi Button, Or Sleeper Straddle.',
          },
          {
            name: 'Configure Bomb Pot Ante, Player Count, And Board Format',
            text: 'Enter The Per-Player Bomb Pot Ante, Players In The Bomb Pot (2 To 10), And Single-Board Vs Double-Board Format.',
          },
          {
            name: 'Apply Reduced Straddled BBs, Flop SPR, And Scoop Equity Thresholds',
            text: 'Use The Computed Straddled Stack Depth, Steal Breakeven Percentage, And Bomb Pot Commitment Math.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const isEmbed = isEmbedQuery(router.query?.embed);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> A <strong>2x Live Straddle</strong> Cuts Effective Stack Depth In Half And Turns The Straddle Into The Effective Third Blind, While An 8-Handed <strong>Double-Board Bomb Pot</strong> Creates An Instant Low-SPR Flop Pot Where Committing On Only One Board Risks Getting <strong>Quartered For 25% Equity</strong>.
    </p>
  );

  return (
    <>
      <SEOHead
        title="Poker Straddle And Bomb Pot EV Calculator"
        description="Calculate Effective Stack Depth In Straddled Big Blinds, Straddler Steal Breakeven Frequency, Bomb Pot Dead Money SPR, And Double-Board Quartering Equity."
        canonical="/tools/straddle-calculator"
        jsonLd={schema}
      />

      <ToolPageShell
        slug="straddle-calculator"
        crumb="Straddle & Bomb Pot Calculator"
        heading="Live Poker Straddle, Mississippi Button Straddle & Bomb Pot EV Calculator"
        helpAnswer={directAnswer}
        faqs={STRADDLE_FAQS}
        intro={isEmbed ? null : (
          <>
            {directAnswer}
            <div className={r5.searchRow}>
              <Link href="/search" className="sd-button">
                Press Cmd+K To Search All 400+ Tools &amp; Guides
              </Link>
            </div>
          </>
        )}
        embed={isEmbed}
      >
        {!isEmbed && (
          <CalculatorShareAndPresets
            toolTitle="Poker Straddle And Bomb Pot EV Calculator"
            toolPath={canonicalPath}
            summaryText={`${metrics.blindObj.label} (${metrics.straddledBbs} Straddled BBs) | Bomb Pot Pool $${metrics.bombPool} (SPR ${metrics.bombSpr})`}
            presets={[
              { id: 'tx_2_5_btn', label: 'Texas $2/$5 Mississippi BTN Straddle + $15 PLO4 Bomb Pot', blinds: '2/5', type: 'MISSISSIPPI_BTN', stack: 1000, ante: 15, format: 'DOUBLE_PLO4' },
              { id: 'utg_1_3', label: 'Casino $1/$3 UTG $6 Straddle ($400 Stack)', blinds: '1/3', type: 'UTG_2X', stack: 400, ante: 10, format: 'SINGLE_NLH' },
              { id: 'high_5_10_plo5', label: '$5/$10 Deep Stack + $25 Double-Board PLO5 Bomb Pot', blinds: '5/10', type: 'MISSISSIPPI_BTN', stack: 2500, ante: 25, format: 'DOUBLE_PLO5' },
            ]}
            onSelectPreset={(p) => {
              setBlinds(p.blinds);
              setStraddleType(p.type);
              setStack(p.stack);
              setBombAnte(p.ante);
              setBombFormat(p.format);
            }}
          />
        )}

        <section aria-label="Interactive Straddle And Bomb Pot EV Calculator" className="sd-panel sd-tool-panel">
          <div className="sd-tool-panel-head">
            <h2 className="sd-section-title">
              Interactive Straddle Compression &amp; Bomb Pot SPR Calculator
            </h2>
            <button
              type="button"
              className={'sd-button sd-primary' + (copiedLink ? ' ' + r5.copied : '')}
              onClick={handleCopyScenarioLink}
            >
              {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
            </button>
          </div>

          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Base Blinds</span>
              <select className="sd-select" value={blinds} onChange={(e) => setBlinds(e.target.value)}>
                {BASE_BLINDS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Straddle Type</span>
              <select className="sd-select" value={straddleType} onChange={(e) => setStraddleType(e.target.value)}>
                {STRADDLE_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Effective Stack ($)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="50"
                step="100"
                value={stack}
                onChange={(e) => setStack(e.target.value)}
              />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Limpers Already In (At The Straddle Price)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="numeric"
                min="0"
                max="9"
                step="1"
                value={limpers}
                onChange={(e) => setLimpers(e.target.value)}
              />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Steal Raise Total (× Straddle)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="2"
                max="20"
                step="0.5"
                value={raiseMultiple}
                onChange={(e) => setRaiseMultiple(e.target.value)}
              />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Bomb Pot Ante Per Player ($)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="5"
                value={bombAnte}
                onChange={(e) => setBombAnte(e.target.value)}
              />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Bomb Pot Players</span>
              <select className="sd-select" value={bombPlayers} onChange={(e) => setBombPlayers(Number(e.target.value))}>
                {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((p) => (
                  <option key={p} value={p}>
                    {p} Players In Bomb Pot
                  </option>
                ))}
              </select>
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Bomb Pot Format</span>
              <select className="sd-select" value={bombFormat} onChange={(e) => setBombFormat(e.target.value)}>
                {BOMB_FORMATS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* KPI Output Grid */}
          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Reduced Straddled Stack Depth</span>
              <span className="sd-metric-value sd-emphasis">
                {metrics.straddledBbs}<span className="sd-metric-unit">Straddled BBs</span>
              </span>
              <span className="sd-metric-note">2x Blind Multiplier (Down From {metrics.unstraddledBbs} BBs)</span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">Straddler Steal Breakeven %</span>
              <span className="sd-metric-value">
                {metrics.breakevenStealPct}<span className="sd-metric-unit">% Folds</span>
              </span>
              <span className="sd-metric-note">{metrics.stealLine}</span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">Bomb Pot Dead Pool &amp; Flop SPR</span>
              <span className="sd-metric-value sd-emphasis">
                ${metrics.bombPool}<span className="sd-metric-unit">({metrics.bombSpr} SPR)</span>
              </span>
              <span className="sd-metric-note">Remaining Stack: ${metrics.remainingBombStack}</span>
            </div>
            <div className="sd-metric">
              <span className="sd-metric-label">Equity To Call A Pot-Sized Bet</span>
              <span className="sd-metric-value">
                {metrics.minEquitySingleBoard}<span className="sd-metric-unit">% Equity</span>
              </span>
              <span className="sd-metric-note">
                Calling ${metrics.bombPotBet} Into ${metrics.bombPool} Heads Up{metrics.isDoubleBoard ? ' (Total Across Both Boards)' : ''}
              </span>
            </div>
          </div>

          <div className="sd-metric">
            <span className={r5.calloutTitle}>Bomb Pot Quartering &amp; Scoop Strategy Guidance</span>
            <span className={r5.callout}>{metrics.scoopGuidance}</span>
          </div>
          <p className="sd-tool-note">
            {STRADDLE_MODEL_LINE} {STRADDLE_NOT_MODELLED_LINE}
          </p>
        </section>

        {!isEmbed && (
          <>
            <SmarterCalculatorSaveBar
              toolSlug="straddle-calculator"
              toolName="Straddle & Bomb Pot EV Calculator"
              eyebrow="Free Live Cash Cloud Sync"
              title="Save This Straddle & Bomb Pot EV Spot Free"
              description="Store Mississippi Button Straddle Depths, Bomb Pot SPRs & Live Game Adjustments Free."
              ctaLabel="Save Straddle Spot Free"
              summaryText={`${metrics.blindObj.label} (${metrics.straddledBbs} Straddled BBs) | Bomb Pot Pool ${metrics.bombPool} (SPR ${metrics.bombSpr})`}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-straddle-calculator"
              redirectPath={canonicalPath}
            />
          </>
        )}

        {/* Reference Matrix */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Live Straddle &amp; Bomb Pot Structural Comparison Matrix
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                {STRADDLE_REFERENCE_CAPTION}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Live Format</th>
                  <th scope="col">Effective Stack</th>
                  <th scope="col">Forced Dead Money</th>
                  <th scope="col">Flop SPR (Computed)</th>
                  <th scope="col">Strategic Adjustment</th>
                </tr>
              </thead>
              <tbody>
                {STRADDLE_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.id}>
                    <td className="sd-cell-head" data-label="Live Format">{row.format}</td>
                    <td className="sd-cell-value" data-label="Effective Stack">{row.effectiveStack}</td>
                    <td className="sd-cell-value" data-label="Forced Dead Money">{row.deadMoney}</td>
                    <td className="sd-cell-emphasis" data-label="Flop SPR (Computed)">{row.flopSpr}</td>
                    <td data-label="Strategic Adjustment">{row.tacticalNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker PLO, Bomb Pot &amp; Sizing Calculators
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/plo-bet-calculator" className="sd-button sd-primary">
              PLO Max Bet &amp; Bomb Pot Calculator
            </Link>
            <Link href="/tools/spr-calculator" className="sd-button">
              SPR &amp; Geometric Sizing Calculator
            </Link>
            <Link href="/tools/iso-calculator" className="sd-button">
              Pre-Flop Isolation Raise Calculator
            </Link>
            <Link href="/games/double-board-bomb-pot-plo" className="sd-button">
              Double-Board Bomb Pot Strategy Guide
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
              title="Save Straddle & Bomb Pot EV Math & Track Live Games Free"
              description={`Bookmark Mississippi Straddle Adjustments, Find ${roomLabel} Poker Rooms, And Unlock 107 Free GTO Games.`}
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/straddle-calculator&src=straddle-calc"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/straddle-calculator"
            />

            <FaqSection faqs={STRADDLE_FAQS} />

            <CitationBacklinkBox
              title="Poker Straddle And Bomb Pot EV Calculator"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="Straddle & Bomb Pot Math"
              badgeValue="Straddled SPR & Quartering Math"
              summary="Interactive Live Poker Straddle, Mississippi Button Straddle, And Bomb Pot EV Calculator With Flop SPR And Scoop Equity."
              slug="straddle-calculator"
            />

            <AiPromptLauncher
              title="Poker Straddle And Bomb Pot EV Calculator"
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
    // `format` is taken by ?format=md here, so the bomb pot format travels as `board`.
    const md = renderStraddleCalculatorMarkdown(straddleInputsFromQuery({ ...query, format: undefined }));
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
  return { props: { venueStats: await getVenueStatsProps() } };
}

// The venueStats prop is the room-count read every component on this page states.
export default withPageVenueStats(StraddleCalculatorPage);
