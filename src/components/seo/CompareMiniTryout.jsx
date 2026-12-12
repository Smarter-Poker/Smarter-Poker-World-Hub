/**
 * COMPARE MINI TRYOUT (src/components/seo/CompareMiniTryout.jsx)
 * ============================================================================
 * Zero-login, SSR-safe, #SMARTERDESIGN interactive tryout mounted on commercial
 * comparison hubs. Supports 3 modes:
 *   - mode="gto": 3 verified GTO decision spots with instant solver verdict + score
 *   - mode="plo": Live PLO4/PLO5/PLO6/PLO8 hand taxonomy + wrap-outs tester
 *   - mode="pko": Live PKO bounty-to-chip & calling-equity discount calculator
 * Strict Title Case, zero em/en dashes, zero banned hex colors.
 */

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { classifyPloHand } from '../../lib/training/ploHandTaxonomy.mjs';
import { computePkoBountyAdjustment } from '../../lib/training/pkoBountyIcmEngine.mjs';

const ACRONYMS = new Set([
  'gto', 'icm', 'mtt', 'pko', 'plo', 'plo4', 'plo5', 'plo6', 'plo8',
  'nlh', 'nlhe', 'bb', 'sb', 'btn', 'co', 'ev', 'spr', 'mdf', 'ds', 'ss',
]);

function toTitleCase(input) {
  const clean = String(input || '')
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  return clean.replace(/[A-Za-z][A-Za-z0-9'’]*/g, (word, offset, whole) => {
    const before = whole.slice(Math.max(0, offset - 1), offset);
    if (before === '&' || /\d/.test(before)) return word;
    const lower = word.toLowerCase();
    if (ACRONYMS.has(lower)) return lower.toUpperCase();
    if (word.length > 1 && word === word.toUpperCase()) return word;
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  });
}

const GTO_SPOTS = [
  {
    id: 'btn-bb-cbet',
    title: 'Spot 1: BTN Vs. BB Flop C-Bet On A-7-2 Rainbow',
    setup: '100BB 6-Max Cash. You Open BTN With K♠ Q♠, BB Calls. Flop: A♦ 7♣ 2♥ (Pot 6.5BB). BB Checks.',
    options: [
      { id: 'check', label: 'Check Back' },
      { id: 'bet33', label: 'Bet 33% Pot (2.1BB)' },
      { id: 'bet75', label: 'Bet 75% Pot (4.9BB)' },
    ],
    bestId: 'bet33',
    freqLine: 'Solver Frequency: 78% Bet 33% Pot | 22% Check | 0% Bet 75% Pot',
    evVerdict: 'EV Verdict: +0.34BB Over Checking. BTN Holds A Dominant Range Advantage On Dry Ace-High Boards And Prints With Small Range C-Bets.',
  },
  {
    id: 'co-btn-3bet',
    title: 'Spot 2: CO Facing BTN 3-Bet With A♣ Q♣',
    setup: '100BB 6-Max Cash. You Open 2.5BB From CO Holding A♣ Q♣. BTN 3-Bets To 7.5BB. Blinds Fold.',
    options: [
      { id: 'fold', label: 'Fold' },
      { id: 'call', label: 'Call 7.5BB' },
      { id: 'fourbet', label: '4-Bet To 22BB' },
    ],
    bestId: 'call',
    freqLine: 'Solver Frequency: 74% Call | 26% 4-Bet | 0% Fold',
    evVerdict: 'EV Verdict: +1.18BB Call Edge. Suited Broadways Retain Nut-Flush Equity And Play Cleanly Against BTN Polarized 3-Bet Ranges Without Risking A 5-Bet Jam.',
  },
  {
    id: 'river-bluff-catcher',
    title: 'Spot 3: River Bluff-Catcher With Top Pair Good Blocker',
    setup: '100BB 6-Max Cash. You Hold K♣ J♦ In BB On K♠ 9♥ 4♦ 2♠ 6♣. BTN Fires 75% Pot River Bet (24BB Into 32BB).',
    options: [
      { id: 'fold', label: 'Fold' },
      { id: 'call', label: 'Call 24BB' },
      { id: 'raise', label: 'Check-Raise All-In' },
    ],
    bestId: 'call',
    freqLine: 'Solver Frequency: 86% Call | 14% Fold | 0% Check-Raise',
    evVerdict: 'EV Verdict: +2.05BB Call Edge. K♣ J♦ Unblocks Missed Spade Flush Draws And Blocks Top-Pair Value Combos, Clearing Minimum Defense Frequency Cleanly.',
  },
];

