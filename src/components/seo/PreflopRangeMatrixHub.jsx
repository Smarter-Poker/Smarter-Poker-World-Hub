/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  GTO PREFLOP RANGE MATRIX HUB COMPONENT
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive 13x13 preflop range matrix and strategy breakdown hub page.
 * Targets high-volume SEO search queries for "GTO preflop charts",
 * "UTG opening range", "BTN opening range", and positional preflop strategy.
 * Includes interactive cell inspector, full hand breakdown, FAQs, and Schema.org.
 */

import React, { useState, useMemo } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import SEOHead from './SEOHead';
import AiPromptLauncher from './AiPromptLauncher';
import CitationBacklinkBox from './CitationBacklinkBox';
import FaqSection from './FaqSection';
import SmarterConversionCta from './SmarterConversionCta';
import SmarterAccountUnlockGate from './SmarterAccountUnlockGate';
import SmarterCalculatorSaveBar from './SmarterCalculatorSaveBar';
import { hubProductSchema } from '../../lib/seo/hubPageSchema';
import { RFI, ALL_HANDS, RANKS } from '../../config/solverRanges';
import { combosFor, describeRange, TOTAL_COMBOS } from '../../lib/seo/preflopReference';
import { STARTING_HANDS } from '../../content/learn/hands';
import ToolPageShell from '../tools/ToolPageShell';
import styles from './PreflopRangeMatrixHub.module.css';

const POSITIONS = [
  { id: 'UTG', name: 'Under The Gun', abbrev: 'UTG', desc: 'Tightest opening range from first position at 6-max table.' },
  { id: 'MP', name: 'Middle Position', abbrev: 'MP', desc: 'Also known as Lojack (LJ); expands slightly over UTG.' },
  { id: 'HJ', name: 'Hijack', abbrev: 'HJ', desc: 'Two seats off the button; begins opening broadway and suited connectors.' },
  { id: 'CO', name: 'Cutoff', abbrev: 'CO', desc: 'Directly right of button; wide opening range exploiting position.' },
  { id: 'BTN', name: 'The Button', abbrev: 'BTN', desc: 'Most profitable seat; opens widest range with guaranteed postflop position.' },
  { id: 'SB', name: 'Small Blind', abbrev: 'SB', desc: 'Blind vs blind dynamic; aggressive raise-or-fold strategy.' },
];

/** The questions the page answers for the active position; the FAQPage node and the visible FAQ section read the same list. */
function preflopRangeFaqs(posData, stats) {
  return [
    {
      question: `What percentage of hands does ${posData.abbrev} open in 6-max 100BB GTO?`,
      answer: `In standard 100BB 6-max cash play, ${posData.abbrev} opens ${stats.percent}% of hands weighted by action frequency, reaching up to ${stats.reach}% of all 1,326 card combinations.`,
    },
    {
      question: 'What do the matrix colors indicate?',
      answer: 'The brightest blue represents pure opening hands (100% frequency), the darker blues represent mixed frequency opens, and dark slate cells represent standard folds.',
    },
    {
      question: 'Why do GTO preflop charts employ mixed strategies?',
      answer: 'Mixed strategies prevent opponents from exploiting predictable frequencies and maintain optimal board coverage across varied postflop textures.',
    },
    {
      question: 'How does table position influence preflop opening ranges in poker?',
      answer: 'As position moves closer to the button, fewer opponents remain behind to wake up with premium hands, allowing players to open significantly wider ranges profitably.',
    },
    {
      question: 'Can I export or print this GTO preflop matrix?',
      answer: 'Yes. Use the print or export action to generate a clean, printer-friendly high-contrast 13x13 preflop chart for study and reference.',
    },
  ];
}

