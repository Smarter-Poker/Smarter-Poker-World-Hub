import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildMultiStreetBotAction } from '../../../lib/training/wave13Engines.mjs';
import { countLabel } from '../../../lib/format/countLabel.mjs';

const SUIT_GLYPHS = {
  s: { symbol: '♠', color: '#e2e8f0' },
  h: { symbol: '♥', color: '#f87171' },
  d: { symbol: '♦', color: '#38bdf8' },
  c: { symbol: '♣', color: '#34d399' },
};

function parseCardList(input) {
  if (!input) return [];
  if (Array.isArray(input)) {
    return input.map((c) => String(c || '').trim()).filter((c) => c.length >= 2);
  }
  const str = String(input).trim();
  if (!str) return [];
  if (/[\s,|/]/.test(str)) {
    return str.split(/[\s,|/]+/).map((s) => s.trim()).filter((s) => s.length >= 2);
  }
  const out = [];
  for (let i = 0; i + 1 < str.length; i += 2) {
    out.push(str.slice(i, i + 2));
  }
  return out;
}

function CardPill({ card }) {
  const raw = String(card || '').trim();
  const rank = raw.startsWith('10') ? '10' : raw.slice(0, 1).toUpperCase();
  const suitKey = raw.slice(-1).toLowerCase();
  const suit = SUIT_GLYPHS[suitKey] || { symbol: suitKey.toUpperCase(), color: '#e2e8f0' };

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        minWidth: 38,
        padding: '6px 8px',
        borderRadius: 6,
        background: '#0f172a',
        border: '1px solid rgba(148, 163, 184, 0.45)',
        color: suit.color,
        fontSize: 14,
        fontWeight: 800,
      }}
    >
      <span>{rank}</span>
      <span>{suit.symbol}</span>
    </span>
  );
}

function formatStreetBadge(street, isComplete, terminalReason) {
  if (isComplete) {
    if (terminalReason === 'hero_fold' || terminalReason === 'bot_fold') return 'Hand Complete';
    return 'Showdown';
  }
  const s = String(street || 'flop').toLowerCase();
  if (s === 'turn') return 'Turn';
  if (s === 'river') return 'River';
  if (s === 'showdown') return 'Showdown';
  return 'Flop';
}