const PLO_PRESETS = [
  {
    id: 'monster-wrap',
    label: 'PLO4 Monster Wrap',
    variant: 'plo4',
    holeCards: 'Jh Th 9s 8s',
    boardCards: 'Qc 7d 6c',
  },
  {
    id: 'nut-blocker-wrap',
    label: 'PLO4 Nut-Blocker Wrap',
    variant: 'plo4',
    holeCards: 'As Ks Qd Jd',
    boardCards: 'Ts 9s 4c',
  },
  {
    id: 'plo5-rundown',
    label: 'PLO5 DS Rundown',
    variant: 'plo5',
    holeCards: 'Ah Kh Qs Js 9h',
    boardCards: 'Td 8s 3c',
  },
  {
    id: 'ds-aces',
    label: 'PLO4 DS Aces',
    variant: 'plo4',
    holeCards: 'As Ah Ks Kh',
    boardCards: 'Qd 7s 2s',
  },
];

function GtoMiniTryout() {
  const [answers, setAnswers] = useState({});

  const answeredCount = Object.keys(answers).length;
  const correctCount = GTO_SPOTS.filter((spot) => answers[spot.id] === spot.bestId).length;

  return (
    <section
      data-compare-mini-tryout="gto"
      aria-labelledby="try-gto-heading"
      style={{
        background: '#0a1a2b',
        border: '1px solid #00D4FF',
        padding: 22,
        marginBottom: 24,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#00D4FF', marginBottom: 4 }}>
            Zero-Login Interactive GTO Tryout
          </div>
          <h2 id="try-gto-heading" style={{ fontSize: 22, color: '#f8fafc', margin: 0 }}>
            Test 3 Verified Solver Spots Right Now
          </h2>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span
            style={{
              fontSize: 14,
              fontWeight: 800,
              color: '#22C55E',
              background: '#040d18',
              border: '1px solid rgba(34,197,94,0.45)',
              padding: '6px 12px',
            }}
          >
            Score: {correctCount}/{GTO_SPOTS.length}
          </span>
          {answeredCount > 0 ? (
            <button
              type="button"
              onClick={() => setAnswers({})}
              style={{
                background: '#040d18',
                color: '#94a3b8',
                border: '1px solid rgba(148,184,224,0.34)',
                fontSize: 13,
                fontWeight: 700,
                padding: '6px 12px',
                cursor: 'pointer',
              }}
            >
              Reset
            </button>
          ) : null}
        </div>
      </div>

      <div style={{ display: 'grid', gap: 14, marginBottom: 18 }}>
        {GTO_SPOTS.map((spot) => {
          const picked = answers[spot.id];
          const isCorrect = picked === spot.bestId;
          return (
            <div
              key={spot.id}
              style={{
                background: '#040d18',
                border: picked
                  ? isCorrect
                    ? '1px solid #22C55E'
                    : '1px solid #EF4444'
                  : '1px solid rgba(148,184,224,0.28)',
                padding: 16,
              }}
            >
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 6px' }}>{spot.title}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: '0 0 12px' }}>
                {spot.setup}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {spot.options.map((opt) => {
                  const selected = picked === opt.id;
                  const best = picked && opt.id === spot.bestId;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAnswers((prev) => ({ ...prev, [spot.id]: opt.id }))}
                      style={{
                        background: best
                          ? '#22C55E'
                          : selected
                            ? '#EF4444'
                            : '#0a1a2b',
                        color: best || selected ? '#040d18' : '#e2e8f0',
                        border: best
                          ? '1px solid #22C55E'
                          : selected
                            ? '1px solid #EF4444'
                            : '1px solid rgba(56,189,248,0.45)',
                        fontWeight: 700,
                        fontSize: 13,
                        padding: '8px 14px',
                        cursor: 'pointer',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {picked ? (
                <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(148,184,224,0.2)' }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: isCorrect ? '#22C55E' : '#EF4444', marginBottom: 4 }}>
                    {isCorrect ? 'Solver Approved Line' : 'Leak Detected - Review Solver Line'}
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#38BDF8', marginBottom: 4 }}>
                    {spot.freqLine}
                  </div>
                  <p style={{ fontSize: 13, lineHeight: 1.5, color: '#cbd5e1', margin: 0 }}>
                    {spot.evVerdict}
                  </p>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        <Link
          href="/hub/training?src=compare-tryout-gto"
          style={{
            display: 'inline-block',
            background: '#00D4FF',
            color: '#040d18',
            fontWeight: 800,
            fontSize: 14,
            padding: '10px 18px',
            textDecoration: 'none',
          }}
        >
          Launch All 107 Free GTO Games
        </Link>
        <Link
          href="/hub/training/drills/bluff-catcher?src=compare-tryout-gto"
          style={{
            display: 'inline-block',
            background: '#040d18',
            color: '#38BDF8',
            border: '1px solid rgba(56,189,248,0.5)',
            fontWeight: 700,
            fontSize: 14,
            padding: '9px 16px',
            textDecoration: 'none',
          }}
        >
          Open Bluff Catcher Drill Briefing
        </Link>
      </div>
    </section>
  );
}

function PloMiniTryout() {
  const [variant, setVariant] = useState('plo4');
  const [holeCards, setHoleCards] = useState('Jh Th 9s 8s');
  const [boardCards, setBoardCards] = useState('Qc 7d 6c');

  const analysis = useMemo(
    () => classifyPloHand({ holeCards, boardCards, variant }),
    [holeCards, boardCards, variant],
  );

  const applyPreset = (preset) => {
    setVariant(preset.variant);
    setHoleCards(preset.holeCards);
    setBoardCards(preset.boardCards);
  };

  const suitLabel = analysis.ok ? toTitleCase(analysis.structure) : 'Invalid';
  const connLabel = analysis.ok ? toTitleCase(analysis.connectivity) : 'Invalid';
  const noteLabel = analysis.ok ? toTitleCase(analysis.coachingNote) : toTitleCase(analysis.error);

  return (
    <section
      data-compare-mini-tryout="plo"
      aria-labelledby="try-plo-heading"
      style={{
        background: '#0a1a2b',
        border: '1px solid #00D4FF',
        padding: 22,
        marginBottom: 24,
      }}
    >
      <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#00D4FF', marginBottom: 4 }}>
        Zero-Login Interactive PLO4 / PLO5 Tryout
      </div>
      <h2 id="try-plo-heading" style={{ fontSize: 22, color: '#f8fafc', margin: '0 0 12px' }}>
        Test Exact Omaha Hand Taxonomy &amp; Wrap Outs Live
      </h2>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
        {PLO_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => applyPreset(preset)}
            style={{
              background: '#040d18',
              color: '#38BDF8',
              border: '1px solid rgba(56,189,248,0.45)',
              fontWeight: 700,
              fontSize: 13,
              padding: '7px 12px',
              cursor: 'pointer',
            }}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: 12,
          marginBottom: 16,
        }}
      >
        <label style={{ display: 'block' }}>
          <span style={{ display: 'block', fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>
            Omaha Variant
          </span>
          <select
            value={variant}
            onChange={(e) => setVariant(e.target.value)}
            style={{
              width: '100%',
              background: '#040d18',
              color: '#f8fafc',
              border: '1px solid rgba(148,184,224,0.34)',
              padding: '9px 10px',
              fontSize: 14,
            }}
          >
            <option value="plo4">PLO4 (4 Cards)</option>
            <option value="plo5">PLO5 (5 Cards)</option>
            <option value="plo6">PLO6 (6 Cards)</option>
            <option value="plo8">PLO8 (Hi-Lo)</option>
          </select>
        </label>
        <label style={{ display: 'block' }}>
          <span style={{ display: 'block', fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>
            Hole Cards (4 To 6 Cards)
          </span>
          <input
            type="text"
            value={holeCards}
            onChange={(e) => setHoleCards(e.target.value)}
            placeholder="Jh Th 9s 8s"
            style={{
              width: '100%',
              boxSizing: 'border-box',
              background: '#040d18',
              color: '#f8fafc',
              border: '1px solid rgba(148,184,224,0.34)',
              padding: '9px 10px',
              fontSize: 14,
            }}
          />
        </label>
        <label style={{ display: 'block' }}>
          <span style={{ display: 'block', fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>
            Flop Or Turn Board
          </span>
          <input
            type="text"
            value={boardCards}
            onChange={(e) => setBoardCards(e.target.value)}
            placeholder="Qc 7d 6c"
            style={{
              width: '100%',
              boxSizing: 'border-box',
              background: '#040d18',
              color: '#f8fafc',
              border: '1px solid rgba(148,184,224,0.34)',
              padding: '9px 10px',
              fontSize: 14,
            }}
          />
        </label>
      </div>

      {analysis.ok ? (
        <div
          style={{
            background: '#040d18',
            border: '1px solid rgba(34,197,94,0.45)',
            padding: 16,
            marginBottom: 16,
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
              gap: 10,
              marginBottom: 12,
            }}
          >
            <div>
              <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>Suit Structure</div>
              <div style={{ fontSize: 15, fontWeight: 800, color: '#f8fafc' }}>{suitLabel}</div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>Connectivity</div>
              <div style={{ fontSize: 15, fontWeight: 800, color: '#38BDF8' }}>{connLabel}</div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>Nut-Flush Blocker</div>
              <div style={{ fontSize: 15, fontWeight: 800, color: analysis.hasNutFlushBlocker ? '#22C55E' : '#94a3b8' }}>
                {analysis.hasNutFlushBlocker ? 'Yes (Active)' : 'No'}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>Exact 2+3 Wrap Outs</div>
              <div style={{ fontSize: 15, fontWeight: 800, color: '#00D4FF' }}>
                {analysis.wrapOuts} Outs ({analysis.tier})
              </div>
            </div>
          </div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#22C55E', marginBottom: 4 }}>
            Hand Class: {toTitleCase(analysis.bucketLabel)}
          </div>
          <p style={{ fontSize: 13, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{noteLabel}</p>
        </div>
      ) : (
        <div
          style={{
            background: '#040d18',
            border: '1px solid #EF4444',
            padding: 14,
            marginBottom: 16,
            color: '#EF4444',
            fontSize: 14,
          }}
        >
          {noteLabel}
        </div>
      )}

      <Link
        href="/hub/training/equity-calculator?src=compare-tryout-plo"
        style={{
          display: 'inline-block',
          background: '#00D4FF',
          color: '#040d18',
          fontWeight: 800,
          fontSize: 14,
          padding: '10px 18px',
          textDecoration: 'none',
        }}
      >
        Open Full Multiway PLO Equity Calculator
      </Link>
    </section>
  );
}

function PkoMiniTryout() {
  const [heroStackBb, setHeroStackBb] = useState(45);
  const [villainStackBb, setVillainStackBb] = useState(18);
  const [villainBountyRatio, setVillainBountyRatio] = useState(1.5);
  const [startingStackBb, setStartingStackBb] = useState(100);

  const result = useMemo(() => {
    const effectiveCall = Math.max(1, Math.min(heroStackBb, villainStackBb));
    const potBeforeCall = Math.round((effectiveCall + 3.5) * 10) / 10;
    return computePkoBountyAdjustment({
      heroStackBb,
      villainStackBb,
      potBb: potBeforeCall,
      callAmountBb: effectiveCall,
      startingStackBb,
      villainBountyRatio,
      totalRemainingBounties: 9,
      avgStackBb: 40,
    });
  }, [heroStackBb, villainStackBb, villainBountyRatio, startingStackBb]);

  return (
    <section
      data-compare-mini-tryout="pko"
      aria-labelledby="try-pko-heading"
      style={{
        background: '#0a1a2b',
        border: '1px solid #00D4FF',
        padding: 22,
        marginBottom: 24,
      }}
    >
      <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#00D4FF', marginBottom: 4 }}>
        Zero-Login Interactive PKO Bounty Calculator
      </div>
      <h2 id="try-pko-heading" style={{ fontSize: 22, color: '#f8fafc', margin: '0 0 12px' }}>
        Compute Exact Bounty Chip Value &amp; Equity Discount Live
      </h2>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: 12,
          marginBottom: 16,
        }}
      >
        <label style={{ display: 'block' }}>
          <span style={{ display: 'block', fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>
            Hero Stack: {heroStackBb}BB
          </span>
          <input
            type="range"
            min="5"
            max="120"
            step="1"
            value={heroStackBb}
            onChange={(e) => setHeroStackBb(Number(e.target.value))}
            style={{ width: '100%' }}
          />
        </label>
        <label style={{ display: 'block' }}>
          <span style={{ display: 'block', fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>
            Villain Shove Stack: {villainStackBb}BB
          </span>
          <input
            type="range"
            min="5"
            max="100"
            step="1"
            value={villainStackBb}
            onChange={(e) => setVillainStackBb(Number(e.target.value))}
            style={{ width: '100%' }}
          />
        </label>
        <label style={{ display: 'block' }}>
          <span style={{ display: 'block', fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>
            Villain Bounty: {villainBountyRatio.toFixed(1)}x Starting
          </span>
          <input
            type="range"
            min="0.5"
            max="5"
            step="0.25"
            value={villainBountyRatio}
            onChange={(e) => setVillainBountyRatio(Number(e.target.value))}
            style={{ width: '100%' }}
          />
        </label>
        <label style={{ display: 'block' }}>
          <span style={{ display: 'block', fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>
            Starting Stack: {startingStackBb}BB
          </span>
          <input
            type="range"
            min="40"
            max="250"
            step="10"
            value={startingStackBb}
            onChange={(e) => setStartingStackBb(Number(e.target.value))}
            style={{ width: '100%' }}
          />
        </label>
      </div>

      <div
        style={{
          background: '#040d18',
          border: result.coversVillain ? '1px solid #22C55E' : '1px solid #EF4444',
          padding: 16,
          marginBottom: 16,
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>Covering Status</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: result.coversVillain ? '#22C55E' : '#EF4444' }}>
              {result.coversVillain ? 'Hero Covers Villain' : 'Covered By Villain'}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>Bounty Chip Value</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#00D4FF' }}>
              +{result.bountyChipValueBb}BB
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>Required Equity</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#f8fafc' }}>
              {result.rawPotOddsPct}% To {result.bountyAdjustedOddsPct}%
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase' }}>Calling-Equity Discount</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#22C55E' }}>
              -{result.oddsDiscountPct}% (+{result.callingRangeWideningPct}% Wider)
            </div>
          </div>
        </div>
        <p style={{ fontSize: 13, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>
          {toTitleCase(result.coachingSummary)}
        </p>
      </div>

      <Link
        href="/hub/training/icm-calculator?src=compare-tryout-pko"
        style={{
          display: 'inline-block',
          background: '#00D4FF',
          color: '#040d18',
          fontWeight: 800,
          fontSize: 14,
          padding: '10px 18px',
          textDecoration: 'none',
        }}
      >
        Open Full 9-Player PKO ICM Calculator
      </Link>
    </section>
  );
}

export default function CompareMiniTryout({ mode = 'gto' }) {
  if (mode === 'plo') return <PloMiniTryout />;
  if (mode === 'pko') return <PkoMiniTryout />;
  return <GtoMiniTryout />;
}
