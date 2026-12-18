/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  "WHAT BEATS WHAT?" INTERACTIVE TEXAS HOLD'EM SHOWDOWN & KICKER RESOLVER (/tools/who-wins-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Evaluates exact 7-card hands for Player 1 and Player 2 using a deterministic
 * 21-combination 5-card evaluator right in the component and outputs the Winning
 * Player (or Exact Split Pot Chop), Best 5-Card Hand & Rank Name, and Plain-English
 * Floor Ruling & Kicker Explanation.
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
import r2 from '../../src/components/tools/ToolPagesR2.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { renderWhoWinsCalculatorMarkdown } from '../../src/lib/seo/markdownIngestion.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { useRoomLabel, withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import {
  resolveHoldemShowdown,
  whoWinsReferenceRows,
  WHO_WINS_METHOD_LINE,
} from '../../src/lib/poker/tools/who-wins-calculator.mjs';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

const PRESET_SCENARIOS = [
  {
    id: 'counterfeit',
    label: 'Counterfeited Two Pair On Paired Board',
    board: 'Ks Kd 9h 9c 2s',
    p1: 'As 4d',
    p2: '7h 7c',
  },
  {
    id: 'broadway_split',
    label: 'Board Plays Ace-High Straight Split',
    board: 'As Kd Qh Jc Ts',
    p1: '9s 8s',
    p2: 'Ah 2h',
  },
  {
    id: 'flush_kicker',
    label: 'Flush Kicker Tie-Breaker',
    board: 'As Js 9s 4s 2d',
    p1: 'Ks 3c',
    p2: 'Qs Ts',
  },
  {
    id: 'full_house_over',
    label: 'Full House Over Full House',
    board: 'Qs Qh 8d 8c Ks',
    p1: 'Qd 2c',
    p2: 'Kh Kd',
  },
  {
    id: 'wheel_straight',
    label: 'Wheel A-2-3-4-5 Straight Vs Top Pair',
    board: 'Ac 4d 3h 2s Kd',
    p1: '5s 5c',
    p2: 'As Qs',
  },
];

// Every "Plays" string and ruling is computed by the shared showdown module.
const SHOWDOWN_BENCHMARK_TABLE = whoWinsReferenceRows();

const WHO_WINS_FAQS = [
  {
    question: 'How Many Cards Play At Showdown In Texas Holdem?',
    answer:
      'In Texas Holdem, Exactly Five Cards Form Your Final Hand From Any Combination Of Your Two Hole Cards And The Five Community Board Cards (You May Use Both Hole Cards, One Hole Card, Or Zero Hole Cards And Play The Board). A Sixth Or Seventh Card Never Breaks A Tie.',
  },
  {
    question: 'What Does It Mean When Your Two Pair Gets Counterfeited?',
    answer:
      'If You Hold A Pocket Pair Or Bottom Two Pair And The Community Board Pairs A Higher Rank On The Turn Or River, Your Lower Pair Becomes A Non-Playing 6th And 7th Card. An Opponent With A Single Higher Kicker Then Wins Using The Two Higher Board Pairs Plus Their Kicker.',
  },
  {
    question: 'Do Suits Ever Break A Tie Between Identical Hands In Texas Holdem?',
    answer:
      'No. Under Official TDA And Robert Rules Of Poker, All Four Suits (Spades, Hearts, Diamonds, And Clubs) Have Equal Value At Showdown. Two Identical Straights Or Board Flushes Always Split The Pot Equally.',
  },
];

function WhoWinsCalculatorPage() {
  // This page's room-count read (its venueStats prop, venueStatsContext).
  const roomLabel = useRoomLabel();
  const router = useRouter();
  const [boardInput, setBoardInput] = useState('Ks Kd 9h 9c 2s');
  const [p1Input, setP1Input] = useState('As 4d');
  const [p2Input, setP2Input] = useState('7h 7c');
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
    if (q.board) setBoardInput(String(q.board));
    if (q.p1) setP1Input(String(q.p1));
    if (q.p2) setP2Input(String(q.p2));
  }, [router.isReady, router.query]);

  useSolvedSpotUrlSync({
    board: boardInput,
    p1: p1Input,
    p2: p2Input,
  });

  const showdown = useMemo(() => {
    const r = resolveHoldemShowdown({ board: boardInput, hands: [p1Input, p2Input] });
    if (!r.valid) {
      return { valid: false, winnerBanner: r.error };
    }
    const [best1, best2] = r.players;
    const p1HandStr = best1.best5Display;
    const p2HandStr = best2.best5Display;

    let winnerBanner = 'Exact Split Pot Chop';
    let rulingExplanation = `Both Players Play Identical 5-Card Ranks (${best1.categoryName}). Under Official TDA Rules, Only The Best 5 Cards Count And The Pot Is Split Equally.`;

    if (r.winner === 0) {
      winnerBanner = 'Player 1 Wins The Pot';
      rulingExplanation =
        best1.category !== best2.category
          ? `Player 1 Wins With ${best1.categoryName} (${p1HandStr}), Which Ranks Higher Than Player 2's ${best2.categoryName} (${p2HandStr}).`
          : `Both Players Hold The Same Hand Category, But Player 1 Wins On Higher Rank/Kicker Tie-Breaker: ${best1.categoryName} (${p1HandStr}) Defeats ${best2.categoryName} (${p2HandStr}).`;
    } else if (r.winner === 1) {
      winnerBanner = 'Player 2 Wins The Pot';
      rulingExplanation =
        best1.category !== best2.category
          ? `Player 2 Wins With ${best2.categoryName} (${p2HandStr}), Which Ranks Higher Than Player 1's ${best1.categoryName} (${p1HandStr}).`
          : `Both Players Hold The Same Hand Category, But Player 2 Wins On Higher Rank/Kicker Tie-Breaker: ${best2.categoryName} (${p2HandStr}) Defeats ${best1.categoryName} (${p1HandStr}).`;
    }

    return {
      valid: true,
      boardDisplay: r.boardDisplay,
      p1Display: best1.holeDisplay,
      p2Display: best2.holeDisplay,
      p1Best5: p1HandStr,
      p2Best5: p2HandStr,
      p1RankName: best1.categoryName,
      p2RankName: best2.categoryName,
      winnerBanner,
      rulingExplanation: `${rulingExplanation} ${WHO_WINS_METHOD_LINE}`,
    };
  }, [boardInput, p1Input, p2Input]);

  const handleCopyScenarioLink = () => {
    if (typeof window === 'undefined' || !navigator?.clipboard) return;
    const shareUrl = `${window.location.origin}/tools/who-wins-calculator?board=${encodeURIComponent(boardInput)}&p1=${encodeURIComponent(p1Input)}&p2=${encodeURIComponent(p2Input)}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const canonicalPath = '/tools/who-wins-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = '"What Beats What?" Interactive Texas Hold\'em Showdown & Kicker Resolver';
  const pageDesc =
    'Resolve Any 7-Card Texas Holdem Showdown Dispute With Exact 5-Card Hand Evaluation, Kicker Tie-Breakers, Counterfeited Two-Pair Rulings, And Split Pot Checks.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: pageTitle,
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Showdown & Kicker Resolver',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['What Beats What Showdown Resolver', canonicalPath],
      ],
      faqs: WHO_WINS_FAQS,
      howTo: {
        name: 'How To Resolve A Texas Holdem Showdown And Kicker Tie-Breaker',
        description: pageDesc,
        steps: [
          {
            name: 'Enter The Five Community Board Cards Or Choose A Classic Dispute Preset',
            text: 'Type Five Community Cards Such As Ks Kd 9h 9c 2s Or Select One Of The Five Tricky Showdown Presets.',
          },
          {
            name: 'Input Player 1 And Player 2 Hole Cards',
            text: 'Enter Both Hole Cards For Player 1 And Player 2 Using Rank And Suit Shorthand.',
          },
          {
            name: 'Read The Exact Best 5-Card Hands And Official Floor Kicker Ruling',
            text: 'Verify Which 5 Cards Play For Each Seat And Whether One Player Wins Or The Pot Splits.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const isEmbed = isEmbedQuery(router.query?.embed);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> In Texas Holdem, Only The <strong>Best 5 Cards Out Of 7</strong> Count At Showdown. A 6th Or 7th Card Never Breaks A Tie, Suits Have Equal Rank, And Pairing The Board Higher Than Your Pocket Pair <strong>Counterfeits</strong> Your Lower Pair So The Highest Single Kicker Wins.
    </p>
  );

  return (
    <>
      <SEOHead
        title="What Beats What? Hold'em Showdown Resolver"
        description="Resolve Any 7-Card Texas Holdem Showdown Dispute With Exact 5-Card Hand Evaluation, Kicker Tie-Breakers, Counterfeited Two-Pair Rulings, And Split Pot Checks."
        canonical="/tools/who-wins-calculator"
        jsonLd={schema}
      />

      <ToolPageShell
        slug="who-wins-calculator"
        crumb="What Beats What Showdown Resolver"
        heading="What Beats What? Interactive Texas Holdem Showdown & Kicker Resolver"
        helpAnswer={directAnswer}
        faqs={WHO_WINS_FAQS}
        intro={isEmbed ? null : (
          <>
            {directAnswer}
            <div className="sd-tool-actions">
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
            toolTitle="What Beats What? Hold'em Showdown Resolver"
            toolPath={canonicalPath}
            summaryText={`Board [${boardInput}] | P1 (${p1Input}) Vs P2 (${p2Input}): ${showdown.winnerBanner}`}
            presets={[
              { id: 'counterfeit_2p', label: 'Counterfeited Two Pair (Ks Kd 9h 9c 2s: As 4d Vs 7h 7c)', board: 'Ks Kd 9h 9c 2s', p1: 'As 4d', p2: '7h 7c' },
              { id: '5card_chop', label: '5-Card Kicker Split Pot (As Kd Qc Jd 2h: Ah 8s Vs Ac 6d)', board: 'As Kd Qc Jd 2h', p1: 'Ah 8s', p2: 'Ac 6d' },
              { id: 'flush_kicker', label: '6-Card Flush Tie-Breaker (As Ks 9s 4s 2d: Qs 3h Vs Js Tc)', board: 'As Ks 9s 4s 2d', p1: 'Qs 3h', p2: 'Js Tc' },
            ]}
            onSelectPreset={(p) => {
              setBoardInput(p.board);
              setP1Input(p.p1);
              setP2Input(p.p2);
            }}
          />
        )}

        <section
          aria-label="Interactive Showdown And Kicker Resolver"
          className="sd-panel sd-tool-panel"
        >
          <div className="sd-tool-panel-head">
            <h2 className="sd-section-title">
              Interactive 7-Card Showdown &amp; Kicker Evaluator
            </h2>
            <button
              type="button"
              onClick={handleCopyScenarioLink}
              className="sd-button sd-primary"
            >
              {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
            </button>
          </div>

          {/* Preset Showdown Scenarios */}
          <div className="sd-calc-share">
            <p className="sd-calc-share-label">
              Quick-Load Tricky Showdown Scenarios
            </p>
            <div className="sd-calc-presets">
              {PRESET_SCENARIOS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="sd-button"
                  aria-pressed={boardInput === preset.board}
                  onClick={() => {
                    setBoardInput(preset.board);
                    setP1Input(preset.p1);
                    setP2Input(preset.p2);
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">5 Community Board Cards</span>
              <input
                className="sd-input"
                type="text"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                value={boardInput}
                onChange={(e) => setBoardInput(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Player 1 Hole Cards</span>
              <input
                className="sd-input"
                type="text"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                value={p1Input}
                onChange={(e) => setP1Input(e.target.value)}
              />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Player 2 Hole Cards</span>
              <input
                className="sd-input"
                type="text"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                value={p2Input}
                onChange={(e) => setP2Input(e.target.value)}
              />
            </label>
          </div>

          {showdown.valid ? (
            <>
              <div className="sd-tool-metrics" aria-live="polite">
                <div className="sd-metric">
                  <span className="sd-metric-label">
                    Official Showdown Outcome
                  </span>
                  <span className={'sd-metric-value sd-emphasis sd-metric-status'}>
                    {showdown.winnerBanner}
                  </span>
                  <span className="sd-metric-note">
                    Board: {showdown.boardDisplay}
                  </span>
                </div>

                <div className="sd-metric">
                  <span className="sd-metric-label">
                    Player 1 Best 5-Card Hand ({showdown.p1Display})
                  </span>
                  <span className={r2.metricText}>
                    {showdown.p1RankName}
                  </span>
                  <span className="sd-metric-note">
                    Playing 5 Cards: {showdown.p1Best5}
                  </span>
                </div>

                <div className="sd-metric">
                  <span className="sd-metric-label">
                    Player 2 Best 5-Card Hand ({showdown.p2Display})
                  </span>
                  <span className={r2.metricText}>
                    {showdown.p2RankName}
                  </span>
                  <span className="sd-metric-note">
                    Playing 5 Cards: {showdown.p2Best5}
                  </span>
                </div>
              </div>

              <div className={r2.sub}>
                <p className={r2.subTitle}>
                  Plain-English Floor Ruling &amp; Kicker Explanation
                </p>
                <p>
                  {showdown.rulingExplanation}
                </p>
              </div>
            </>
          ) : (
            <div className={r2.error} role="alert">
              {showdown.winnerBanner}
            </div>
          )}
        </section>

        {!isEmbed && (
          <>
            <SmarterCalculatorSaveBar
              toolSlug="who-wins-calculator"
              toolName="Showdown & Kicker Resolver"
              eyebrow="Free Showdown Cloud Sync"
              title="Save This Showdown & Kicker Ruling Free"
              description="Save 7-Card Hand Rulings, Split-Pot Checks & Tricky Kicker Disputes To Your Free Cloud Library."
              ctaLabel="Save Showdown Spot Free"
              summaryText={`Board [${boardInput}] | P1 (${p1Input}) Vs P2 (${p2Input}): ${showdown.winnerBanner}`}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-who-wins-calculator"
              redirectPath={canonicalPath}
            />
          </>
        )}

        {/* Reference Matrix */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Classic Showdown &amp; Kicker Dispute Reference Matrix
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack sd-stack-text">
              <caption>
                Official 5-Card Showdown Rulings For Counterfeited Two Pairs, Board Straights, And Flush Kickers
              </caption>
              <thead>
                <tr>
                  <th scope="col">Showdown Scenario</th>
                  <th scope="col">Player 1 Hand</th>
                  <th scope="col">Player 2 Hand</th>
                  <th scope="col">Official Floor Ruling</th>
                </tr>
              </thead>
              <tbody>
                {SHOWDOWN_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.scenario}>
                    <td className="sd-cell-head" data-label="Showdown Scenario">{row.scenario}</td>
                    <td className="sd-cell-value" data-label="Player 1 Hand">{row.p1Hand}</td>
                    <td className="sd-cell-value" data-label="Player 2 Hand">{row.p2Hand}</td>
                    <td data-label="Official Floor Ruling">{row.ruling}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Rules, Hand Rankings &amp; Equity Tools
          </h2>
          <div className="sd-tool-links">
            <Link href="/learn/poker-hand-rankings" className="sd-button sd-primary">
              Official Poker Hand Rankings Cheat Sheet
            </Link>
            <Link href="/tools/poker-odds-calculator" className="sd-button">
              Multiway Poker Odds Calculator
            </Link>
            <Link href="/tools/side-pot-calculator" className="sd-button">
              Multi-Way Side Pot Calculator
            </Link>
            <Link href="/rules" className="sd-button">
              30 Official TDA Floor Rulings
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
              title="Master Showdown Rules & Unlock 107 Free GTO Games"
              description={`Create A Free Smarter.Poker Account To Drill Hand Strength, Track Sessions, And Find ${roomLabel} Live Poker Rooms.`}
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/who-wins-calculator&src=who-wins"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/who-wins-calculator"
            />

            <FaqSection faqs={WHO_WINS_FAQS} />

            <CitationBacklinkBox
              title="What Beats What? Hold'em Showdown Resolver"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="Showdown & Kicker Engine"
              badgeValue="7-Card Best-5 Evaluator"
              summary="Deterministic 7-Card Showdown Evaluator Resolving Counterfeited Two Pairs, Kicker Tie-Breakers, And Split Pot Chops."
              slug="who-wins-calculator"
            />

            <AiPromptLauncher
              title="What Beats What? Hold'em Showdown Resolver"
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
    const md = renderWhoWinsCalculatorMarkdown({
      board: query?.board,
      p1: query?.p1,
      p2: query?.p2,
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
  return { props: { venueStats: await getVenueStatsProps() } };
}

// The venueStats prop is the room-count read every component on this page states.
export default withPageVenueStats(WhoWinsCalculatorPage);
