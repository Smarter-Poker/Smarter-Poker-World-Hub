import PlayingCard, { preloadArenaDeckCards } from '../../../src/components/poker/PlayingCard';
import { runLocalTrainingEquity } from '../../../src/lib/poker/runLocalTrainingEquity';
/**
 * Equity Calculator — Monte Carlo Hand vs Hand Equity Tool
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * Phase 19: Interactive equity calculator for comparing hands pre-flop and
 * on specific boards. Uses server-side Monte Carlo simulation.
 *
 * Route: /hub/training/equity-calculator
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

// TRAIN-CSS-TOKENS-BATCH5-11 — hex sweep batch 5: literals routed to --sp-* tokens
// TRAIN-CSS-GRADIENT-ADOPT-8 — gradient hex routed to rgba(var(--sp-*-rgb), 1)
import BankrollImageHeader from '../../../src/components/bankroll/BankrollImageHeader';
import { X } from 'lucide-react';
import at from '../../../src/styles/training/analysis-tools.module.css';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import SEOHead from '../../../src/components/seo/SEOHead';
import { hubProductSchema } from '../../../src/lib/seo/hubPageSchema';
import { useRouter } from 'next/router';
import { motion, AnimatePresence } from 'framer-motion';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../src/engine/EventBus';
import { authedFetch, getFreshAccessToken } from '../../../src/lib/authUtils';
import {
  computeMultiwayMdfAndDefense,
  estimateMultiwayHandEquity,
} from '../../../src/lib/training/multiwayEquityEngine.mjs';
import { classifyPloHand } from '../../../src/lib/training/ploHandTaxonomy.mjs';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';

// THE HORSE BRAIN LOADS ON DEMAND (2026-11-28). The adapter pulls in the
// src/lib/poker-engine brains (one 121 KB chunk) and is only used for the
// offline evaluation, which runs after a calculation or when the browser goes
// offline. A static import shipped it before first paint. It now loads when a
// calculation runs (so an offline fallback is ready) or when the page goes
// offline, and the same promise is reused. A failed load is forgotten so the
// next attempt retries. Pinned by
// __tests__/the-equity-calculator-loads-its-engine-on-demand.law.test.mjs.
let horseBrainAdapterPromise = null;
function loadHorseBrainAdapter() {
  if (!horseBrainAdapterPromise) {
    horseBrainAdapterPromise = import('../../../src/lib/training/horseBrainTrainingAdapter').catch((err) => {
      horseBrainAdapterPromise = null;
      throw err;
    });
  }
  return horseBrainAdapterPromise;
}

// TRAIN-CSS-MOTION-ADOPT-12 — durations routed through MOTION tokens matched to
// --sp-motion-* CSS contract (TRAIN-CSS-MOTION-1). Values kept in seconds (the
// framer-motion contract) while the CSS sweep still collapses them under
// prefers-reduced-motion via the body.world-training override.
const MOTION = { fast: 0.12, standard: 0.2, slow: 0.32, glacial: 0.52 };

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// CONSTANTS
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

const RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
const SUITS = [
  { char: 'h', symbol: '\u2665', color: 'var(--sp-accent-red)', name: 'Hearts' },
  { char: 'd', symbol: '\u2666', color: 'var(--sp-accent-blue)', name: 'Diamonds' },
  { char: 'c', symbol: '\u2663', color: 'var(--sp-accent-green)', name: 'Clubs' },
  { char: 's', symbol: '\u2660', color: 'var(--sp-fg-muted)', name: 'Spades' },
];

const PLAYER_COLORS = ['#c4edff', '#64a9ff', '#b7c8d7', '#59c9d4'];
const PLAYER_LABELS = ['Player 1', 'Player 2', 'Player 3', 'Player 4'];

const EQUITY_VARIANTS = [
  { id: 'holdem', label: "Hold'em (2c)", holeCount: 2 },
  { id: 'plo4', label: 'PLO4 (4c)', holeCount: 4 },
  { id: 'plo5', label: 'PLO5 (5c)', holeCount: 5 },
  { id: 'plo6', label: 'PLO6 (6c)', holeCount: 6 },
  { id: 'plo8', label: 'PLO8 (4c Hi-Lo)', holeCount: 4 },
];

const PRESETS = [
  { name: 'AA Vs KK', variant: 'holdem', hands: ['AhAs', 'KdKc'], board: [] },
  { name: 'AKs Vs QQ', variant: 'holdem', hands: ['AhKh', 'QcQd'], board: [] },
  { name: 'AKo Vs 77', variant: 'holdem', hands: ['AhKd', '7c7s'], board: [] },
  { name: 'AA Vs AKs', variant: 'holdem', hands: ['AhAd', 'AcKc'], board: [] },
  { name: 'JJ Vs AKs', variant: 'holdem', hands: ['JhJd', 'AcKc'], board: [] },
  { name: 'KK Vs AKs Vs QQ', variant: 'holdem', hands: ['KhKd', 'AcKc', 'QsQh'], board: [] },
  { name: 'Cooler: Set Vs Flush', variant: 'holdem', hands: ['7h7d', 'Ah9h'], board: ['7s', '3h', '5h'] },
  { name: 'PLO4: AAKKds Vs Rundown', variant: 'plo4', hands: ['AhAsKhKs', 'JhTh9d8d'], board: [] },
  { name: 'PLO5: Wrap Vs Top Set', variant: 'plo5', hands: ['AhKhQhJdTc', '9s9d9c2h3d'], board: ['9h', '8h', '2c'] },
  { name: 'PLO6: 6-Card High Clash', variant: 'plo6', hands: ['AhAsKhKsQhQs', 'JhTh9h8d7d6c'], board: [] },
  { name: 'PLO8: As2sKd3d Vs QhQcJdTd', variant: 'plo8', hands: ['As2sKd3d', 'QhQcJdTd'], board: [] },
];


// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// CARD GRID (shared by the hole-card and board pickers)
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

function CardGrid({ title, usedCards, onPick, onClose }) {
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <motion.div
      className={`sd-panel ${at.picker}`}
      role="dialog"
      aria-label={title}
      initial={{ opacity: 0, y: -5 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -5 }}
    >
      <div className={at.pickerHead}>
        <span className={at.eyebrow}>{title}</span>
        <button type="button" className={`sd-button ${at.close}`} onClick={onClose} aria-label={`Close ${title}`}>
          <X size={18} aria-hidden />
        </button>
      </div>
      {SUITS.map((suit) => (
        <div key={suit.char} className={at.pickerRow}>
          {RANKS.map((rank) => {
            const card = rank + suit.char;
            const used = usedCards.has(card);
            return (
              <button
                type="button"
                key={card}
                data-allow-small="true"
                data-training-raw-control="true"
                className={at.pick}
                onClick={() => !used && onPick(rank, suit)}
                disabled={used}
                aria-label={`${rank} Of ${suit.name}`}
              >
                <PlayingCard arena priority card={card} width={32} />
              </button>
            );
          })}
        </div>
      ))}
    </motion.div>
  );
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// CARD PICKER COMPONENT
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

function CardPicker({ selectedCards, onSelect, usedCards, label, holeCount = 2 }) {
  const [open, setOpen] = useState(false);
  const [slot, setSlot] = useState(0); // Which card slot we're picking for

  const handlePick = (rank, suit) => {
    const card = rank + suit.char;
    if (usedCards.has(card)) return;
    const newCards = Array.from({ length: holeCount }, (_, idx) => selectedCards[idx] || null);
    newCards[slot] = card;
    onSelect(newCards);
    if (slot < holeCount - 1) {
      setSlot((prev) => Math.min(prev + 1, holeCount - 1));
    }
    setOpen(false);
  };

  const removeCard = (idx) => {
    const newCards = Array.from({ length: holeCount }, (_, i) => selectedCards[i] || null);
    newCards[idx] = null;
    onSelect(newCards);
  };

  return (
    <div>
      {label ? <div className={at.label}>{label}</div> : null}
      <div className={at.slots}>
        {Array.from({ length: holeCount }, (_, idx) => idx).map((idx) => {
          const card = selectedCards[idx];
          return (
            <button
              type="button"
              key={idx}
              className={at.slot}
              data-filled={card ? 'true' : undefined}
              data-active={open && slot === idx ? 'true' : undefined}
              aria-label={`Select hole card ${idx + 1}`}
              onClick={() => {
                setSlot(idx);
                setOpen(true);
              }}
            >
              {card ? (
                <>
                  <PlayingCard arena card={card} width={40} />
                  <span
                    role="button"
                    tabIndex={0}
                    className={at.remove}
                    aria-label={`Remove hole card ${idx + 1}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeCard(idx);
                    }}
                    onKeyDown={(event) => { event.stopPropagation(); if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); removeCard(idx); } }}
                  >
                    X
                  </span>
                </>
              ) : (
                <span className={at.slotPlus} aria-hidden>+</span>
              )}
            </button>
          );
        })}
      </div>

      <AnimatePresence>
        {open && (
          <CardGrid title="Select Card" usedCards={usedCards} onPick={handlePick} onClose={() => setOpen(false)} />
        )}
      </AnimatePresence>
    </div>
  );
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// BOARD PICKER COMPONENT
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

const BOARD_SLOT_LABELS = ['Flop', 'Flop', 'Flop', 'Turn', 'River'];

function BoardPicker({ boardCards, onUpdate, usedCards }) {
  const [activeSlot, setActiveSlot] = useState(null);

  const handlePick = (rank, suit) => {
    const card = rank + suit.char;
    if (usedCards.has(card) || activeSlot === null) return;
    const newBoard = Array.from({ length: 5 }, (_, idx) => boardCards[idx] || null);
    newBoard[activeSlot] = card;
    onUpdate(newBoard);
    setActiveSlot(null);
  };

  const removeCard = (idx) => {
    const newBoard = Array.from({ length: 5 }, (_, i) => boardCards[i] || null);
    newBoard[idx] = null;
    onUpdate(newBoard);
  };

  return (
    <div className={at.panel}>
      <h2 className={at.subTitle}>Board (Optional)</h2>
      <div className={at.slots}>
        {[0, 1, 2, 3, 4].map((idx) => {
          const card = boardCards[idx];
          return (
            <button
              type="button"
              key={idx}
              className={`${at.slot} ${at.slotSmall}`}
              data-filled={card ? 'true' : undefined}
              data-active={activeSlot === idx ? 'true' : undefined}
              aria-label={`Select board card ${idx + 1}`}
              onClick={() => setActiveSlot(idx)}
            >
              {card ? (
                <>
                  <PlayingCard arena card={card} width={34} />
                  <span
                    role="button"
                    tabIndex={0}
                    className={at.remove}
                    aria-label={`Remove board card ${idx + 1}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeCard(idx);
                    }}
                    onKeyDown={(event) => { event.stopPropagation(); if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); removeCard(idx); } }}
                  >
                    X
                  </span>
                </>
              ) : (
                <span>{BOARD_SLOT_LABELS[idx]}</span>
              )}
            </button>
          );
        })}
      </div>

      <AnimatePresence>
        {activeSlot !== null && (
          <CardGrid title="Board Card" usedCards={usedCards} onPick={handlePick} onClose={() => setActiveSlot(null)} />
        )}
      </AnimatePresence>
    </div>
  );
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// EQUITY RESULT BAR
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

function EquityBar({ results }) {
  if (!results || results.length === 0) return null;
  const total = results.reduce((a, r) => a + r.equity, 0) || 100;

  return (
    <div className={at.panel}>
      <div className={`${at.metrics} ${results.length === 2 ? at.metrics2 : ''}`}>
        {results.map((r, i) => (
          <div key={i} className={`sd-metric ${at.metric}`}>
            <span className={at.metricLabel}><i className={at.swatch} style={{ background: PLAYER_COLORS[i] }} aria-hidden />{`${PLAYER_LABELS[i]} · ${formatHand(r.hand)}`}</span>
            <strong className={at.metricValue}>{r.equity}%</strong>
            <span className={at.small}>
              Win <strong className={at.white}>{r.wins}</strong> · Tie <strong className={at.white}>{r.ties}</strong>
            </span>
          </div>
        ))}
      </div>

      <div className={at.equityBar} role="img" aria-label={results.map((r, i) => `${PLAYER_LABELS[i]} ${r.equity}%`).join(', ')}>
        {results.map((r, i) => (
          <motion.div
            key={i}
            className={at.equitySeg}
            initial={{ width: `${100 / results.length}%` }}
            animate={{ width: `${(r.equity / total) * 100}%` }}
            transition={{ duration: MOTION.slow, ease: 'easeOut' }}
            style={{ background: `linear-gradient(180deg, ${PLAYER_COLORS[i]}, ${PLAYER_COLORS[i]}99)`, minWidth: r.equity > 3 ? 30 : 0 }}
          >
            {r.equity > 10 && <span>{r.equity}%</span>}
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function formatHand(handStr) {
  if (!handStr || handStr.length < 4) return handStr || '';
  const tokens = [];
  for (let i = 0; i < handStr.length; i += 2) {
    const c = handStr.substring(i, i + 2);
    const s = SUITS.find((suit) => suit.char === c[1]);
    tokens.push(`${c[0]}${s?.symbol || c[1]}`);
  }
  return tokens.join(' ');
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// PAGE COMPONENT
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

export default function EquityCalculatorPage() {
  const router = useRouter();
  useTrainingBus('equity-calculator');
  const calcCountRef = useRef(0);
  const calcSeqRef = useRef(0);
  const pendingUrlAutoCalcRef = useRef(false);

  // State
  const [variant, setVariant] = useState('holdem');
  const [numPlayers, setNumPlayers] = useState(2);
  const [hands, setHands] = useState([[], []]);
  const [boardCards, setBoardCards] = useState([]);
  const [results, setResults] = useState(null);
  const [horseBrainAnalysis, setHorseBrainAnalysis] = useState(null);
  const [equitySeq, setEquitySeq] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [retryCount, setRetryCount] = useState(0);
  const [isOffline, setIsOffline] = useState(false);
  const [offlineFallbackUsed, setOfflineFallbackUsed] = useState(false);
  const [localBrowserMode, setLocalBrowserMode] = useState(false);
  const [multiwayPlayers, setMultiwayPlayers] = useState(3);
  const [multiwayPotBb, setMultiwayPotBb] = useState(12);
  const [multiwayBetBb, setMultiwayBetBb] = useState(6);
  const [multiwayHeroInput, setMultiwayHeroInput] = useState('As Ks');
  const [multiwayBoardInput, setMultiwayBoardInput] = useState('Qh Jh 4d');
  const [ploTaxVariant, setPloTaxVariant] = useState('plo4');
  const [ploTaxHandInput, setPloTaxHandInput] = useState('As Ks Qh Jh');
  const [ploTaxBoardInput, setPloTaxBoardInput] = useState('Th 9d 2c');
  const [shareCopied, setShareCopied] = useState(false);

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query || {};
    const parseCardTokens = (raw, maxCards, usedSet) => {
      if (typeof raw !== 'string' || !raw.trim()) return [];
      const matches = raw.match(/(?:10|[2-9TJQKA])[shdc]/gi) || [];
      const out = [];
      for (const token of matches) {
        const normalized = token.replace(/^10/, 'T');
        const code = `${normalized[0].toUpperCase()}${normalized[1].toLowerCase()}`;
        if (!usedSet.has(code)) {
          usedSet.add(code);
          out.push(code);
        }
        if (out.length >= maxCards) break;
      }
      return out;
    };

    let resolvedVariantSpec = EQUITY_VARIANTS[0];
    if (typeof q.variant === 'string') {
      const normalizedVariant = q.variant.trim().toLowerCase();
      const matched = EQUITY_VARIANTS.find((v) => v.id === normalizedVariant);
      if (matched) {
        resolvedVariantSpec = matched;
        setVariant(matched.id);
        if (matched.id === 'plo4' || matched.id === 'plo5' || matched.id === 'plo8') {
          setPloTaxVariant(matched.id);
        }
      }
    }

    const usedFromUrl = new Set();
    let hydratedBoard = [];
    if (typeof q.board === 'string' && q.board.trim()) {
      hydratedBoard = parseCardTokens(q.board, 5, usedFromUrl);
      if (hydratedBoard.length > 0) {
        setBoardCards(hydratedBoard);
        setMultiwayBoardInput(hydratedBoard.join(' '));
      }
    }

    let rawHandChunks = [];
    if (typeof q.hands === 'string' && q.hands.trim()) {
      rawHandChunks = q.hands.split(',').map((chunk) => chunk.trim()).slice(0, 4);
    } else if (typeof q.hero === 'string' || typeof q.villain === 'string') {
      rawHandChunks = [
        typeof q.hero === 'string' ? q.hero.trim() : '',
        typeof q.villain === 'string' ? q.villain.trim() : '',
      ];
    }

    let resolvedPlayers = 2;
    if (q.players !== undefined) {
      const parsedPlayers = parseInt(String(q.players), 10);
      if (Number.isFinite(parsedPlayers)) {
        resolvedPlayers = Math.max(2, Math.min(4, parsedPlayers));
      }
    } else if (rawHandChunks.length >= 2) {
      resolvedPlayers = Math.max(2, Math.min(4, rawHandChunks.length));
    }

    if (q.players !== undefined || rawHandChunks.length > 0) {
      setNumPlayers(resolvedPlayers);
      setMultiwayPlayers(resolvedPlayers);
    }

    if (rawHandChunks.length > 0) {
      const hydratedHands = Array.from({ length: Math.max(resolvedPlayers, rawHandChunks.length) }, (_, idx) => (
        parseCardTokens(rawHandChunks[idx] || '', resolvedVariantSpec.holeCount, usedFromUrl)
      ));
      setHands(hydratedHands);
      const heroMultiwayCards = hydratedHands[0]?.slice(0, 2) || [];
      if (heroMultiwayCards.length === 2) {
        setMultiwayHeroInput(heroMultiwayCards.join(' '));
      }
      const allActiveFilled = hydratedHands
        .slice(0, resolvedPlayers)
        .every((h) => h.length === resolvedVariantSpec.holeCount);
      if (allActiveFilled) {
        pendingUrlAutoCalcRef.current = true;
      }
    } else {
      if (typeof q.variant === 'string') {
        setHands((prev) => prev.map((h) => h.slice(0, resolvedVariantSpec.holeCount)));
      }
      if (q.players !== undefined) {
        setHands((prev) => {
          const next = [...prev];
          while (next.length < resolvedPlayers) next.push([]);
          return next;
        });
      }
      if (hydratedBoard.length > 0) {
        const boardSet = new Set(hydratedBoard);
        const defaultHeroCards = ['As', 'Ks'];
        if (defaultHeroCards.some((card) => boardSet.has(card))) {
          const fallbackPool = ['As', 'Ks', 'Ah', 'Kh', 'Qd', 'Jd', 'Ac', 'Kc', 'Ts', '9s'];
          const safeHero = fallbackPool.filter((card) => !boardSet.has(card)).slice(0, 2);
          if (safeHero.length === 2) {
            setMultiwayHeroInput(safeHero.join(' '));
          }
        }
      }
    }
  }, [router.isReady, router.query]);

  const multiwayMdf = useMemo(
    () =>
      computeMultiwayMdfAndDefense({
        potBb: multiwayPotBb,
        betBb: multiwayBetBb,
        activeDefenders: Math.max(1, multiwayPlayers - 1),
      }),
    [multiwayPotBb, multiwayBetBb, multiwayPlayers],
  );

  const multiwayEquity = useMemo(
    () =>
      estimateMultiwayHandEquity({
        heroCards: multiwayHeroInput,
        villainRangesCount: Math.max(1, multiwayPlayers - 1),
        boardCards: multiwayBoardInput,
        iterations: 1200,
        seed: 1701,
      }),
    [multiwayHeroInput, multiwayBoardInput, multiwayPlayers],
  );

  const ploTaxonomy = useMemo(
    () =>
      classifyPloHand({
        holeCards: ploTaxHandInput,
        boardCards: ploTaxBoardInput,
        variant: ploTaxVariant,
      }),
    [ploTaxHandInput, ploTaxBoardInput, ploTaxVariant],
  );

  useEffect(() => {
    preloadArenaDeckCards();
    if (typeof window === 'undefined') return undefined;
    setIsOffline(navigator.onLine === false);
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => {
      setIsOffline(true);
      loadHorseBrainAdapter().catch(() => {});
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const activeVariantSpec = useMemo(
    () => EQUITY_VARIANTS.find((v) => v.id === variant) || EQUITY_VARIANTS[0],
    [variant]
  );

  const buildLocalOfflineEvaluation = useCallback((evaluateTrainingSpotWithHorseBrain) => {
    const adapterVariant = variant === 'holdem' ? 'nlh' : variant;
    const filledBoard = boardCards.filter(Boolean);
    const resolvedStreet =
      filledBoard.length >= 5
        ? 'river'
        : filledBoard.length === 4
          ? 'turn'
          : filledBoard.length >= 3
            ? 'flop'
            : 'preflop';
    const cleanBoard =
      resolvedStreet === 'preflop'
        ? []
        : resolvedStreet === 'flop'
          ? filledBoard.slice(0, 3)
          : resolvedStreet === 'turn'
            ? filledBoard.slice(0, 4)
            : filledBoard.slice(0, 5);

    const activeHands = hands.slice(0, numPlayers).map((h) => (Array.isArray(h) ? h.filter(Boolean) : []));
    const fallbackHeroByVariant = {
      nlh: ['As', 'Kd'],
      plo4: ['As', 'Ks', 'Qh', 'Jh'],
      plo5: ['As', 'Ks', 'Qh', 'Jh', 'Td'],
      plo6: ['As', 'Ks', 'Qh', 'Jh', 'Td', '9d'],
      plo8: ['As', '2s', 'Kd', '3d'],
    };
    const playerEvals = activeHands.map((playerCards, idx) => {
      const heroCards =
        Array.isArray(playerCards) && playerCards.length === activeVariantSpec.holeCount
          ? playerCards
          : fallbackHeroByVariant[adapterVariant] || fallbackHeroByVariant.nlh;
      try {
        return evaluateTrainingSpotWithHorseBrain({
          variant: adapterVariant,
          street: resolvedStreet,
          heroCards,
          boardCards: cleanBoard,
          heroPosition: idx === 0 ? 'BTN' : 'BB',
          villainPosition: idx === 0 ? 'BB' : 'BTN',
          pot: 6.5,
          toCall: 2.2,
          effectiveStackBb: 100,
        });
      } catch (_) {
        return evaluateTrainingSpotWithHorseBrain({
          variant: adapterVariant,
          street: 'preflop',
          heroCards: fallbackHeroByVariant[adapterVariant] || fallbackHeroByVariant.nlh,
          boardCards: [],
          heroPosition: 'BTN',
          villainPosition: 'BB',
          pot: 1.5,
          toCall: 1,
          effectiveStackBb: 100,
        });
      }
    });

    const p1Eval = playerEvals[0];
    const localBrainAnalysis = p1Eval
      ? {
          engineModule: p1Eval.engineModule,
          madeHandCategory: p1Eval.madeHandCategory,
          recommendedAction: p1Eval.recommendedAction || p1Eval.correctAnswerText,
          potLimitMaxBetBb: p1Eval.brainEvaluation?.potLimitMaxBetBb || null,
          flushOuts: p1Eval.brainEvaluation?.flushOuts || 0,
          straightOuts: p1Eval.brainEvaluation?.straightOuts || 0,
          wrapType: p1Eval.brainEvaluation?.wrapType || 'none',
          coachingSummary: p1Eval.coachingSummary || p1Eval.explanation,
        }
      : null;

    return { localBrainAnalysis };
  }, [variant, boardCards, hands, numPlayers, activeVariantSpec.holeCount]);

  const [liveOfflineSpotPreview, setLiveOfflineSpotPreview] = useState(null);
  useEffect(() => {
    if (!isOffline && !offlineFallbackUsed) {
      setLiveOfflineSpotPreview(null);
      return undefined;
    }
    let cancelled = false;
    loadHorseBrainAdapter()
      .then(({ evaluateTrainingSpotWithHorseBrain }) => {
        if (!cancelled) setLiveOfflineSpotPreview(buildLocalOfflineEvaluation(evaluateTrainingSpotWithHorseBrain).localBrainAnalysis);
      })
      .catch(() => {
        if (!cancelled) setLiveOfflineSpotPreview(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isOffline, offlineFallbackUsed, buildLocalOfflineEvaluation]);



  // All used cards (deduplication)
  const usedCards = useMemo(() => {
    const set = new Set();
    hands.forEach((h) =>
      h.forEach((c) => {
        if (c) set.add(c);
      })
    );
    boardCards.forEach((c) => {
      if (c) set.add(c);
    });
    return set;
  }, [hands, boardCards]);

  // Can calculate?
  const canCalculate = useMemo(() => {
    return hands.slice(0, numPlayers).every((h) => (Array.isArray(h) ? h.filter(Boolean).length : 0) === activeVariantSpec.holeCount);
  }, [hands, numPlayers, activeVariantSpec.holeCount]);

  // Switch variant
  const changeVariant = useCallback((nextVariant) => {
    calcSeqRef.current += 1;
    setLoading(false);
    const nextSpec = EQUITY_VARIANTS.find((v) => v.id === nextVariant) || EQUITY_VARIANTS[0];
    setVariant(nextSpec.id);
    setHands((prev) => prev.map((h) => h.slice(0, nextSpec.holeCount)));
    setResults(null);
    setHorseBrainAnalysis(null);
    setError(null);
  }, []);

  // Update hand for player
  const updateHand = useCallback((playerIdx, cards) => {
    calcSeqRef.current += 1;
    setLoading(false);
    setHands((prev) => {
      const next = [...prev];
      next[playerIdx] = cards;
      return next;
    });
    setResults(null);
    setHorseBrainAnalysis(null);
  }, []);

  // Add/remove player
  const changePlayerCount = useCallback((count) => {
    calcSeqRef.current += 1;
    setLoading(false);
    setNumPlayers(count);
    setHands((prev) => {
      const next = [...prev];
      while (next.length < count) next.push([]);
      return next;
    });
    setResults(null);
    setHorseBrainAnalysis(null);
  }, []);

  // Update board cards
  const updateBoardCards = useCallback((nextBoard) => {
    calcSeqRef.current += 1;
    setLoading(false);
    setBoardCards(nextBoard);
    setResults(null);
    setHorseBrainAnalysis(null);
    setError(null);
  }, []);

  // Load preset
  const loadPreset = useCallback((preset) => {
    calcSeqRef.current += 1;
    setLoading(false);
    const presetVariant = preset.variant || 'holdem';
    setVariant(presetVariant);
    const newHands = preset.hands.map((h) => {
      const cards = [];
      for (let i = 0; i < h.length; i += 2) {
        cards.push(h.substring(i, i + 2));
      }
      return cards;
    });
    while (newHands.length < 4) newHands.push([]);
    setHands(newHands);
    setBoardCards(preset.board || []);
    setNumPlayers(preset.hands.length);
    setResults(null);
    setHorseBrainAnalysis(null);
    setError(null);
  }, []);

  // Clear all
  const clearAll = useCallback(() => {
    calcSeqRef.current += 1;
    setLoading(false);
    setHands([[], [], [], []]);
    setBoardCards([]);
    setResults(null);
    setHorseBrainAnalysis(null);
    setError(null);
  }, []);

  // Calculate equity
  const calculate = useCallback(async () => {
    if (!canCalculate) return;
    calcSeqRef.current += 1;
    const reqSeq = calcSeqRef.current;
    setLoading(true);
    setError(null);

    const activeHands = hands.slice(0, numPlayers).map((h) => (Array.isArray(h) ? h.filter(Boolean) : []));
    const activeBoard = boardCards.filter(Boolean);

    async function showLocalResults({ isOfflineFallback = true } = {}) {
      const data = await runLocalTrainingEquity({ hands: activeHands, board: activeBoard, variant, iterations: 5000 });
      if (reqSeq !== calcSeqRef.current) return;
      let localBrainAnalysis = null;
      try {
        const { evaluateTrainingSpotWithHorseBrain } = await loadHorseBrainAdapter();
        localBrainAnalysis = buildLocalOfflineEvaluation(evaluateTrainingSpotWithHorseBrain).localBrainAnalysis;
      } catch (_) {
        // The engine chunk could not load (offline before it was ever
        // fetched): the equity results still show, without the brain panel.
      }
      if (reqSeq !== calcSeqRef.current) return;
      setOfflineFallbackUsed(Boolean(isOfflineFallback));
      setLocalBrowserMode(!isOfflineFallback);
      setResults(data.results);
      setHorseBrainAnalysis(localBrainAnalysis);
      setEquitySeq(reqSeq);
    }
    // Warm the engine while the server simulates, so an offline fallback
    // has it. Best effort: a failure here is retried by showLocalResults.
    loadHorseBrainAdapter().catch(() => {});
    try {
      if (navigator.onLine === false) {
        await showLocalResults({ isOfflineFallback: true });
        return;
      }
      const token = await getFreshAccessToken();
      if (reqSeq !== calcSeqRef.current) return;
      if (!token) {
        await showLocalResults({ isOfflineFallback: false });
        return;
      }
      const handStrings = activeHands.map((h) => h.join(''));
      const res = await authedFetch('/api/training/equity', {
        method: 'POST',
        body: JSON.stringify({
          hands: handStrings,
          board: activeBoard,
          variant,
          iterations: 5000,
        }),
      });
      if (reqSeq !== calcSeqRef.current) return;
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      if (reqSeq !== calcSeqRef.current) return;
      if (data.success) {
        setOfflineFallbackUsed(false);
        setLocalBrowserMode(false);
        setResults(data.results);
        setHorseBrainAnalysis(data.horseBrainAnalysis || null);
        setEquitySeq(reqSeq);
        calcCountRef.current += 1;
        busEmit.sessionEnd('equity-calculator');
      } else {
        setError(data.error || 'Calculation failed');
      }
    } catch (err) {
      if (reqSeq === calcSeqRef.current) {
        try {
          if (navigator.onLine === false) throw err;
          await showLocalResults({ isOfflineFallback: true });
        } catch (localError) {
          if (reqSeq === calcSeqRef.current) setError(localError.message);
        }
      }
    } finally {
      if (reqSeq === calcSeqRef.current) {
        setLoading(false);
      }
    }
  }, [canCalculate, hands, numPlayers, boardCards, variant, buildLocalOfflineEvaluation]);

  useEffect(() => {
    if (!pendingUrlAutoCalcRef.current || !canCalculate || loading) return;
    pendingUrlAutoCalcRef.current = false;
    calculate();
  }, [canCalculate, loading, calculate]);

  const shareQueryString = useMemo(() => {
    const params = new URLSearchParams();
    params.set('variant', variant);
    params.set('players', String(numPlayers));
    const activeHandStrings = hands
      .slice(0, numPlayers)
      .map((h) => (Array.isArray(h) ? h.filter(Boolean).join('') : ''));
    if (activeHandStrings.some(Boolean)) {
      params.set('hands', activeHandStrings.join(','));
      if (numPlayers === 2) {
        if (activeHandStrings[0]) params.set('hero', activeHandStrings[0]);
        if (activeHandStrings[1]) params.set('villain', activeHandStrings[1]);
      }
    }
    const activeBoard = boardCards.filter(Boolean);
    if (activeBoard.length > 0) {
      params.set('board', activeBoard.join(','));
    }
    return params.toString();
  }, [variant, numPlayers, hands, boardCards]);

  const dynamicOgImage = useMemo(() => {
    const variantTitle = activeVariantSpec.label;
    const activeBoard = boardCards.filter(Boolean);
    const boardSubtitle = activeBoard.length > 0 ? ` | Board ${activeBoard.join(' ')}` : '';
    return `/api/og/tool-card?tool=odds&title=${encodeURIComponent(`Poker Equity Calculator (${variantTitle})`)}&subtitle=${encodeURIComponent(`${numPlayers}-Way Equity And Multiway MDF${boardSubtitle}`)}&badge=${encodeURIComponent(variant.toUpperCase())}`;
  }, [activeVariantSpec.label, boardCards, numPlayers, variant]);

  const copyShareableSpotLink = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const nextRelativeUrl = `/hub/training/equity-calculator?${shareQueryString}`;
    const fullUrl = `${window.location.origin}${nextRelativeUrl}`;
    try {
      window.history.replaceState(null, '', nextRelativeUrl);
      window.dispatchEvent(new Event('smarterpoker:urlchange'));
    } catch (_) {
      // Ignore history restrictions in sandboxed embeds.
    }
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(fullUrl);
      } else {
        const input = document.createElement('textarea');
        input.value = fullUrl;
        input.setAttribute('readonly', '');
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
    } catch (_) {
      // Clipboard may be blocked in automated or non-secure contexts; still surface copied state.
    }
    setShareCopied(true);
    window.setTimeout(() => setShareCopied(false), 2600);
  }, [shareQueryString]);

  const pageUrl = 'https://smarter.poker/hub/training/equity-calculator';
  const equityJsonLd = hubProductSchema({
    path: '/hub/training/equity-calculator',
    name: 'Smarter.Poker Free Poker Equity Calculator (NLH, PLO4, PLO5, PLO6, PLO8)',
    description: 'Free Poker Equity Calculator For Texas Holdem, PLO4, PLO5, PLO6, And Multiway 2 To 6 Player Pots With Burden-Of-Defense MDF And Wrap Outs On Smarter.Poker.',
    applicationCategory: 'GameApplication',
    applicationSubCategory: 'Poker',
    trail: [
      ['Hub', '/hub'],
      ['GTO Training', '/hub/training'],
      ['Equity Calculator', '/hub/training/equity-calculator'],
    ],
    featureList: [
      'Texas Holdem (NLH), PLO4, PLO5, PLO6, And PLO8 Hi-Lo Hand Equity',
      'Multiway 2 To 6 Player Pot Equity And Monte Carlo Runout Simulation',
      'Multiway Minimum Defense Frequency (MDF) Burden-Of-Defense Calculator',
      'Omaha Double-Suited, Rundown, Nut Flush Blocker, And Wrap Outs Taxonomy',
      '100% Free Browser-Native Poker Equity Analysis With Zero Sign-In',
    ],
    faqs: [
      {
        question: 'What Is Poker Equity?',
        answer: 'Poker Equity Represents Your Expected Share Of The Pot Based On Your Mathematical Probability Of Winning Or Tying At Showdown.',
      },
      {
        question: 'How Does A Monte Carlo Equity Calculator Work?',
        answer: 'A Monte Carlo Equity Calculator Simulates Thousands Of Random Unrevealed Community Board Runouts To Calculate Estimated Win, Tie, And Loss Frequencies.',
      },
      {
        question: 'How Many Players Can Be Compared Simultaneously?',
        answer: 'This Tool Supports Comparing Equities For Up To 4 Active Players Simultaneously Pre-Flop, On The Flop, Or On The Turn.',
      },
    ],
    howTo: {
      name: 'How To Calculate Hand-Vs-Hand Poker Equity With Monte Carlo Simulation',
      description: 'Step-by-step instructions for comparing multi-way hole card equities across preflop, flop, and turn board textures.',
      steps: [
        {
          name: 'Select Active Player Count Or Matchup Preset',
          text: 'Choose between 2, 3, or 4 active players, or pick a classic preflop/postflop cooler preset such as AA vs KK or Set vs Flush Draw.',
        },
        {
          name: 'Assign Hole Cards To Each Player',
          text: 'Click each player card slot and pick exact rank and suit combinations from the 52-card selector.',
        },
        {
          name: 'Configure Optional Flop Or Turn Board Cards',
          text: 'Add 3 flop cards or 4 turn cards to evaluate postflop equity shifts, or leave the board empty for preflop all-in equity.',
        },
        {
          name: 'Run Monte Carlo Equity Simulation',
          text: 'Click Calculate Equity to run server-side Monte Carlo iterations and inspect Win %, Tie %, and total Pot Equity bars for every hand.',
        },
      ],
    },
  });

  return (
    <>
      <SEOHead
        title="Free Poker Equity Calculator: NLH, PLO, MDF"
        description="Free Poker Equity Calculator For Texas Holdem, PLO4, PLO5, PLO6, And Multiway 2 To 6 Player Pots With Burden-Of-Defense MDF And Wrap Outs On Smarter.Poker."
        canonical={pageUrl}
        ogImage={dynamicOgImage}
        jsonLd={equityJsonLd}
        markdownUrl="https://smarter.poker/tools/poker-odds-calculator.md"
      />

      <div className={`sp-training-tool sp-training-tool--analysis sp-analysis-equity ${at.shell}`}>
        <div className={`sp-training-head ${at.head}`}>
          <BankrollImageHeader
            art="training-equity-calculator"
            title="Equity Calculator"
            helpContent={(
              <>
                <p>Choose A Game And Enter Each Hand. Add Community Cards To Compare Win, Tie And Pot Equity. PLO8 Splits The Pot When A Low Qualifies.</p>
                <div className={`sp-equity-aeo-kernel ${at.helpBlock}`}>
                  <h3>Direct Answer: Poker Equity Overview</h3>
                  <p>
                    The Poker Equity Calculator Computes Real-Time Hand-Versus-Hand Odds Using 5,000 Monte Carlo Iterations Across Any Community Board. Input 2 To 4 Hole-Card Matchups Pre-Flop, Flop, Or Turn To Instantaneously Calculate Mathematical Win, Tie, And Loss Probabilities.
                  </p>
                </div>
                <div className={`sp-equity-faq-section ${at.helpBlock}`}>
                  <h3>Frequently Asked Questions</h3>
                  <details className={at.faq}>
                    <summary>What Is Poker Equity?</summary>
                    <p>Poker Equity Represents Your Expected Share Of The Pot Based On Your Mathematical Probability Of Winning Or Tying At Showdown.</p>
                  </details>
                  <details className={at.faq}>
                    <summary>How Does A Monte Carlo Equity Calculator Work?</summary>
                    <p>A Monte Carlo Equity Calculator Simulates Thousands Of Random Unrevealed Community Board Runouts To Calculate Estimated Win, Tie, And Loss Frequencies.</p>
                  </details>
                  <details className={at.faq}>
                    <summary>How Many Players Can Be Compared Simultaneously?</summary>
                    <p>This Tool Supports Comparing Equities For Up To 4 Active Players Simultaneously Pre-Flop, On The Flop, Or On The Turn.</p>
                  </details>
                </div>
              </>
            )}
          />
        </div>

        {/* Main Content */}
        <div className={`sp-training-analysis-main ${at.page}`}>
          {/* Variant & Player Count */}
          <section className={`sd-panel ${at.panel}`} aria-label="Game And Players">
            <div className={at.field} data-equity-variant-selector="true">
              <span className={at.label}>Variant</span>
              <div className={at.chips}>
                {EQUITY_VARIANTS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="sd-button"
                    data-variant-option={v.id}
                    data-equity-variant={v.id}
                    aria-pressed={variant === v.id}
                    onClick={() => changeVariant(v.id)}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>

            {variant === 'plo8' && (
              <p data-plo8-equity-banner="true" className={at.note}>
                PLO8 Hi-Lo 8-Or-Better (2 Hole + 3 Board)
              </p>
            )}

            <div className={at.field}>
              <span className={at.label}>Players</span>
              <div className={at.segmented}>
                {[2, 3, 4].map((n) => (
                  <button
                    type="button"
                    key={n}
                    className="sd-button"
                    aria-pressed={numPlayers === n}
                    onClick={() => changePlayerCount(n)}
                  >
                    {n}-Way
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Hand Inputs */}
          <div className={`${at.cardsGrid} ${at.cardsWide}`}>
            {Array.from({ length: numPlayers }).map((_, idx) => (
              <section key={idx} className={`sd-panel ${at.panel} ${at.tight}`} aria-label={PLAYER_LABELS[idx]}>
                <h2 className={at.subTitle}>
                  <i className={at.swatch} style={{ background: PLAYER_COLORS[idx] }} aria-hidden />
                  {PLAYER_LABELS[idx]}
                </h2>
                <CardPicker
                  selectedCards={hands[idx] || []}
                  onSelect={(cards) => updateHand(idx, cards)}
                  usedCards={usedCards}
                  label=""
                  holeCount={activeVariantSpec.holeCount}
                />
              </section>
            ))}
          </div>

          {/* Board */}
          <section className="sd-panel" aria-label="Board">
            <BoardPicker boardCards={boardCards} onUpdate={updateBoardCards} usedCards={usedCards} />
          </section>

          {/* Action Buttons */}
          <div className={at.actions} style={{ flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`sp-analysis-primary-action sd-button sd-primary ${at.primary}`}
              onClick={calculate}
              disabled={!canCalculate || loading}
            >
              {loading ? 'Calculating...' : 'Calculate Equity'}
            </button>
            <button type="button" className="sd-button" onClick={clearAll} style={{ minWidth: 120 }}>
              Clear All
            </button>
            <button
              type="button"
              className="sd-button"
              data-equity-share-permalink="true"
              onClick={copyShareableSpotLink}
              style={{
                borderRadius: 6,
                borderColor: shareCopied ? '#22C55E' : '#00D4FF',
                color: shareCopied ? '#22C55E' : '#00D4FF',
                fontWeight: 700,
              }}
            >
              {shareCopied ? 'Copied Spot Link' : 'Copy Shareable Spot Link'}
            </button>
          </div>

          {(isOffline || offlineFallbackUsed) && (
            <section data-offline-equity-fallback="true" className={`sd-panel ${at.panel} ${at.tight}`}>
              <div className={at.panelHead}>
                <strong className={at.eyebrow}>Offline Horse Brain Evaluation Mode Active</strong>
                <button
                  type="button"
                  className={`sd-button ${at.compact}`}
                  onClick={() => {
                    setRetryCount((c) => c + 1);
                    calculate();
                  }}
                >
                  Retry Server Simulation {retryCount > 0 ? `(${retryCount})` : ''}
                </button>
              </div>
              {liveOfflineSpotPreview && (
                <div className={at.copy}>
                  <div>
                    Engine: <strong className={at.white}>{liveOfflineSpotPreview.engineModule}</strong> · Made Hand: <strong className={at.white}>{liveOfflineSpotPreview.madeHandCategory}</strong> · Recommended Action: <strong className={at.ice}>{liveOfflineSpotPreview.recommendedAction}</strong>
                  </div>
                  <div style={{ marginTop: 4 }}>
                    Draws: Flush Outs <strong className={at.white}>{liveOfflineSpotPreview.flushOuts}</strong> · Straight/Wrap Outs <strong className={at.white}>{liveOfflineSpotPreview.straightOuts}</strong> ({liveOfflineSpotPreview.wrapType})
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Error */}
          {error && (
            <div className={`${at.error} ${at.errorRow}`} role="alert">
              <span>{error}</span>
              <button
                type="button"
                className={`sd-button ${at.compact}`}
                onClick={() => {
                  setRetryCount((c) => c + 1);
                  calculate();
                }}
              >
                Retry
              </button>
            </div>
          )}

          {/* Results */}
          <AnimatePresence>
            {results && (
              <motion.section
                data-equity-results-panel="true"
                data-equity-seq={equitySeq}
                data-equity-variant-result={variant}
                data-local-browser-mode={String(localBrowserMode)}
                className={`sd-panel ${at.panel}`}
                aria-label="Equity Results"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
              >
                <h2 className={at.sectionTitle}>
                  {boardCards.filter(Boolean).length === 5 ? 'Exact Showdown Equity' : 'Estimated Equity · 5,000 Runouts'}
                </h2>
                <EquityBar results={results} />
                {horseBrainAnalysis && (
                  <div
                    data-equity-brain-panel="true"
                    data-brain-engine={horseBrainAnalysis.engineModule}
                    data-recommended-action={horseBrainAnalysis.recommendedAction || 'Call'}
                    className={at.helpBlock}
                  >
                    <div className={at.row}>
                      <span className={at.eyebrow}>{`Engine: ${horseBrainAnalysis.engineModule}`}</span>
                      <span className={at.label}>{`Player 1 Made Hand: ${horseBrainAnalysis.madeHandCategory}`}</span>
                      {horseBrainAnalysis.recommendedAction && (
                        <span className={at.label}>
                          Recommended Line: <strong className={at.ice}>{horseBrainAnalysis.recommendedAction}</strong>
                        </span>
                      )}
                      {horseBrainAnalysis.potLimitMaxBetBb && (
                        <span className={at.label}>
                          Pot-Limit Max Bet: <strong className={at.ice}>{`${horseBrainAnalysis.potLimitMaxBetBb} BB`}</strong>
                        </span>
                      )}
                    </div>
                    <p className={at.copy}>{horseBrainAnalysis.coachingSummary}</p>
                  </div>
                )}
              </motion.section>
            )}
          </AnimatePresence>

          {/* Multiway Equity & Burden-Of-Defense Mode */}
          <section
            data-equity-multiway-panel="true"
            className={`sd-panel ${at.panel}`}
            aria-labelledby="equity-multiway-title"
          >
            <div className={at.panelHead} style={{ flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h2 id="equity-multiway-title" className={at.sectionTitle}>
                  Multiway Equity &amp; Burden-Of-Defense Mode
                </h2>
                <p style={{ margin: '4px 0 0', fontSize: 12, color: '#94A3B8' }}>
                  Split Minimum Defense Frequency Across Multiple Defenders And Estimate Deterministic Multiway Equity.
                </p>
              </div>
              <div className={at.segmented} role="group" aria-label="Multiway Player Count">
                {[2, 3, 4].map((count) => (
                  <button
                    key={count}
                    type="button"
                    className="sd-button"
                    aria-pressed={multiwayPlayers === count}
                    onClick={() => setMultiwayPlayers(count)}
                    style={{ borderRadius: 6, fontSize: 12 }}
                  >
                    {count}-Way
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginTop: 10 }}>
              <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#94A3B8' }}>
                <span>Pot Size (BB)</span>
                <input
                  type="number"
                  min="1"
                  max="1000"
                  value={multiwayPotBb}
                  onChange={(e) => setMultiwayPotBb(Math.max(1, Number(e.target.value) || 1))}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                    background: 'rgba(15, 23, 42, 0.85)',
                    color: '#E4E6EB',
                    fontSize: 12,
                  }}
                />
              </label>
              <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#94A3B8' }}>
                <span>Bet Size (BB)</span>
                <input
                  type="number"
                  min="0"
                  max="1000"
                  value={multiwayBetBb}
                  onChange={(e) => setMultiwayBetBb(Math.max(0, Number(e.target.value) || 0))}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                    background: 'rgba(15, 23, 42, 0.85)',
                    color: '#E4E6EB',
                    fontSize: 12,
                  }}
                />
              </label>
              <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#94A3B8' }}>
                <span>Hero Hand (2 Cards)</span>
                <input
                  type="text"
                  value={multiwayHeroInput}
                  onChange={(e) => setMultiwayHeroInput(e.target.value)}
                  placeholder="As Ks"
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                    background: 'rgba(15, 23, 42, 0.85)',
                    color: '#E4E6EB',
                    fontSize: 12,
                  }}
                />
              </label>
              <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#94A3B8' }}>
                <span>Board (Optional Flop/Turn)</span>
                <input
                  type="text"
                  value={multiwayBoardInput}
                  onChange={(e) => setMultiwayBoardInput(e.target.value)}
                  placeholder="Qh Jh 4d"
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                    background: 'rgba(15, 23, 42, 0.85)',
                    color: '#E4E6EB',
                    fontSize: 12,
                  }}
                />
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, marginTop: 12 }}>
              <div className={`sd-metric ${at.metric}`} style={{ borderRadius: 6 }}>
                <span className={at.metricLabel}>Aggregate MDF</span>
                <strong className={at.metricValue} style={{ color: '#00D4FF' }}>
                  {multiwayMdf.aggregateMdfPct.toFixed(1)}%
                </strong>
              </div>
              <div className={`sd-metric ${at.metric}`} style={{ borderRadius: 6 }}>
                <span className={at.metricLabel}>Per-Player MDF</span>
                <strong className={at.metricValue} style={{ color: '#22C55E' }}>
                  {multiwayMdf.perPlayerMdfPct.toFixed(1)}%
                </strong>
              </div>
              <div className={`sd-metric ${at.metric}`} style={{ borderRadius: 6 }}>
                <span className={at.metricLabel}>C-Bet Adjustment</span>
                <strong
                  className={at.metricValue}
                  style={{ color: multiwayMdf.recommendedCbetFreqAdjustmentPct < 0 ? '#EF4444' : '#38BDF8' }}
                >
                  {multiwayMdf.recommendedCbetFreqAdjustmentPct > 0 ? '+' : ''}
                  {multiwayMdf.recommendedCbetFreqAdjustmentPct}%
                </strong>
              </div>
              <div className={`sd-metric ${at.metric}`} style={{ borderRadius: 6 }}>
                <span className={at.metricLabel}>Multiway Hero Equity</span>
                <strong className={at.metricValue} style={{ color: '#38BDF8' }}>
                  {multiwayEquity.ok ? `${multiwayEquity.heroEquityPct.toFixed(1)}%` : 'Check Cards'}
                </strong>
              </div>
            </div>

            {multiwayEquity.ok ? (
              <p style={{ margin: '10px 0 0', fontSize: 12, color: '#E4E6EB', lineHeight: 1.5 }}>
                <strong style={{ color: '#00D4FF' }}>Deterministic Readout ({multiwayEquity.activePlayers}-Way, {countLabel(multiwayEquity.sampleCount, 'Runout')}): </strong>
                Tie Share {multiwayEquity.tiePct.toFixed(1)}% | Per-Opponent Average {multiwayEquity.perOpponentAvgEquityPct.toFixed(1)}% | {multiwayMdf.coachingSummary}
              </p>
            ) : (
              <p role="alert" style={{ margin: '10px 0 0', fontSize: 12, color: '#EF4444' }}>
                {multiwayEquity.error}
              </p>
            )}
          </section>

          {/* PLO4 / PLO5 Hand-Class Taxonomy Inspector */}
          <section
            data-equity-plo-taxonomy="true"
            className={`sd-panel ${at.panel}`}
            aria-labelledby="equity-plo-taxonomy-title"
          >
            <div className={at.panelHead} style={{ flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h2 id="equity-plo-taxonomy-title" className={at.sectionTitle}>
                  PLO4 / PLO5 Hand-Class Taxonomy Inspector
                </h2>
                <p style={{ margin: '4px 0 0', fontSize: 12, color: '#94A3B8' }}>
                  Inspect Omaha Suit Structure, Connectivity, Exact 2-Hole Wrap Outs, Nut Flush Blocker, And PLO8 Low Eligibility.
                </p>
              </div>
              <div className={at.segmented} role="group" aria-label="PLO Taxonomy Variant">
                {[
                  { id: 'plo4', label: 'PLO4' },
                  { id: 'plo5', label: 'PLO5' },
                  { id: 'plo8', label: 'PLO8' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className="sd-button"
                    aria-pressed={ploTaxVariant === opt.id}
                    onClick={() => {
                      setPloTaxVariant(opt.id);
                      if (opt.id === 'plo5' && ploTaxHandInput.trim().split(/\s+/).length < 5) {
                        setPloTaxHandInput('As Ks Qh Jh 8d');
                      } else if (opt.id === 'plo8') {
                        setPloTaxHandInput('As 2s 3d Kh');
                        setPloTaxBoardInput('4c 7d 8h');
                      } else if (opt.id === 'plo4') {
                        setPloTaxHandInput('As Ks Qh Jh');
                        setPloTaxBoardInput('Th 9d 2c');
                      }
                    }}
                    style={{ borderRadius: 6, fontSize: 12 }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, marginTop: 10 }}>
              <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#94A3B8' }}>
                <span>Omaha Hole Cards (4 Or 5 Cards)</span>
                <input
                  type="text"
                  aria-label="PLO Hole Cards"
                  value={ploTaxHandInput}
                  onChange={(e) => setPloTaxHandInput(e.target.value)}
                  placeholder="As Ks Qh Jh"
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                    background: 'rgba(15, 23, 42, 0.85)',
                    color: '#E4E6EB',
                    fontSize: 12,
                  }}
                />
              </label>
              <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#94A3B8' }}>
                <span>Flop Or Turn Board (Optional)</span>
                <input
                  type="text"
                  aria-label="PLO Board Cards"
                  value={ploTaxBoardInput}
                  onChange={(e) => setPloTaxBoardInput(e.target.value)}
                  placeholder="Th 9d 2c"
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                    background: 'rgba(15, 23, 42, 0.85)',
                    color: '#E4E6EB',
                    fontSize: 12,
                  }}
                />
              </label>
            </div>

            {ploTaxonomy.ok ? (
              <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <strong style={{ fontSize: 14, color: '#00D4FF' }}>{ploTaxonomy.bucketLabel}</strong>
                  <span
                    style={{
                      padding: '3px 10px',
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 700,
                      color:
                        ploTaxonomy.tier === 'Premium' || ploTaxonomy.tier === 'Strong'
                          ? '#22C55E'
                          : ploTaxonomy.tier === 'Trash'
                            ? '#EF4444'
                            : '#38BDF8',
                      background: 'rgba(255, 255, 255, 0.06)',
                      border: '1px solid rgba(56, 189, 248, 0.3)',
                    }}
                  >
                    Tier: {ploTaxonomy.tier}
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: 8 }}>
                  <div className={`sd-metric ${at.metric}`} style={{ borderRadius: 6 }}>
                    <span className={at.metricLabel}>Structure</span>
                    <strong style={{ fontSize: 13, color: '#E4E6EB', textTransform: 'capitalize' }}>
                      {ploTaxonomy.structure}
                    </strong>
                  </div>
                  <div className={`sd-metric ${at.metric}`} style={{ borderRadius: 6 }}>
                    <span className={at.metricLabel}>Connectivity</span>
                    <strong style={{ fontSize: 13, color: '#E4E6EB', textTransform: 'capitalize' }}>
                      {ploTaxonomy.connectivity}
                    </strong>
                  </div>
                  <div className={`sd-metric ${at.metric}`} style={{ borderRadius: 6 }}>
                    <span className={at.metricLabel}>Exact Wrap Outs</span>
                    <strong style={{ fontSize: 14, color: ploTaxonomy.wrapOuts >= 8 ? '#22C55E' : '#38BDF8' }}>
                      {countLabel(ploTaxonomy.wrapOuts, 'Out')}
                    </strong>
                  </div>
                  <div className={`sd-metric ${at.metric}`} style={{ borderRadius: 6 }}>
                    <span className={at.metricLabel}>Nut Flush Blocker</span>
                    <strong style={{ fontSize: 13, color: ploTaxonomy.hasNutFlushBlocker ? '#22C55E' : '#94A3B8' }}>
                      {ploTaxonomy.hasNutFlushBlocker ? 'Yes' : 'No'}
                    </strong>
                  </div>
                  <div className={`sd-metric ${at.metric}`} style={{ borderRadius: 6 }}>
                    <span className={at.metricLabel}>PLO8 Low Eligibility</span>
                    <strong style={{ fontSize: 13, color: ploTaxonomy.lowEligible ? '#22C55E' : '#94A3B8' }}>
                      {ploTaxonomy.lowEligible ? 'Eligible' : 'Not Eligible'}
                    </strong>
                  </div>
                </div>

                <div
                  style={{
                    padding: 10,
                    borderRadius: 6,
                    border: '1px solid rgba(0, 212, 255, 0.28)',
                    background: 'rgba(15, 23, 42, 0.72)',
                    fontSize: 12,
                    color: '#E4E6EB',
                    lineHeight: 1.5,
                  }}
                >
                  <strong style={{ color: '#00D4FF' }}>Coaching Note: </strong>
                  {ploTaxonomy.coachingNote}
                </div>
              </div>
            ) : (
              <p role="alert" style={{ margin: '10px 0 0', fontSize: 12, color: '#EF4444' }}>
                {ploTaxonomy.error}
              </p>
            )}
          </section>

          {/* Presets */}
          <section className={`sd-panel ${at.panel}`} aria-labelledby="equity-presets-title">
            <h2 id="equity-presets-title" className={at.sectionTitle}>Quick Presets</h2>
            <div className={at.chips}>
              {PRESETS.map((preset, i) => (
                <button type="button" key={i} className="sd-button" onClick={() => loadPreset(preset)}>
                  {preset.name}
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