export default function ArenaMultiStreetSimModal({
  isOpen = true,
  onClose,
  heroCards = ['As', 'Kd'],
  boardCards = ['Kh', '8s', '3d'],
  potBb = 6.5,
  stackBb = 94,
  seed = 1,
}) {
  const initialHeroCards = useMemo(() => {
    const parsed = parseCardList(heroCards);
    return parsed.length >= 2 ? parsed.slice(0, 2) : ['As', 'Kd'];
  }, [heroCards]);

  const initialBoardCards = useMemo(() => {
    const parsed = parseCardList(boardCards);
    return parsed.length >= 3 ? parsed.slice(0, 5) : ['Kh', '8s', '3d'];
  }, [boardCards]);

  const initialStreet = useMemo(() => {
    if (initialBoardCards.length >= 5) return 'river';
    if (initialBoardCards.length === 4) return 'turn';
    return 'flop';
  }, [initialBoardCards]);

  const initialPot = useMemo(() => {
    const n = Number(potBb);
    return Number.isFinite(n) && n > 0 ? n : 6.5;
  }, [potBb]);

  const initialStack = useMemo(() => {
    const n = Number(stackBb);
    return Number.isFinite(n) && n > 0 ? n : 94;
  }, [stackBb]);

  const [replayCount, setReplayCount] = useState(0);
  const previousFocusRef = useRef(null);
  const [simState, setSimState] = useState(() => ({
    street: initialStreet,
    boardCards: initialBoardCards,
    potBb: initialPot,
    stackBb: initialStack,
    history: [],
    evTimeline: [],
    lastResult: null,
    awaitingHeroResponse: false,
    isHandComplete: false,
    terminalReason: null,
  }));

  const resetHand = useCallback((nextReplay = 0) => {
    setReplayCount(nextReplay);
    setSimState({
      street: initialStreet,
      boardCards: initialBoardCards,
      potBb: initialPot,
      stackBb: initialStack,
      history: [],
      evTimeline: [],
      lastResult: null,
      awaitingHeroResponse: false,
      isHandComplete: false,
      terminalReason: null,
    });
  }, [initialStreet, initialBoardCards, initialPot, initialStack]);

  useEffect(() => {
    if (isOpen) {
      resetHand(0);
    }
  }, [isOpen, resetHand]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return undefined;
    previousFocusRef.current = document.activeElement;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && typeof onClose === 'function') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected && typeof prev.focus === 'function') {
        prev.focus();
      }
    };
  }, [isOpen, onClose]);

  const handleHeroAction = useCallback((actionLabel) => {
    setSimState((prev) => {
      if (prev.isHandComplete) return prev;
      const activeStreet = ['flop', 'turn', 'river'].includes(prev.street) ? prev.street : 'river';
      const result = buildMultiStreetBotAction({
        street: activeStreet,
        boardCards: prev.boardCards,
        potBb: prev.potBb,
        stackBb: prev.stackBb,
        heroCards: initialHeroCards,
        heroAction: actionLabel,
        history: prev.history,
        seed: `${seed}-run-${replayCount}`,
      });

      const prevCumulative = prev.evTimeline.length > 0
        ? prev.evTimeline[prev.evTimeline.length - 1].cumulativeEvDeltaBb
        : 0;
      const stepDelta = Number(result.heroStreetEvDeltaBb || 0);
      const nextCumulative = Number((prevCumulative + stepDelta).toFixed(2));
      const newlyDealtCards = Array.isArray(result.dealtCards) && result.dealtCards.length > 0
        ? result.dealtCards
        : (Array.isArray(result.boardCards) && result.boardCards.length > prev.boardCards.length
          ? result.boardCards.slice(prev.boardCards.length)
          : (result.dealtCard ? [result.dealtCard] : []));

      const timelineEntry = {
        step: prev.evTimeline.length + 1,
        street: activeStreet,
        heroAction: result.heroAction,
        botAction: result.botAction,
        gtoRecommendedHeroAction: result.gtoRecommendedHeroAction,
        streetEvDeltaBb: stepDelta,
        cumulativeEvDeltaBb: nextCumulative,
        potBb: result.potBb,
        dealtCards: newlyDealtCards,
      };

      return {
        street: result.isHandComplete ? result.nextStreet : result.nextStreet,
        boardCards: result.boardCards,
        potBb: result.potBb,
        stackBb: result.stackBb,
        history: result.history,
        evTimeline: [...prev.evTimeline, timelineEntry],
        lastResult: { ...result, dealtCards: newlyDealtCards },
        awaitingHeroResponse: Boolean(result.awaitingHeroResponse),
        isHandComplete: Boolean(result.isHandComplete),
        terminalReason: result.terminalReason || null,
      };
    });
  }, [initialHeroCards, seed, replayCount]);

  if (!isOpen) return null;

  const streetBadge = formatStreetBadge(simState.street, simState.isHandComplete, simState.terminalReason);
  const cumulativeEvLoss = simState.evTimeline.length > 0
    ? simState.evTimeline[simState.evTimeline.length - 1].cumulativeEvDeltaBb
    : 0;

  const actionButtons = simState.awaitingHeroResponse
    ? [
      { label: 'Fold', bg: 'rgba(239, 68, 68, 0.2)', border: '#f87171', color: '#f87171' },
      { label: 'Call', bg: 'rgba(14, 165, 233, 0.2)', border: '#38bdf8', color: '#38bdf8' },
      { label: 'Raise', bg: 'rgba(16, 185, 129, 0.2)', border: '#34d399', color: '#34d399' },
    ]
    : [
      { label: 'Check', bg: 'rgba(14, 165, 233, 0.2)', border: '#38bdf8', color: '#38bdf8' },
      { label: 'Bet 33%', bg: 'rgba(16, 185, 129, 0.2)', border: '#34d399', color: '#34d399' },
      { label: 'Bet 75%', bg: 'rgba(16, 185, 129, 0.28)', border: '#10b981', color: '#6ee7b7' },
    ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Play Full Hand Against PioSOLVER"
      data-multistreet-pio-modal="true"
      className="smarterdesign"
      onClick={(e) => {
        if (e.target === e.currentTarget && typeof onClose === 'function') {
          onClose();
        }
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(2, 6, 23, 0.82)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        overflowY: 'auto',
      }}
    >
      <div
        className="sp-training-modal-surface"
        style={{
          width: '100%',
          maxWidth: 620,
          background: 'linear-gradient(180deg, #0f172a 0%, #020617 100%)',
          border: '1px solid rgba(56, 189, 248, 0.5)',
          borderRadius: 10,
          padding: 18,
          color: '#f8fafc',
          display: 'grid',
          gap: 14,
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.65)',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#f8fafc' }}>
              Play Full Hand Vs. PioSOLVER
            </h2>
            <span
              data-sim-street-badge="true"
              style={{
                padding: '3px 10px',
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 700,
                background: simState.isHandComplete
                  ? 'rgba(16, 185, 129, 0.22)'
                  : 'rgba(14, 165, 233, 0.22)',
                border: `1px solid ${simState.isHandComplete ? '#34d399' : '#38bdf8'}`,
                color: simState.isHandComplete ? '#6ee7b7' : '#38bdf8',
              }}
            >
              {streetBadge}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Multi-Street Simulation"
            style={{
              background: 'rgba(30, 41, 59, 0.9)',
              border: '1px solid rgba(148, 163, 184, 0.4)',
              borderRadius: 6,
              color: '#e2e8f0',
              fontSize: 12,
              fontWeight: 700,
              padding: '6px 12px',
              cursor: 'pointer',
            }}
          >
            Close
          </button>
        </div>

        {/* Live Felt State: Hero Cards, Board Cards, Pot & Effective Stack */}
        <div
          style={{
            background: 'rgba(30, 41, 59, 0.72)',
            border: '1px solid rgba(148, 163, 184, 0.28)',
            borderRadius: 8,
            padding: 12,
            display: 'grid',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8' }}>Live Board Cards</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {simState.boardCards.map((c, idx) => (
                  <CardPill key={`${c}-${idx}`} card={c} />
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8' }}>Hero Hand</span>
              <div style={{ display: 'flex', gap: 6 }}>
                {initialHeroCards.map((c, idx) => (
                  <CardPill key={`hero-${c}-${idx}`} card={c} />
                ))}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <div
              style={{
                flex: '1 1 140px',
                background: 'rgba(15, 23, 42, 0.85)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                borderRadius: 6,
                padding: '8px 10px',
                fontSize: 12,
              }}
            >
              <div style={{ color: '#94a3b8', fontWeight: 600 }}>Current Pot</div>
              <div style={{ color: '#38bdf8', fontSize: 15, fontWeight: 800 }}>
                {Number(simState.potBb).toFixed(1)} BB
              </div>
            </div>

            <div
              style={{
                flex: '1 1 140px',
                background: 'rgba(15, 23, 42, 0.85)',
                border: '1px solid rgba(52, 211, 153, 0.35)',
                borderRadius: 6,
                padding: '8px 10px',
                fontSize: 12,
              }}
            >
              <div style={{ color: '#94a3b8', fontWeight: 600 }}>Effective Stack</div>
              <div style={{ color: '#34d399', fontSize: 15, fontWeight: 800 }}>
                {Number(simState.stackBb).toFixed(1)} BB
              </div>
            </div>
          </div>
        </div>

        {/* Bot Mixed-Strategy Response & Seeded Roll */}
        {simState.lastResult && (
          <div
            data-sim-bot-response="true"
            style={{
              background: 'rgba(15, 23, 42, 0.9)',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              borderRadius: 8,
              padding: 12,
              display: 'grid',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              <strong style={{ fontSize: 13, color: '#38bdf8' }}>
                PioSOLVER Bot Response: {simState.lastResult.botAction}
              </strong>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#cbd5e1' }}>
                Mixed Roll: {Number(simState.lastResult.rollPct).toFixed(1)}%
              </span>
            </div>

            <div style={{ fontSize: 12, color: '#e2e8f0' }}>
              {simState.lastResult.summary}
            </div>

            {Array.isArray(simState.lastResult.dealtCards) && simState.lastResult.dealtCards.length > 0 && (
              <div
                data-sim-dealt-cards="true"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  padding: '6px 8px',
                  borderRadius: 6,
                  background: 'rgba(30, 41, 59, 0.72)',
                  border: '1px solid rgba(56, 189, 248, 0.3)',
                }}
              >
                <span style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8' }}>
                  {simState.lastResult.dealtCards.length >= 2 ? 'All-In Runout (Turn & River):' : 'Dealt Card:'}
                </span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {simState.lastResult.dealtCards.map((c, idx) => (
                    <CardPill key={`dealt-${c}-${idx}`} card={c} />
                  ))}
                </div>
              </div>
            )}

            {Array.isArray(simState.lastResult.botStrategyMix) && simState.lastResult.botStrategyMix.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {simState.lastResult.botStrategyMix.map((mix) => (
                  <span
                    key={mix.action}
                    style={{
                      padding: '3px 8px',
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 600,
                      background: 'rgba(30, 41, 59, 0.85)',
                      border: '1px solid rgba(148, 163, 184, 0.3)',
                      color: mix.action === simState.lastResult.botAction ? '#38bdf8' : '#cbd5e1',
                    }}
                  >
                    {mix.action}: {mix.frequencyPct}%
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Active Street Action Controls */}
        {!simState.isHandComplete && (
          <div style={{ display: 'grid', gap: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#cbd5e1' }}>
              {simState.awaitingHeroResponse
                ? 'Facing PioSOLVER Bet: Choose Hero Response'
                : `Action On Hero (${streetBadge}): Choose Street Line`}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {actionButtons.map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  data-sim-action={btn.label}
                  onClick={() => handleHeroAction(btn.label)}
                  style={{
                    flex: '1 1 110px',
                    padding: '10px 12px',
                    borderRadius: 6,
                    fontSize: 13,
                    fontWeight: 800,
                    cursor: 'pointer',
                    background: btn.bg,
                    border: `1px solid ${btn.border}`,
                    color: btn.color,
                  }}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Showdown / Hand Complete: Cumulative Hand EV-Loss Timeline */}
        {simState.isHandComplete && (
          <div
            data-sim-ev-timeline="true"
            style={{
              background: 'rgba(30, 41, 59, 0.78)',
              border: '1px solid rgba(52, 211, 153, 0.45)',
              borderRadius: 8,
              padding: 12,
              display: 'grid',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              <strong style={{ fontSize: 14, color: '#6ee7b7' }}>
                Cumulative Hand EV-Loss Timeline ({countLabel(simState.evTimeline.length, 'Decision')})
              </strong>
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 800,
                  color: cumulativeEvLoss < 0 ? '#f87171' : '#34d399',
                }}
              >
                Total EV Delta: {cumulativeEvLoss >= 0 ? `+${cumulativeEvLoss.toFixed(2)}` : cumulativeEvLoss.toFixed(2)} BB
              </span>
            </div>

            <div style={{ display: 'grid', gap: 6 }}>
              {simState.evTimeline.map((row) => (
                <div
                  key={row.step}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 6,
                    background: 'rgba(15, 23, 42, 0.88)',
                    border: '1px solid rgba(148, 163, 184, 0.25)',
                    fontSize: 12,
                  }}
                >
                  <div>
                    <strong style={{ color: '#38bdf8' }}>
                      {row.street.charAt(0).toUpperCase() + row.street.slice(1)}:
                    </strong>{' '}
                    Hero {row.heroAction} / Bot {row.botAction} (GTO: {row.gtoRecommendedHeroAction})
                  </div>
                  <div style={{ fontWeight: 700, color: row.streetEvDeltaBb < 0 ? '#f87171' : '#34d399' }}>
                    {row.streetEvDeltaBb >= 0 ? `+${row.streetEvDeltaBb.toFixed(2)}` : row.streetEvDeltaBb.toFixed(2)} BB
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => resetHand(replayCount + 1)}
                style={{
                  padding: '8px 14px',
                  borderRadius: 6,
                  background: 'rgba(14, 165, 233, 0.22)',
                  border: '1px solid #38bdf8',
                  color: '#38bdf8',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Replay Hand
              </button>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '8px 14px',
                  borderRadius: 6,
                  background: 'rgba(30, 41, 59, 0.9)',
                  border: '1px solid rgba(148, 163, 184, 0.4)',
                  color: '#f8fafc',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
