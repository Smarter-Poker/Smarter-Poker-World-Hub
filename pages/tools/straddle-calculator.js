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

  const isEmbed = router.query?.embed === 'true';

  return (
    <div style={{ minHeight: isEmbed ? 'auto' : '100vh', background: '#020608', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title="Poker Straddle And Bomb Pot EV Calculator"
        description="Calculate Effective Stack Depth In Straddled Big Blinds, Straddler Steal Breakeven Frequency, Bomb Pot Dead Money SPR, And Double-Board Quartering Equity."
        canonical="/tools/straddle-calculator"
        jsonLd={schema}
      />

      <main style={{ maxWidth: 1060, margin: '0 auto', padding: isEmbed ? '16px 14px 24px' : '40px 20px 80px' }}>
        {!isEmbed && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
            <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8' }}>
              <Link href="/" style={{ color: '#25c8ff', textDecoration: 'none' }}>Smarter.Poker</Link>
              {' / '}
              <Link href="/tools" style={{ color: '#25c8ff', textDecoration: 'none' }}>Poker Tools</Link>
              {' / '}
              <span>Straddle &amp; Bomb Pot Calculator</span>
            </nav>
            <Link
              href="/search"
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: '#38bdf8',
                background: '#101a20',
                border: '1px solid #334155',
                borderRadius: '2px',
                padding: '5px 10px',
                textDecoration: 'none',
              }}
            >
              Press Cmd+K To Search All 400+ Tools &amp; Guides
            </Link>
          </div>
        )}

        <h1 style={{ fontSize: isEmbed ? 22 : 32, fontWeight: 800, color: '#f8fafc', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          Live Poker Straddle, Mississippi Button Straddle &amp; Bomb Pot EV Calculator
        </h1>

        {!isEmbed && (
          <>
            <p style={{ fontSize: 16, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 22px 0' }}>
              <strong>Direct Answer:</strong> A <strong>2x Live Straddle</strong> Cuts Effective Stack Depth In Half And Turns The Straddle Into The Effective Third Blind, While An 8-Handed <strong>Double-Board Bomb Pot</strong> Creates An Instant Low-SPR Flop Pot Where Committing On Only One Board Risks Getting <strong>Quartered For 25% Equity</strong>.
            </p>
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
          </>
        )}

        <section
          aria-label="Interactive Straddle And Bomb Pot EV Calculator"
          style={{
            background: '#101a20',
            border: '1px solid #1e293b',
            borderRadius: '2px',
            padding: 24,
            marginBottom: 36,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: '#25c8ff', margin: 0 }}>
              Interactive Straddle Compression &amp; Bomb Pot SPR Calculator
            </h2>
            <button
              type="button"
              onClick={handleCopyScenarioLink}
              style={{
                padding: '8px 14px',
                background: copiedLink ? '#059669' : '#25c8ff',
                color: '#020608',
                border: 0,
                borderRadius: '2px',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))', gap: 14, marginBottom: 22 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Base Blinds
                <select
                  value={blinds}
                  onChange={(e) => setBlinds(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#25c8ff',
                    fontSize: 14,
                    fontWeight: 700,
                  }}
                >
                  {BASE_BLINDS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Straddle Type
                <select
                  value={straddleType}
                  onChange={(e) => setStraddleType(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#38bdf8',
                    fontSize: 14,
                    fontWeight: 700,
                  }}
                >
                  {STRADDLE_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Effective Stack ($)
                <input
                  type="number"
                  min="50"
                  step="100"
                  value={stack}
                  onChange={(e) => setStack(e.target.value)}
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
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Limpers Already In (At The Straddle Price)
                <input
                  type="number"
                  min="0"
                  max="9"
                  step="1"
                  value={limpers}
                  onChange={(e) => setLimpers(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Steal Raise Total (× Straddle)
                <input
                  type="number"
                  min="2"
                  max="20"
                  step="0.5"
                  value={raiseMultiple}
                  onChange={(e) => setRaiseMultiple(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Bomb Pot Ante Per Player ($)
                <input
                  type="number"
                  min="0"
                  step="5"
                  value={bombAnte}
                  onChange={(e) => setBombAnte(e.target.value)}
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

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Bomb Pot Players
                <select
                  value={bombPlayers}
                  onChange={(e) => setBombPlayers(Number(e.target.value))}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 14,
                    fontWeight: 700,
                  }}
                >
                  {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((p) => (
                    <option key={p} value={p}>
                      {p} Players In Bomb Pot
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Bomb Pot Format
                <select
                  value={bombFormat}
                  onChange={(e) => setBombFormat(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#25c8ff',
                    fontSize: 14,
                    fontWeight: 700,
                  }}
                >
                  {BOMB_FORMATS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* KPI Output Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 18 }}>
            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #25c8ff' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Reduced Straddled Stack Depth
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#25c8ff', marginTop: 4 }}>
                {metrics.straddledBbs} Straddled BBs
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                2x Blind Multiplier (Down From {metrics.unstraddledBbs} BBs)
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #38bdf8' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Straddler Steal Breakeven %
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#38bdf8', marginTop: 4 }}>
                {metrics.breakevenStealPct}% Folds
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                {metrics.stealLine}
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #34d399' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Bomb Pot Dead Pool &amp; Flop SPR
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#34d399', marginTop: 4 }}>
                ${metrics.bombPool} ({metrics.bombSpr} SPR)
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Remaining Stack: ${metrics.remainingBombStack}
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #1e293b' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Equity To Call A Pot-Sized Bet
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#f8fafc', marginTop: 4 }}>
                {metrics.minEquitySingleBoard}% Equity
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Calling ${metrics.bombPotBet} Into ${metrics.bombPool} Heads Up{metrics.isDoubleBoard ? ' (Total Across Both Boards)' : ''}
              </div>
            </div>
          </div>

          <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #1e293b' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#38bdf8', marginBottom: 4 }}>
              Bomb Pot Quartering &amp; Scoop Strategy Guidance
            </div>
            <div style={{ fontSize: 13, color: '#cbd5e1', lineHeight: 1.55 }}>
              {metrics.scoopGuidance}
            </div>
          </div>
          <p style={{ fontSize: 12, color: '#94a3b8', margin: '14px 0 0 0', lineHeight: 1.6 }}>
            {STRADDLE_MODEL_LINE} {STRADDLE_NOT_MODELLED_LINE}
          </p>
        </section>

        {!isEmbed && (
          <div style={{ marginBottom: 32 }}>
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
          </div>
        )}

        {/* Reference Matrix */}
        <section style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Live Straddle &amp; Bomb Pot Structural Comparison Matrix
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0', color: '#94a3b8' }}>
                {STRADDLE_REFERENCE_CAPTION}
              </caption>
              <thead>
                <tr style={{ borderBottom: '1px solid #1e293b', color: '#25c8ff', textAlign: 'left' }}>
                  <th scope="col" style={{ padding: '10px 14px' }}>Live Format</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Effective Stack</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Forced Dead Money</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Flop SPR (Computed)</th>
                  <th scope="col" style={{ padding: '10px 14px' }}>Strategic Adjustment</th>
                </tr>
              </thead>
              <tbody>
                {STRADDLE_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.id} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>{row.format}</td>
                    <td style={{ padding: '10px 14px', color: '#25c8ff', fontWeight: 700 }}>{row.effectiveStack}</td>
                    <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{row.deadMoney}</td>
                    <td style={{ padding: '10px 14px', color: '#34d399', fontWeight: 700 }}>{row.flopSpr}</td>
                    <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>{row.tacticalNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section style={{ marginBottom: 32, padding: 20, background: '#101a20', borderRadius: '2px', border: '1px solid #1e293b' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', margin: '0 0 12px 0' }}>
            Related Smarter.Poker PLO, Bomb Pot &amp; Sizing Calculators
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/tools/plo-bet-calculator" style={{ padding: '8px 14px', background: '#25c8ff', color: '#020608', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              PLO Max Bet &amp; Bomb Pot Calculator
            </Link>
            <Link href="/tools/spr-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#38bdf8', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>
              SPR &amp; Geometric Sizing Calculator
            </Link>
            <Link href="/tools/iso-calculator" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Pre-Flop Isolation Raise Calculator
            </Link>
            <Link href="/games/double-board-bomb-pot-plo" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              Double-Board Bomb Pot Strategy Guide
            </Link>
            <Link href="/tools" style={{ padding: '8px 14px', background: '#020608', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '2px', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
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