export default function PreflopRangeMatrixHub({
  initialPosition = 'UTG',
  canonicalPath = '/tools/preflop-ranges',
  markdownPath = '/tools/preflop-ranges.md',
  unlockGateSlot = null,
  ogImageOverride = null,
  showCitationBox = true,
  embed = false,
}) {
  const [activePos, setActivePos] = useState(initialPosition);
  const [selectedHand, setSelectedHand] = useState(null);
  const [hasCopiedRangeSpot, setHasCopiedRangeSpot] = useState(false);

  const posData = POSITIONS.find((p) => p.id === activePos) || POSITIONS[0];
  const rfiMap = RFI[activePos] || {};
  const stats = useMemo(() => describeRange(rfiMap, 'raise'), [rfiMap]);

  const copyRangeSpotSummary = () => {
    const handDetail = selectedData
      ? ` | Selected Hand: ${selectedData.hand} (${selectedData.action})`
      : '';
    const text = `Smarter.Poker 100BB 6-Max GTO ${posData.abbrev} Range: ${stats.percent}% Open (${stats.reach}% Combos Touched)${handDetail} - https://smarter.poker/tools/preflop-ranges/${posData.abbrev.toLowerCase()}`;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text);
      setHasCopiedRangeSpot(true);
      setTimeout(() => setHasCopiedRangeSpot(false), 2500);
    }
    return text;
  };

  // Construct 13x13 grid
  const matrixGrid = useMemo(() => {
    const grid = [];
    for (let r = 0; r < 13; r++) {
      const row = [];
      for (let c = 0; c < 13; c++) {
        let hand;
        let type;
        if (r === c) {
          hand = RANKS[r] + RANKS[c];
          type = 'pair';
        } else if (r < c) {
          hand = RANKS[r] + RANKS[c] + 's';
          type = 'suited';
        } else {
          hand = RANKS[c] + RANKS[r] + 'o';
          type = 'offsuit';
        }
        const freq = rfiMap[hand]?.raise || 0;
        row.push({ hand, type, freq, combos: combosFor(hand) });
      }
      grid.push(row);
    }
    return grid;
  }, [rfiMap]);

  const selectedData = useMemo(() => {
    if (!selectedHand) return null;
    const freq = rfiMap[selectedHand]?.raise || 0;
    return {
      hand: selectedHand,
      combos: combosFor(selectedHand),
      freq: Math.round(freq * 100),
      action: freq >= 0.99 ? 'Pure Open (100%)' : freq > 0 ? `Mixed Open (${Math.round(freq * 100)}%)` : 'Fold (0%)',
    };
  }, [selectedHand, rfiMap]);

  const isPositionalRoute = canonicalPath !== '/tools/preflop-ranges';
  const pageTitle = isPositionalRoute ? `Free ${posData.abbrev} GTO Preflop Range Chart (100BB)` : 'Free 6-Max GTO Preflop Ranges By Position (100BB)';
  const pageDesc = isPositionalRoute ? `Free Interactive 13x13 ${posData.abbrev} GTO Preflop Chart (${stats.percent}% Open). Explore 100BB 6-Max Opening Frequencies, Combos & Mixed Hands.` : 'Compare 100BB Opening Ranges By Position At A Six-Handed Table. Explore The 13x13 Matrix To See Combos, Opening Frequencies And Mixed Hands.';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;

  const faqs = useMemo(() => preflopRangeFaqs(posData, stats), [posData, stats]);
  // The line under the page heading, also the help panel's direct answer.
  const directAnswer = `${posData.desc} 6-Max No Limit Hold'Em At 100 Big Blinds Depth.`;

  const schema = useMemo(() => {
    const trail = [
      ['Hub', '/hub'],
      ['Poker Tools', '/tools/poker-odds-calculator'],
      ['Preflop Ranges', '/tools/preflop-ranges'],
      ...(isPositionalRoute ? [[`${posData.name} (${posData.abbrev})`, canonicalPath]] : []),
    ];
    return hubProductSchema({
      path: canonicalPath,
      name: `Smarter.Poker ${posData.abbrev} GTO Preflop Range Matrix`,
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Strategy',
      trail,
      faqs,
      howTo: {
        name: 'How To Read And Apply GTO Preflop Range Charts',
        description: 'Step-by-step instructions for reading 13x13 poker preflop matrices, interpreting opening frequencies, and executing mixed strategies.',
        steps: [
          {
            name: 'Select Table Position',
            text: 'Choose your table seat position (UTG, HJ, CO, BTN, or SB) to view solver-solved opening frequencies for 100BB 6-max play.',
          },
          {
            name: 'Locate Your Starting Hand In The 13x13 Grid',
            text: 'Find pocket pairs along the diagonal (AA through 22), suited combinations in the upper-right triangle (AKs through 32s), and offsuit hands in the lower-left triangle (AKo through 32o).',
          },
          {
            name: 'Read The Strategy Color Coding',
            text: 'The brightest blue indicates pure 100% opening raises, the darker blues denote mixed opening frequencies, and dark cells indicate standard folds.',
          },
          {
            name: 'Execute Mixed Strategies Accurately',
            text: 'Use the second hand of your watch or an RNG number generator (0 to 100) to match the solver percentage when dealt a mixed-frequency hand.',
          },
          {
            name: 'Inspect Combo Counts And Equity Metrics',
            text: 'Click any individual hand cell to reveal exact combo distributions (suited vs offsuit vs pair combos) and strategic rationales.',
          },
        ],
      },
    });
  }, [posData, faqs, pageDesc, canonicalPath]);

  return (
    <>
      {ogImageOverride ? (
        <SEOHead
          title={pageTitle}
          description={pageDesc}
          canonical={canonicalUrl}
          jsonLd={schema}
          ogImage={ogImageOverride}
          markdownUrl={`https://smarter.poker${markdownPath}`}
        />
      ) : (
        <SEOHead
          title={pageTitle}
          description={pageDesc}
          canonical={canonicalUrl}
          jsonLd={schema}
          ogImage={`/api/og/tool-card?tool=ranges&title=${encodeURIComponent(pageTitle)}&subtitle=${encodeURIComponent(`100BB 6-Max Opening Matrix (${stats.percent}% Open Frequency)`)}&statLabel=OPENING+FREQUENCY&statValue=${encodeURIComponent(`${stats.percent}%`)}`}
          markdownUrl={`https://smarter.poker${markdownPath}`}
        />
      )}
      <Head>
        <style
          key="preflop-matrix-print-styles"
          dangerouslySetInnerHTML={{
            __html: `@media print {
              body { background: #FFFFFF !important; color: #000000 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
              .no-print { display: none !important; }
            }`,
          }}
        />
      </Head>

      <ToolPageShell
        slug={isPositionalRoute ? 'preflop-ranges-position' : 'preflop-ranges'}
        crumb={isPositionalRoute ? `${posData.name} (${posData.abbrev})` : 'GTO Preflop Ranges'}
        trail={isPositionalRoute ? [{ href: '/tools/preflop-ranges', label: 'GTO Preflop Ranges' }] : []}
        title={isPositionalRoute ? `${posData.abbrev} Preflop Range` : undefined}
        heading={`GTO Preflop Range Matrix: ${posData.name} (${posData.abbrev})`}
        helpAnswer={directAnswer}
        faqs={faqs}
        embed={embed}
        intro={(
          <>
            <p className="sd-tool-lead">{directAnswer}</p>
            <div className={'no-print sd-tool-actions ' + styles.actions}>
              <button
                type="button"
                className="sd-button"
                onClick={copyRangeSpotSummary}
                aria-label="Copy Range Spot Summary"
                data-state={hasCopiedRangeSpot ? 'done' : undefined}
              >
                {hasCopiedRangeSpot ? 'Spot Copied' : 'Copy Spot Summary'}
              </button>
              <button
                type="button"
                className="sd-button"
                onClick={() => { if (typeof window !== 'undefined' && typeof window.print === 'function') window.print(); }}
                aria-label="Print Or Save PDF Preflop Chart"
              >
                Print / Save PDF Chart
              </button>
            </div>
          </>
        )}
      >
        {/* Position Selector Bar: six equal columns so SB never clips at 390px. */}
        <nav aria-label="Table Position" className={'sd-panel ' + styles.positions}>
          {POSITIONS.map((p) => {
            const active = p.id === activePos;
            return (
              <Link
                key={p.id}
                href={`/tools/preflop-ranges/${p.id.toLowerCase()}`}
                className="sd-button"
                aria-current={active ? 'page' : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  setActivePos(p.id);
                  setSelectedHand(null);
                }}
              >
                {p.abbrev}
              </Link>
            );
          })}
        </nav>

        {/* Metrics summary */}
        <section className="sd-tool-metrics" aria-label="Range Summary">
          <div className="sd-metric">
            <span className="sd-metric-label">Frequency Open</span>
            <span className="sd-metric-value sd-emphasis">{stats.percent}<span className="sd-metric-unit">%</span></span>
            <span className="sd-metric-note">Weighted Action Share</span>
          </div>
          <div className="sd-metric">
            <span className="sd-metric-label">Combos Touched</span>
            <span className="sd-metric-value">{stats.reach}<span className="sd-metric-unit">%</span></span>
            <span className="sd-metric-note">Combos Played &gt; 0%</span>
          </div>
          <div className="sd-metric">
            <span className="sd-metric-label">Pure Opens</span>
            <span className="sd-metric-value">{stats.always.length}</span>
            <span className="sd-metric-note">100% Frequency Hands</span>
          </div>
        </section>

        <SmarterCalculatorSaveBar
          toolSlug={`preflop-ranges-${posData.abbrev.toLowerCase()}`}
          toolName={`${posData.abbrev} GTO Preflop Range`}
          eyebrow="Free Solver Cloud Sync"
          title={`Save This ${posData.abbrev} 100BB GTO Range (${stats.percent}% Open) Free`}
          description="Save This Opening Range To A Free Account. Vs 3-Bet And Big Blind Defense Charts Need VIP Or A Day Pass."
          ctaLabel={`Save ${posData.abbrev} Range Free`}
          summaryText={`${posData.abbrev} 100BB 6-Max GTO Opening Range (${stats.percent}% Open)${selectedData ? ` - ${selectedData.hand} ${selectedData.action}` : ''}`}
          redirectPath={canonicalPath}
          unlockKey={`calc-save-preflop-${posData.abbrev.toLowerCase()}`}
        />

        {/* Interactive 13x13 Grid Frame. Fills in three cobalt steps (pure,
            mixed at 50% or more, mixed under 50%); the exact frequency is in
            every cell's title and in the inspector below. */}
        <section className="sd-panel sd-tool-panel" aria-label={`${posData.abbrev} 13x13 Opening Matrix`}>
          <div className="sd-hand-grid-frame">
            <div className="sd-hand-grid">
              {matrixGrid.map((row) =>
                row.map((cell) => {
                  const isPure = cell.freq >= 0.99;
                  const isMixed = cell.freq > 0 && cell.freq < 0.99;
                  const isSelected = selectedHand === cell.hand;
                  let tone = styles.fold;
                  if (isPure) tone = 'is-active';
                  else if (isMixed) tone = cell.freq >= 0.5 ? styles.mixHigh : styles.mixLow;
                  return (
                    <button
                      key={cell.hand}
                      type="button"
                      onClick={() => setSelectedHand(cell.hand)}
                      title={`${cell.hand} (${Math.round(cell.freq * 100)}% Open)`}
                      aria-pressed={isSelected}
                      className={'sd-hand-cell ' + styles.cell + ' ' + tone + (isSelected ? ' ' + styles.selected : '')}
                    >
                      <span className="sd-hand-label">{cell.hand}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
          <div className="sd-hand-legend" aria-hidden="true">
            <span><i className="is-active" />Pure Open (100%)</span>
            <span><i className={styles.legendHigh} />Mixed Open (50% Or More)</span>
            <span><i className={styles.legendLow} />Mixed Open (Under 50%)</span>
            <span><i />Fold (0%)</span>
          </div>

          {/* Hand Inspector */}
          {selectedData && (
            <div className={styles.inspector} role="status">
              <div>
                <span className={styles.inspectorHand}>
                  {selectedData.hand}
                </span>
                <span className={styles.inspectorCombos}>
                  ({selectedData.combos} Combos)
                </span>
              </div>
              <div className={styles.inspectorAction + (selectedData.freq > 0 ? ' ' + styles.inspectorOpen : '')}>
                Action: {selectedData.action}
              </div>
            </div>
          )}
        </section>

        {/* Progressive Free-Account Unlock Gate */}
        <div className={'no-print ' + styles.slot}>
          {unlockGateSlot || (
            <SmarterAccountUnlockGate
              variant="solver-matrix"
              context={`tools-preflop-ranges-${posData.abbrev.toLowerCase()}`}
              redirectPath={canonicalPath}
            />
          )}
        </div>

        {/* Strategy Guide Text Breakdown */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Strategic Overview For {posData.name}
          </h2>
          <p className="sd-tool-readout">
            When Opening From {posData.name} ({posData.abbrev}), The Optimal Strategy Balances Raw Showdown Strength, Blocker Value, And Playability Across Varied Flop Runouts.
          </p>
          <h3 className={styles.subhead}>
            Always Opened (100% Frequency)
          </h3>
          <p className={styles.handList}>
            {stats.always.join(', ')}
          </p>

          <h3 className={styles.subhead}>
            Mixed Strategy Holdings
          </h3>
          <p className={styles.handList}>
            {stats.mixed.map((m) => `${m.hand} (${m.frequency}%)`).join(', ')}
          </p>
        </section>

        {/* Conversion Micro-CTA Panel */}
        <section className="no-print sd-panel sd-tool-related">
          <div>
            <h2 className="sd-section-title">
              Train And Track Your Preflop Game
            </h2>
            <p className="sd-tool-readout">
              Drill These Exact 100BB Ranges Or Run Multiway Equity Simulations With Zero Account Setup.
            </p>
          </div>
          <div className="sd-tool-links">
            <Link href="/hub/training" className="sd-button sd-primary">
              Practice Spots Like This In The Free GTO Trainer
            </Link>
            <Link href="/tools/poker-odds-calculator" className="sd-button">
              Open Poker Odds Calculator
            </Link>
            <Link href="/hub/bankroll-manager" className="sd-button">
              Track Sessions In Bankroll Manager
            </Link>
          </div>
        </section>

        <SmarterConversionCta
          eyebrow="Free Smarter.Poker Account"
          title={`Save Custom Ranges & Drill ${posData.abbrev} Spots In 107 GTO Games`}
          description={`Bookmark ${posData.name} (${posData.abbrev}) 100BB Opening Charts, Practice Mixed Frequencies Interactively, And Track Live Poker Sessions Free.`}
          primaryLabel="Create Free Account"
          primaryHref={`/auth/signup?redirect=${encodeURIComponent(canonicalPath)}&src=preflop-ranges`}
          secondaryLabel="Sign In"
          secondaryHref={`/auth/login?redirect=${encodeURIComponent(canonicalPath)}`}
          highlights={['Free Account', '107 GTO Drills', 'Save Custom Ranges']}
        />

        {/* Frequently Asked Questions */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Frequently Asked Questions
          </h2>
          <div className={styles.qa}>
            <h3 className={styles.question}>
              How Were These GTO Opening Ranges Constructed?
            </h3>
            <p className="sd-tool-readout">
              {"These Charts Are Authored Teaching References Calibrated For 6-Max No-Limit Texas Hold'Em At 100BB Stack Depths. Frequencies Reflect Nash Equilibrium Postflop Playability And Combo Card Removal Effects."}
            </p>
          </div>
          <div className={styles.qa}>
            <h3 className={styles.question}>
              Can I Practice These Preflop Ranges Interactively?
            </h3>
            <p className="sd-tool-readout">
              Yes! Head To The <Link href="/hub/preflop-charts" className={styles.inlineLink}>Preflop Charts Lab</Link> To Drill These Ranges With Real-Time Feedback And Grading.
            </p>
          </div>
        </section>

        {/* Starting Hand Encyclopedia Cross-Links */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Starting Hand Strategy Guides In The {posData.abbrev} Opening Range
          </h2>
          <p className="sd-tool-readout">
            Explore Detailed Combinatoric Breakdowns, 3-Bet Responses, And Head-To-Head Equity Matchups For Key Hands Opened From {posData.name} ({posData.abbrev}):
          </p>
          <div className={styles.handLinks}>
            {STARTING_HANDS.filter((h) => (rfiMap[h.code]?.raise || 0) > 0).slice(0, 24).map((h) => (
              <Link
                key={h.slug}
                href={`/learn/hands/${h.slug}`}
                className="sd-button"
              >
                {h.code} ({h.name})
              </Link>
            ))}
            <Link
              href="/learn/hands"
              className="sd-button sd-primary"
            >
              All {STARTING_HANDS.length} Starting Hand Guides
            </Link>
          </div>
        </section>

        {/* Related Tools & Comparisons */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Poker Strategy Tools And Comparisons
          </h2>
          <div className="sd-tool-links">
            <Link href="/compare" className="sd-button">
              Compare Free Poker Tools Vs. Paid Software
            </Link>
            <Link href="/freerolls" className="sd-button sd-primary">
              Play Five Free Daily Poker Tournaments
            </Link>
            <Link href="/tools/poker-odds-calculator" className="sd-button">
              Poker Odds Calculator
            </Link>
            <Link href="/tools/icm-calculator" className="sd-button">
              Tournament ICM Calculator
            </Link>
            <Link href="/tools/pot-odds-calculator" className="sd-button">
              Pot Odds &amp; MDF Calculator
            </Link>
            <Link href="/tools/bankroll-calculator" className="sd-button">
              Bankroll &amp; Risk Of Ruin Calculator
            </Link>
          </div>
        </section>

        <FaqSection faqs={faqs} />

        {showCitationBox && (
          <CitationBacklinkBox
            title={`GTO Preflop Range Matrix: ${posData.name} (${posData.abbrev})`}
            canonicalUrl={`https://smarter.poker${canonicalPath}`}
            badgeType="gto"
            badgeLabel="100BB 6-Max GTO Matrix"
            badgeValue={`${posData.abbrev} Preflop Range`}
            summary={`${posData.desc} 6-Max No Limit Hold'em At 100 Big Blinds Depth.`}
            slug={`preflop-ranges-${posData.abbrev.toLowerCase()}`}
          />
        )}

        <AiPromptLauncher
          title={`GTO Preflop Range Matrix: ${posData.name} (${posData.abbrev})`}
          canonicalUrl={`https://smarter.poker${canonicalPath}`}
          markdownUrl={`https://smarter.poker${markdownPath}`}
        />
      </ToolPageShell>
    </>
  );
}
