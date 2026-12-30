/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  HOME GAME CHIP SET & SETUP CALCULATOR (/tools/home-game-kit)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive home game chip set denomination breakdown calculator for 300, 500,
 * and 1,000 piece sets with starting tube distributions, color-up schedules,
 * and a print-ready House Rules & Official Hand Rankings reference card.
 *
 * House style: Title Case, zero em dashes, #SmarterCasinoRealism theme.
 */

import { safeCopyToClipboard } from '../../src/lib/clipboard';
import React, { useState, useEffect, useMemo } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../src/components/seo/SEOHead';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import HomeGameSeoFooterKit from '../../src/components/home-games/HomeGameSeoFooterKit';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';
import SmarterCalculatorSaveBar from '../../src/components/seo/SmarterCalculatorSaveBar';
import CalculatorShareAndPresets from '../../src/components/tools/CalculatorShareAndPresets';
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import r3 from '../../src/components/tools/ToolPagesR3.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { renderHomeGameKitMarkdown } from '../../src/lib/seo/markdownIngestion.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  CHIP_KIT_PRESETS,
  CHIP_SET_SIZES,
  HOME_GAME_KIT_DEFAULTS,
  HOME_GAME_KIT_MODEL_LINE,
  computeHomeGameKit,
  handClassOdds,
  homeGameKitSummary,
  normalizeKitInputs,
} from '../../src/lib/poker/tools/home-game-kit.mjs';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';
import { HOME_GAME_CURRENCIES, formatHomeGameMoney } from '../../src/lib/home-games/homeGameSolvers.mjs';

// Solved tubes, labels and stack values come from the shared module.
const STAKE_PRESETS = CHIP_KIT_PRESETS;
const PAGE_SEATS = { minPlayers: 4, maxPlayers: 10 };

// Names and examples are definitions; the odds are counted from the deck by
// handClassOdds for both a 5-card deal and the best 5 of 7 cards.
const PRINTABLE_HAND_RANKINGS = [
  { key: 'royalFlush', rank: '1. Royal Flush', example: 'A-K-Q-J-10 All Same Suit' },
  { key: 'straightFlush', rank: '2. Straight Flush', example: '9-8-7-6-5 All Same Suit' },
  { key: 'fourOfAKind', rank: '3. Four Of A Kind (Quads)', example: 'Q-Q-Q-Q-4' },
  { key: 'fullHouse', rank: '4. Full House (Boat)', example: 'J-J-J-8-8' },
  { key: 'flush', rank: '5. Flush', example: 'Any Five Cards Same Suit' },
  { key: 'straight', rank: '6. Straight', example: '10-9-8-7-6 Mixed Suits' },
  { key: 'threeOfAKind', rank: '7. Three Of A Kind (Trips/Set)', example: '7-7-7-K-2' },
  { key: 'twoPair', rank: '8. Two Pair', example: 'A-A-9-9-K' },
  { key: 'onePair', rank: '9. One Pair', example: '10-10-A-Q-5' },
  { key: 'highCard', rank: '10. High Card', example: 'A-K-J-8-4 Unpaired Rainbow' },
].map((h) => ({ ...h, odds5: handClassOdds(h.key, 5), odds7: handClassOdds(h.key, 7) }));

const HOME_GAME_KIT_FAQS = [
  {
    question: 'What Size Poker Chip Set Do You Need For An 8-Player Home Game?',
    answer:
      'A 500-Piece Poker Chip Set Is The Gold Standard For A Single-Table 6-To-10 Player Home Game. Issuing 30 To 35 Physical Chips Per Player Requires Roughly 280 Starting Chips For 8 Players, Leaving Over 200 High-Denomination Chips In The Bank For Rebuys, Add-Ons, And Tournament Color-Ups.',
  },
  {
    question: 'How Many Denominations Should You Put On A Cash Game Table?',
    answer:
      'Never Put More Than 3 Active Chip Denominations On A Cash Game Table At Once, With A 4x Or 5x Ratio Between Denominations (For Example: $0.25, $1.00, And $5.00 For Micro-Stakes, Or $1, $5, And $25 For $1/$2 Cash). Intermediate Denominations Like $2 Or $10 Slow Down Pot Counting And Create Unnecessary Change-Making.',
  },
  {
    question: 'What Are The Most Important House Rules To Post Before Dealing A Home Game?',
    answer:
      'Every Home Game Should Clearly State: (1) Table Stakes Only (No Reaching Into Pockets Mid-Hand), (2) Verbal Declarations Of Call, Raise, Or All-In Are Binding, (3) One-Chip Call Rule (A Single Oversized Chip Thrown In Without Saying Raise Is Always A Call), And (4) Exact Rebuy Cutoff Time Or Cash Game Notice Before Cashing Out.',
  },
];

export default function HomeGameKitPage({
  initialFormat = HOME_GAME_KIT_DEFAULTS.format,
  initialPlayers = HOME_GAME_KIT_DEFAULTS.players,
  initialChipSetSize = HOME_GAME_KIT_DEFAULTS.set,
  initialPreset = HOME_GAME_KIT_DEFAULTS.preset,
}) {
  const router = useRouter();
  const [gameFormat, setGameFormat] = useState(initialFormat);
  const [players, setPlayers] = useState(initialPlayers);
  const [chipSetSize, setChipSetSize] = useState(initialChipSetSize);
  const [presetKey, setPresetKey] = useState(initialPreset);
  const [copying, setCopying] = useState(false);
  const [manualCopy, setManualCopy] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [currency, setCurrency] = useState('USD');

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query;
    if (q.format !== undefined) {
      const f = String(q.format).toLowerCase() === 'tournament' ? 'tournament' : 'cash';
      setGameFormat(f);
    }
    if (q.players !== undefined) setPlayers(normalizeKitInputs({ players: q.players }, PAGE_SEATS).players);
    if (q.set !== undefined) {
      const s = Number(q.set);
      if (CHIP_SET_SIZES.includes(s)) setChipSetSize(s);
    }
    if (q.preset !== undefined && STAKE_PRESETS[String(q.preset)]) {
      setPresetKey(String(q.preset));
      setGameFormat(STAKE_PRESETS[String(q.preset)].format);
    }
  }, [router.isReady, router.query]);

  useSolvedSpotUrlSync({
    format: gameFormat,
    players,
    set: chipSetSize,
    preset: presetKey,
  });

  const handleFormatChange = (newFormat) => {
    setGameFormat(newFormat);
    if (newFormat === 'cash' && STAKE_PRESETS[presetKey]?.format !== 'cash') {
      setPresetKey('cash-1-2');
    } else if (newFormat === 'tournament' && STAKE_PRESETS[presetKey]?.format !== 'tournament') {
      setPresetKey('t10000');
    }
  };

  const kitMetrics = useMemo(() => {
    // All arithmetic lives in src/lib/poker/tools/home-game-kit.mjs.
    const kit = computeHomeGameKit(
      {
        players,
        set: CHIP_SET_SIZES.includes(Number(chipSetSize)) ? Number(chipSetSize) : HOME_GAME_KIT_DEFAULTS.set,
        preset: presetKey,
      },
      PAGE_SEATS
    );
    const activePreset = kit.preset;
    const rows = kit.rows.map((r) => ({
      ...r,
      recommendedSetCount: r.setCount,
      playerSubValue:
        activePreset.format === 'cash' ? formatHomeGameMoney(r.subValue, currency) : `T${r.subValue.toLocaleString('en-US')}`,
    }));

    return {
      safePlayers: kit.players,
      safeSetSize: kit.setSize,
      activePreset,
      chipsPerPlayer: kit.chipsPerPlayer,
      totalStartingChipsIssued: kit.totalIssued,
      remainingBankReserveChips: kit.reserveChips,
      fits: kit.fits,
      shortfallChips: kit.shortfallChips,
      maxPlayersSupported: kit.maxPlayersSupported,
      summary: homeGameKitSummary(kit),
      rows,
    };
  }, [players, chipSetSize, presetKey, currency]);

  const handleCopyScenarioLink = async () => {
    const shareUrl = `${window.location.origin}/tools/home-game-kit?format=${gameFormat}&players=${kitMetrics.safePlayers}&set=${kitMetrics.safeSetSize}&preset=${kitMetrics.activePreset.id}`;
    setCopying(true);
    setCopiedLink(false);
    const copied = await safeCopyToClipboard(shareUrl);
    setCopying(false);
    setManualCopy(copied ? '' : shareUrl);
    if (!copied) return;
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const canonicalPath = '/tools/home-game-kit';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageDesc =
    'Calculate Optimal Poker Chip Set Denomination Breakdowns For 300, 500, And 1000 Piece Sets With Printable Home Game Rules And Hand Rankings.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker Home Game Chip Set & Setup Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Home Game Chip Distribution & Setup Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Home Game Chip Set Calculator', canonicalPath],
      ],
      faqs: HOME_GAME_KIT_FAQS,
      howTo: {
        name: 'How To Set Up A Poker Home Game Chip Set And Starting Stacks',
        description: pageDesc,
        steps: [
          {
            name: 'Choose Cash Game Or Single-Table Tournament Format',
            text: 'Select Your Preferred Format And Starting Stake Preset ($0.25/$0.50 Cash, $1/$2 Cash, T10,000, Or T25,000 Deepstack).',
          },
          {
            name: 'Input Total Players (4 To 10) And Chip Case Size (300, 500, Or 1,000)',
            text: 'Calculate Exact Per-Player Starting Chip Tube Counts And Bank Rebuy Reserves.',
          },
          {
            name: 'Print Or Share The House Rules And Hand Rankings Reference Card',
            text: 'Copy Your Shareable Home Game Setup Link For Your Group Chat And Display The Official Hand Rankings Card.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const isEmbed = isEmbedQuery(router.query?.embed);
  const homeGameHandoffHref = useMemo(() => {
    const presetBuyInMap = {
      'cash-25-50': 50,
      'cash-1-2': 200,
      t10000: 40,
      t25000: 60,
    };
    const estimatedBuyIn = presetBuyInMap[kitMetrics.activePreset.id] || (gameFormat === 'cash' ? 100 : 40);
    const cleanPresetLabel = String(kitMetrics.activePreset.label || (gameFormat === 'cash' ? 'Cash Home Game' : 'Home Tournament')).replace(/[\u2013\u2014]/g, '-');
    const handoffTitle = `${kitMetrics.safePlayers}-Player ${cleanPresetLabel}`;
    return `/start/home-game?players=${encodeURIComponent(String(kitMetrics.safePlayers))}&buyIn=${encodeURIComponent(String(estimatedBuyIn))}&title=${encodeURIComponent(handoffTitle)}`;
  }, [kitMetrics.safePlayers, kitMetrics.activePreset, gameFormat]);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> For An 8-Player Home Game, A <strong>500-Piece Poker Chip Set</strong> Configured With <strong>30 To 36 Physical Chips Per Player Across 3 Active Denominations</strong> Ensures Fast Dealing Without Change-Making Bottlenecks While Reserving Over 200 High-Value Chips In The Bank For Rebuys And Color-Ups.
    </p>
  );

  return (
    <>
      <SEOHead
        title="Home Game Chip Set & Setup Calculator"
        description="Calculate Optimal Poker Chip Set Denomination Breakdowns For 300, 500, And 1000 Piece Sets With Printable Home Game Rules And Hand Rankings."
        canonical="/tools/home-game-kit"
        jsonLd={schema}
      />
      <Head>
        <link
          rel="alternate"
          type="application/rss+xml"
          title="Home Game Chip Set Calculator RSS - Smarter.Poker"
          href="https://smarter.poker/api/feeds/home-games.xml"
        />
        <link
          rel="alternate"
          type="application/feed+json"
          title="Home Game Chip Set Calculator JSON Feed - Smarter.Poker"
          href="https://smarter.poker/api/feeds/home-games.json"
        />
      </Head>

      <ToolPageShell
        slug="home-game-kit"
        crumb="Home Game Chip Set & Setup Calculator"
        heading="Home Game Chip Set & Setup Calculator"
        helpAnswer={directAnswer}
        faqs={HOME_GAME_KIT_FAQS}
        embed={isEmbed}
        intro={isEmbed ? null : directAnswer}
      >
        {!isEmbed && (
          <CalculatorShareAndPresets
            toolTitle="Home Game Chip Set And Setup Calculator"
            toolPath={canonicalPath}
            summaryText={kitMetrics.summary}
            presets={[
              { id: 'p_cash_25_50', label: '$0.25/$0.50 Micro Cash (8 Players / 500 Set)', format: 'cash', players: 8, set: 500, preset: 'cash-25-50' },
              { id: 'p_cash_1_2', label: '$1/$2 Standard Cash (9 Players / 500 Set)', format: 'cash', players: 9, set: 500, preset: 'cash-1-2' },
              { id: 'p_t10k', label: 'T10,000 Single-Table MTT (9 Players / 500 Set)', format: 'tournament', players: 9, set: 500, preset: 't10000' },
              { id: 'p_t25k', label: 'T25,000 Deepstack MTT (10 Players / 1000 Set)', format: 'tournament', players: 10, set: 1000, preset: 't25000' },
            ]}
            onSelectPreset={(p) => {
              setGameFormat(p.format);
              setPlayers(p.players);
              setChipSetSize(p.set);
              setPresetKey(p.preset);
            }}
          />
        )}

        <style
          dangerouslySetInnerHTML={{
            __html: `
            @media print {
              nav, footer, button, [aria-label="Cite Or Link To This Research"], [aria-label="Verify Or Analyze With AI Assistants"], [data-header-stack] {
                display: none !important;
              }
              body, main, div, article, section, header, table, th, td {
                background: #ffffff !important;
                color: #0f172a !important;
                border-color: #cbd5e1 !important;
              }
              .sd-calc-share, .sd-tool-related, .sd-ai-launcher {
                display: none !important;
              }
              [data-tool-shell] * {
                color: #0f172a !important;
                background: transparent !important;
                border-image: none !important;
                box-shadow: none !important;
                text-shadow: none !important;
              }
              [data-tool-shell] :is(.sd-panel, .sd-metric, .sd-input, .sd-select, .sd-button) {
                border: 1px solid #cbd5e1 !important;
                background: #ffffff !important;
              }
            }
          `,
          }}
        />

        <div className={'sd-panel sd-calc-qr ' + r3.qrRow}>
          <span className="sd-calc-qr-code">
            {/* Fixed 64px QR, served by our own API; next/image adds nothing here. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/api/seo/qr?path=%2Ftools%2Fhome-game-kit"
              alt="Scannable QR Code For Home Game Chip Set And Setup Calculator"
              width="64"
              height="64"
            />
          </span>
          <div className="sd-calc-qr-copy">
            <p className="sd-calc-qr-title">
              Scan For Home Game Chip Kit &amp; Floor Rules
            </p>
            <p className="sd-calc-qr-url">
              {canonicalUrl}
            </p>
          </div>
        </div>

        {/* Interactive Chip Set Builder */}
        <section className="sd-panel sd-tool-panel" aria-label="Interactive Home Game Chip Set Calculator">
          <div className="sd-tool-panel-head">
            <h2 className="sd-section-title">
              Interactive Per-Player Starting Tube &amp; Case Allocation Solver ({currency})
            </h2>
            <label className="sd-field">
              <span className="sd-field-label">Display Currency</span>
              <select
                className="sd-input"
                aria-label="Display Currency"
                data-testid="home-game-kit-currency-select"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                {Object.values(HOME_GAME_CURRENCIES).map((c) => (
                  <option key={c.code} value={c.code}>{c.label}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="sd-button sd-primary"
              disabled={copying}
              onClick={handleCopyScenarioLink}
            >
              {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
            </button>
          </div>

          {manualCopy && (
            <label role="status" className="sd-tool-field">
              Copy Manually
              <textarea className="sd-field w-full" rows={3} readOnly value={manualCopy} onFocus={(e) => e.target.select()} />
            </label>
          )}

          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Game Format</span>
              <select
                className="sd-select"
                value={gameFormat}
                onChange={(e) => handleFormatChange(e.target.value)}
              >
                <option value="cash">Cash Game</option>
                <option value="tournament">Single-Table Tournament</option>
              </select>
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Total Players (4 To 10)</span>
              <select
                className="sd-select"
                value={players}
                onChange={(e) => setPlayers(Number(e.target.value))}
              >
                {[4, 5, 6, 7, 8, 9, 10].map((num) => (
                  <option key={num} value={num}>
                    {num} Players
                  </option>
                ))}
              </select>
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Chip Set Size</span>
              <select
                className="sd-select"
                value={chipSetSize}
                onChange={(e) => setChipSetSize(Number(e.target.value))}
              >
                <option value={300}>300 Chips</option>
                <option value={500}>500 Chips</option>
                <option value={1000}>1,000 Chips</option>
              </select>
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Stakes / Starting Stack Preset</span>
              <select
                className="sd-select"
                value={presetKey}
                onChange={(e) => {
                  const nextKey = e.target.value;
                  setPresetKey(nextKey);
                  if (STAKE_PRESETS[nextKey]) {
                    setGameFormat(STAKE_PRESETS[nextKey].format);
                  }
                }}
              >
                <option value="cash-25-50">$0.25/$0.50 Cash</option>
                <option value="cash-1-2">$1/$2 Cash</option>
                <option value="t10000">T10,000 Tournament</option>
                <option value="t25000">T25,000 Deepstack</option>
              </select>
            </label>
          </div>

          {/* KPI Cards */}
          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Per-Player Starting Stack</span>
              <span className="sd-metric-value sd-emphasis">{kitMetrics.activePreset.stackValue}</span>
              <span className="sd-metric-note">{kitMetrics.chipsPerPlayer} Physical Chips Per Player Tube</span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Starting Chips On Table ({kitMetrics.safePlayers} Seats)</span>
              <span className="sd-metric-value">{kitMetrics.totalStartingChipsIssued}<span className="sd-metric-unit">Chips Issued</span></span>
              <span className="sd-metric-note">Out Of {kitMetrics.safeSetSize.toLocaleString('en-US')} Total Set Pieces</span>
            </div>

            <div className={'sd-metric ' + (kitMetrics.fits ? '' : r3.shortfall)}>
              <span className="sd-metric-label">
                {kitMetrics.fits ? 'Bank Reserve For Rebuys & Color-Up' : 'Chip Set Shortfall'}
              </span>
              <span className="sd-metric-value">
                {kitMetrics.fits
                  ? <>{kitMetrics.remainingBankReserveChips}<span className="sd-metric-unit">Reserve Chips</span></>
                  : <>{kitMetrics.shortfallChips}<span className="sd-metric-unit">Chips Short</span></>}
              </span>
              <span className="sd-metric-note">
                {kitMetrics.fits
                  ? 'Supports Reloads & Late Entrants'
                  : `This Set Seats ${kitMetrics.maxPlayersSupported} Players At Most. Use A Larger Set.`}
              </span>
            </div>
          </div>

          {/* Starting Chip Tube Breakdown Table */}
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Per-Player Starting Chip Tube Breakdown, Total Set Allocation ({kitMetrics.safeSetSize} Chips), And Color-Up Schedule
              </caption>
              <thead>
                <tr>
                  <th scope="col">Chip Color &amp; Denomination</th>
                  <th scope="col">Chips Per Player Tube</th>
                  <th scope="col">Stack Sub-Value</th>
                  <th scope="col">Total Issued ({kitMetrics.safePlayers} Players)</th>
                  <th scope="col">Recommended Set Count (Of {kitMetrics.safeSetSize.toLocaleString('en-US')})</th>
                  <th scope="col">Color-Up &amp; Bank Usage</th>
                </tr>
              </thead>
              <tbody>
                {kitMetrics.rows.map((row) => (
                  <tr key={row.color}>
                    <td className="sd-cell-head" data-label="Chip Color & Denomination">{row.color}</td>
                    <td className="sd-cell-emphasis" data-label="Chips Per Player Tube">{row.tubeQty}x Chips</td>
                    <td className="sd-cell-value" data-label="Stack Sub-Value">{row.playerSubValue}</td>
                    <td data-label={`Total Issued (${kitMetrics.safePlayers} Players)`}>{row.issuedTotal} Chips</td>
                    <td className="sd-cell-emphasis" data-label={`Recommended Set Count (Of ${kitMetrics.safeSetSize.toLocaleString('en-US')})`}>{row.recommendedSetCount} Chips</td>
                    <td data-label="Color-Up & Bank Usage">{row.colorUp}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="sd-tool-note">
            {HOME_GAME_KIT_MODEL_LINE}
          </p>
        </section>

        {!isEmbed && (
          <>
            <SmarterCalculatorSaveBar
              toolSlug="home-game-kit"
              toolName="Home Game Chip Set & Setup Calculator"
              eyebrow="Free Chip Kit Cloud Sync"
              title="Save This Home Game Chip Breakdown Free"
              description="Keep Starting Stack Denominations, Bank Reserves & Rebuy Chip Counts Synced In Your Free Account."
              ctaLabel="Save Chip Kit Free"
              summaryText={kitMetrics.summary}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-home-game-kit"
              redirectPath={canonicalPath}
            />
          </>
        )}

        {/* Print-Ready Home Game House Rules & Official Hand Rankings Card */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Print-Ready Home Game House Rules &amp; Official Hand Rankings Reference Card
          </h2>
          {!isEmbed && (
            <div className="sd-tool-links">
              <button
                type="button"
                data-testid="print-chip-values-table-tent"
                className="sd-button sd-primary"
                onClick={() => {
                  if (typeof window !== 'undefined' && typeof window.print === 'function') {
                    window.print();
                  }
                }}
              >
                Print Chip Values &amp; House Rules Table Tent
              </button>
              <span className="sd-tool-note">
                Prints Your Exact Chip Denominations, Floor Rules &amp; Official Hand Rankings For The Felt
              </span>
            </div>
          )}
          <div className={r3.cards}>
            <div className={r3.card}>
              <h3 className={r3.cardTitle}>
                Core RROP &amp; TDA Home Game Floor Rules
              </h3>
              <ul className={r3.rules}>
                <li><strong>Table Stakes Only:</strong> Only Chips On The Table At The Start Of A Hand May Be Bet. Reload Between Hands Only.</li>
                <li><strong>One-Chip Call Rule:</strong> Tossing A Single Oversized Chip Into The Pot Without Verbally Declaring &quot;Raise&quot; Is Always A Call.</li>
                <li><strong>No String Bets:</strong> Announce Your Raise Size Verbally Or Push All Chips Forward In One Continuous Motion.</li>
                <li><strong>Cards Speak At Showdown:</strong> Reading Your Hand Misleadingly Does Not Void The Actual Best Five-Card Hand Shown Face Up.</li>
                <li><strong>30-Minute Cash-Out Notice:</strong> In Friendly Cash Games, Announce Your Departure 30 Minutes Before Racking Up A Big Stack.</li>
              </ul>
            </div>

            <div className={r3.card}>
              <h3 className={r3.cardTitle}>
                Official 10-Tier Poker Hand Rankings (High To Low)
              </h3>
              <div className="sd-tool-table-frame">
                <table className="sd-tool-table sd-stack">
                  <thead>
                    <tr>
                      <th scope="col">Hand Rank</th>
                      <th scope="col">5-Card Example</th>
                      <th scope="col">5-Card Odds (Dealt)</th>
                      <th scope="col">7-Card Odds (Best 5 Of 7)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {PRINTABLE_HAND_RANKINGS.map((h) => (
                      <tr key={h.rank}>
                        <td className="sd-cell-head" data-label="Hand Rank">{h.rank}</td>
                        <td data-label="5-Card Example">{h.example}</td>
                        <td className="sd-cell-emphasis" data-label="5-Card Odds (Dealt)">{h.odds5}</td>
                        <td className="sd-cell-value" data-label="7-Card Odds (Best 5 Of 7)">{h.odds7}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>

        {/* Cross-Links */}
        {!isEmbed && (
          <section className="sd-panel sd-tool-related" aria-label="Live Home Game TV Clock And QR Handoff">
            <div className="sd-card">
              <h2 className="sd-section-title">
                Run This {kitMetrics.safePlayers}-Player {kitMetrics.activePreset.label} Setup Live
              </h2>
              <p className="sd-tool-readout">
                Send Your {kitMetrics.safePlayers}-Seat {kitMetrics.safeSetSize}-Chip Allocation Straight Into A Full-Screen Smart TV Blind Clock, Mobile QR Check-In, And Printable 4-Up Table Tents.
              </p>
              <div className="sd-tool-links">
                <Link href={homeGameHandoffHref} className="sd-button sd-primary">
                  Launch This Setup On A Live TV Clock &amp; Printable QR Tents
                </Link>
              </div>
            </div>
          </section>
        )}
        {!isEmbed && (
          <NextStepSessionChain
            heading="Continue Your Home Game Setup"
            steps={[
              { href: '/tools/home-game-director', label: 'Launch Free Blind Clock & Cash Calculator' },
              { href: '/club-commander/home-game-templates', label: 'Print Rules & Invite Templates' },
              { href: '/club-commander/home-game-qr-poster', label: 'Build Free QR Table Poster' },
              { href: '/hub/home-games/in', label: 'Browse Home Games By State' },
            ]}
          />
        )}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Home Game &amp; Tournament Director Tools
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/blind-structure-calculator" className="sd-button sd-primary">
              Tournament Blind Structure Generator
            </Link>
            <Link href="/tools/payout-calculator" className="sd-button">
              Prize Pool &amp; Payout Calculator
            </Link>
            <Link href="/tools/side-pot-calculator" className="sd-button">
              Multi-Way Side Pot Calculator
            </Link>
            <Link href="/learn/poker-hand-rankings" className="sd-button">
              Full Poker Hand Rankings Cheat Sheet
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
              title="Save Your Home Game Chip Setups & Host Faster Free"
              description="Bookmark Chip Denominations And Rebuy Reserves, Manage Home Games, And Try 107 GTO Games."
              primaryLabel="Create Free Account"
              primaryHref={`/auth/signup?redirect=${encodeURIComponent(`/tools/home-game-kit?format=${gameFormat}&players=${kitMetrics.safePlayers}&set=${kitMetrics.safeSetSize}&preset=${kitMetrics.activePreset.id}`)}&source=home-games&src=home-game-kit`}
              secondaryLabel="Sign In"
              secondaryHref={`/auth/login?redirect=${encodeURIComponent(`/tools/home-game-kit?format=${gameFormat}&players=${kitMetrics.safePlayers}&set=${kitMetrics.safeSetSize}&preset=${kitMetrics.activePreset.id}`)}`}
            />

            <FaqSection faqs={HOME_GAME_KIT_FAQS} />

            <CitationBacklinkBox
              title="Home Game Chip Set & Setup Calculator"
              canonicalUrl={canonicalUrl}
              badgeType="commander"
              badgeLabel="Home Game Setup Kit"
              badgeValue="Chip Breakdowns & House Rules"
              summary="Interactive Home Game Poker Chip Set Denomination Calculator For 300, 500, And 1,000 Piece Sets With Printable Rules."
              slug="home-game-kit"
            />

            <AiPromptLauncher
              title="Home Game Chip Set & Setup Calculator"
              canonicalUrl={canonicalUrl}
              markdownUrl={`${canonicalUrl}.md`}
            />

            <HomeGameSeoFooterKit
              canonicalPath="/tools/home-game-kit"
              title="Home Game Chip Set & Setup Calculator"
              slug="home-game-kit"
              includeUnlockGate={false}
              includeAiPrompt={false}
              includeCitation={false}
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
    // Same keys the page writes to the URL: players, set, preset (and format when it is not the md switch).
    const renderToolDocumentationMarkdown = () => renderHomeGameKitMarkdown(query || {});
    const md = renderToolDocumentationMarkdown('home-game-kit');
    if (md) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      res.write(md);
      res.end();
      return { props: {} };
    }
  }
  setPublicSeoHtmlCache(res, { req });
  return { props: {} };
}
