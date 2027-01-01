/**
 * CUSTOM SOLVE — Configure & Query Custom GTO Spots
 * ═══════════════════════════════════════════════════════════════════════════
 * Configure positions, stack depth, and board cards, then query the authored
 * preflop reference service or an audited exact root decision when available.
 *
 * Route: /hub/training/custom-solve
 * ═══════════════════════════════════════════════════════════════════════════
 */

// TRAIN-CSS-TOKENS-BATCH4-3 — hex sweep batch 4: literals routed to --sp-* tokens
import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import { useRouter } from 'next/router';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { authedFetch, getFreshAccessToken } from '../../../src/lib/authUtils';
import { supabase } from '../../../src/lib/supabase';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';
import TrainingSignInPrompt from '../../../src/components/training/TrainingSignInPrompt';
import { createBoundedTrainingFetch } from '../../../src/lib/training/boundedTrainingFetch';
import { buildCustomTrainingArenaHref } from '../../../src/lib/training/horseBrainTrainingAdapter';

import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import at from '../../../src/styles/training/analysis-tools.module.css';
import cs from '../../../src/styles/training/custom-solve.module.css';
const trainingFetch = createBoundedTrainingFetch(authedFetch);

const CUSTOM_SOLVE_FAQS = Object.freeze([
  {
    q: 'What Is The Difference Between The 100BB Preflop Reference And An Audited Postflop Root Node?',
    a: 'When Fewer Than Three Board Cards Are Selected, Custom Solve Queries The Authored 6-Max 100BB First-In Raising Reference For Your Chosen Seat. Once Three To Five Concrete Board Cards Are Selected, Custom Solve Queries Only Exact Audited PioSOLVER 3.8.0 Artifacts Matching Your Positions, Effective Stack, And Texture, Failing Closed Instead Of Inventing Estimates.',
  },
  {
    q: 'How Does The On-Demand M1 And M2 PioSOLVER 3.8.0 Queue Work For Unsolved Boards?',
    a: 'If A Specific 3-Card Flop, Matchup, And Stack Depth Does Not Yet Exist In The Global Catalog, Signed-In Players Can Submit It Directly To The On-Demand M1 And M2 PioSOLVER Queue. Duplicate Detection Prevents Redundant Jobs, Live Queue Monitoring Tracks Position And ETA, And Completed Artifacts Open Directly Inside Pro Spot Lab And Arena Drills.',
  },
  {
    q: 'How Do I Turn A Custom Solve Configuration Into A 10-Hand Live Practice Session?',
    a: 'Use The Lock Spot And Drill 10 Hands Button Inside The Hand-Class Action Frequency Matrix To Launch The Training Arena Pre-Configured To Your Exact Hero Position, Target Street, And Stack Depth. Combining Solver Matrix Inspection With Immediate Active Drilling Reinforces Both Range Structure And In-Game Execution.',
  },
]);

const CUSTOM_SOLVE_FAQ_SCHEMA = Object.freeze({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  '@id': 'https://smarter.poker/hub/training/custom-solve#faq',
  url: 'https://smarter.poker/hub/training/custom-solve',
  inLanguage: 'en-US',
  mainEntity: CUSTOM_SOLVE_FAQS.map((item) => ({
    '@type': 'Question',
    name: item.q,
    acceptedAnswer: {
      '@type': 'Answer',
      text: item.a,
    },
  })),
});


const CUSTOM_SOLVE_VARIANTS = [
  { id: 'nlh', label: 'NLH' },
  { id: 'plo4', label: 'PLO4' },
  { id: 'plo5', label: 'PLO5' },
  { id: 'plo6', label: 'PLO6' },
  { id: 'plo8', label: 'PLO8' },
];

const HEATMAP_HAND_CLASSES_BY_VARIANT = {
  nlh: [
    { label: 'AA', cards: ['As', 'Ah'] },
    { label: 'KK', cards: ['Ks', 'Kh'] },
    { label: 'AKs', cards: ['As', 'Ks'] },
    { label: 'AQs', cards: ['As', 'Qs'] },
    { label: 'KQs', cards: ['Ks', 'Qs'] },
    { label: 'JTs', cards: ['Js', 'Ts'] },
    { label: '98s', cards: ['9s', '8s'] },
    { label: '77', cards: ['7s', '7h'] },
  ],
  plo4: [
    { label: 'AAKKds', cards: ['As', 'Ks', 'Ah', 'Kh'] },
    { label: 'AKQJds', cards: ['As', 'Qs', 'Kh', 'Jh'] },
    { label: 'KQT9ds', cards: ['Ks', 'Ts', 'Qh', '9h'] },
    { label: 'J987ds', cards: ['Js', '8s', '9h', '7h'] },
  ],
  plo5: [
    { label: 'AAKKds', cards: ['As', 'Ks', 'Ah', 'Kh', 'Qd'] },
    { label: 'AKQJds', cards: ['As', 'Qs', 'Kh', 'Jh', 'Td'] },
    { label: 'KQT9ds', cards: ['Ks', 'Ts', 'Qh', '9h', '8d'] },
    { label: 'J987ds', cards: ['Js', '8s', '9h', '7h', '6d'] },
  ],
  plo6: [
    { label: 'AAKKds', cards: ['As', 'Ks', 'Ah', 'Kh', 'Qd', 'Jd'] },
    { label: 'AKQJds', cards: ['As', 'Qs', 'Kh', 'Jh', 'Td', '9d'] },
    { label: 'KQT9ds', cards: ['Ks', 'Ts', 'Qh', '9h', '8d', '7d'] },
    { label: 'J987ds', cards: ['Js', '8s', '9h', '7h', '6d', '5d'] },
  ],
  plo8: [
    { label: 'AA23ds', cards: ['As', '2s', 'Ah', '3h'] },
    { label: 'AAK2ds', cards: ['As', '2s', 'Ah', 'Kh'] },
    { label: 'A234ds', cards: ['As', '3s', '2h', '4h'] },
    { label: 'AKQJds', cards: ['As', 'Qs', 'Kh', 'Jh'] },
  ],
};

// TRAIN-CSS-MOTION-ADOPT-11 — durations routed through MOTION tokens matched to
// --sp-motion-* CSS contract (TRAIN-CSS-MOTION-1). Values kept in seconds (the
// framer-motion contract) while the CSS sweep still collapses them under
// prefers-reduced-motion via the body.world-training override.
const MOTION = { fast: 0.12, standard: 0.2, slow: 0.32, glacial: 0.52 };

// ═══════════════════════════════════════════════════════════════════════════
// PRESETS & CONSTANTS
// ═══════════════════════════════════════════════════════════════════════════

const POSITIONS = ['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB'];
const PREFLOP_RFI_POSITIONS = POSITIONS.filter((position) => position !== 'BB');

const ALL_CARD_RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
const ALL_CARD_SUITS = [
  { s: 'h', symbol: '♥', color: 'var(--sp-accent-red)' },
  { s: 'd', symbol: '♦', color: 'var(--sp-accent-blue)' },
  { s: 'c', symbol: '♣', color: 'var(--sp-accent-green)' },
  { s: 's', symbol: '♠', color: 'var(--sp-fg-muted)' },
];

function preflopHandCombos(hand) {
  if (hand?.length === 2) return 6;
  if (hand?.endsWith('s')) return 4;
  if (hand?.endsWith('o')) return 12;
  return 0;
}

// HARDENED: Deterministic hash for stable runout values (no flickering)
function BoardCardSelector({ boardCards, setBoardCards }) {
  const [selectorOpen, setSelectorOpen] = useState(null); // index to fill (0-4)
  const usedCards = new Set(boardCards.filter(Boolean));

  const pickCard = (card) => {
    if (selectorOpen === null) return;
    const updated = [...boardCards];
    updated[selectorOpen] = card;
    setBoardCards(updated);
    // Auto-advance to next empty slot
    const next = updated.findIndex((c, i) => i > selectorOpen && !c);
    setSelectorOpen(next >= 0 ? next : null);
  };

  const clearCard = (idx) => {
    const updated = [...boardCards];
    updated[idx] = null;
    // Clear downstream cards
    for (let i = idx; i < 5; i++) updated[i] = null;
    setBoardCards(updated);
  };

  const slotLabels = ['Flop 1', 'Flop 2', 'Flop 3', 'Turn', 'River'];

  return (
    <div className={at.field}>
      <span className={at.label}>Board Cards (Optional)</span>
      <div className={cs.boardSlots}>
        {slotLabels.map((label, i) => {
          const card = boardCards[i];
          const isActive = selectorOpen === i;
          const suit = card ? ALL_CARD_SUITS.find((s) => s.s === card[1]) : null;
          return (
            <div key={i} className={cs.boardSlot}>
              <span>{label}</span>
              <button
                type="button"
                className={at.slot}
                data-filled={card ? 'true' : undefined}
                data-active={isActive ? 'true' : undefined}
                aria-label={card ? `Clear ${label} (${card})` : `Pick ${label}`}
                onClick={() => (card ? clearCard(i) : setSelectorOpen(isActive ? null : i))}
              >
                {card ? (
                  <span className={cs.slotCard}>
                    <span>{card[0]}</span>
                    <span className={cs.suitMark} data-suit={suit?.s}>{suit?.symbol}</span>
                  </span>
                ) : (
                  <span className={at.slotPlus} aria-hidden>+</span>
                )}
              </button>
            </div>
          );
        })}
      </div>

      {/* Card Picker */}
      <AnimatePresence>
        {selectorOpen !== null && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className={`sd-panel ${at.panel} ${at.tight}`}
            style={{ overflow: 'hidden' }}
            role="group"
            aria-label={`Pick ${slotLabels[selectorOpen]}`}
          >
            <div className={at.pickerHead}>
              <span className={at.eyebrow}>Pick {slotLabels[selectorOpen]}</span>
              <button type="button" className={`sd-button ${at.close}`} onClick={() => setSelectorOpen(null)} aria-label="Close Card Picker">
                ✕
              </button>
            </div>
            {ALL_CARD_SUITS.map((suit) => (
              <div key={suit.s} className={cs.rankRow}>
                {ALL_CARD_RANKS.map((rank) => {
                  const card = rank + suit.s;
                  const used = usedCards.has(card);
                  return (
                    <button
                      key={card}
                      type="button"
                      data-allow-small="true"
                      data-training-raw-control="true"
                      className={cs.rankPick}
                      data-suit={suit.s}
                      disabled={used}
                      aria-label={`${rank}${suit.symbol}`}
                      onClick={() => pickCard(card)}
                    >
                      {rank}
                    </button>
                  );
                })}
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// RANGE GRID VISUAL — Interactive 13×13 Grid for Solver Results
// ═══════════════════════════════════════════════════════════════════════════



// ═══════════════════════════════════════════════════════════════════════════
// RESULT DISPLAY
// ═══════════════════════════════════════════════════════════════════════════

function SolveResult({ heroPos, villainPos, config, result }) {
  if (!result) return null;
  const isPreflopRfi = (config.boardCards?.filter(Boolean).length || 0) < 3;
  const actionFill = (action) => (
    action === 'Raise'
      ? 'var(--sp-accent-red)'
      : action === 'Call'
        ? 'var(--sp-accent-green)'
        : action === 'Fold'
          ? 'var(--sp-fg-dim)'
          : 'var(--sp-accent-blue)'
  );

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`sd-panel ${at.panel}`}
      aria-labelledby="cs-result-title"
    >
      <div className={at.panelHead}>
        <div>
          <h2 id="cs-result-title" className={at.sectionTitle}>
            {isPreflopRfi ? `${heroPos} First-In RFI` : `${heroPos} Vs ${villainPos}`}
          </h2>
          <p className={at.small}>
            6-Max Cash · {config.stackDepth}BB · {isPreflopRfi ? 'Authored First-In Reference' : 'Board Reference Query'}
          </p>
        </div>
        <span className={at.tag}>{result.authorityLabel || 'Audited Solver Result'}</span>
      </div>

      {result.message && <p className={at.copy}>{result.message}</p>}

      {/* Strategy */}
      <div className={at.field}>
        <h3 className={at.label}>Action Frequency Reference</h3>
        {(Array.isArray(result?.actions) ? result.actions : []).map((a) => (
          <div key={a.action} className={cs.actionRow}>
            <span className={cs.actionSwatch} style={{ background: actionFill(a.action) }} aria-hidden />
            <span>{a.action}</span>
            <div className={at.track}>
              <motion.div
                className={at.fill}
                initial={{ width: 0 }}
                animate={{ width: `${a.freq}%` }}
                transition={{ duration: MOTION.slow }}
                style={{ background: actionFill(a.action) }}
              />
            </div>
            <span>{a.freq}%</span>
          </div>
        ))}
      </div>

      {/* Range Text */}
      {result.range && (
        <div className={at.helpBlock}>
          <h3 className={at.label}>Hands ({result.rangePercent || 0}% Of Combos)</h3>
          <p className={cs.rangeText}>{result.range}</p>
        </div>
      )}
    </motion.section>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// MAIN PAGE
// ═══════════════════════════════════════════════════════════════════════════

export default function CustomSolvePage() {
  const router = useRouter();
  useTrainingBus('custom-solve');

  // Configuration state
  const [heroPos, setHeroPos] = useState('BTN');
  const [villainPos, setVillainPos] = useState('BB');
  const [stackDepth, setStackDepth] = useState(100);
  const [boardCards, setBoardCards] = useState([null, null, null, null, null]);
  const [activeVariant, setActiveVariant] = useState('nlh');

  // Results state
  const [result, setResult] = useState(null);
  const [solverMatrix, setSolverMatrix] = useState(null);
  const [preflopGrid, setPreflopGrid] = useState(null);
  const [queueStatus, setQueueStatus] = useState(null);
  const [queueLoading, setQueueLoading] = useState(false);
  const [queuedJobs, setQueuedJobs] = useState([]);
  const [queueAuthRequired, setQueueAuthRequired] = useState(false);
  const [queueListError, setQueueListError] = useState('');
  const [realtimeReadyJob, setRealtimeReadyJob] = useState(null);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const queueAbortRef = useRef(null);
  const solveAbortRef = useRef(null);

  const refreshQueueJobs = useCallback(async () => {
    const token = await getFreshAccessToken();
    if (!token) {
      setQueueAuthRequired(true);
      setQueuedJobs([]);
      setQueueListError('');
      return;
    }
    queueAbortRef.current?.abort();
    const controller = new AbortController();
    queueAbortRef.current = controller;
    try {
      const res = await trainingFetch('/api/training/custom-solve-queue', { signal: controller.signal });
      if (controller.signal.aborted) return;
      const json = await res.json().catch(() => null);
      if (controller.signal.aborted) return;
      const rows = Array.isArray(json?.requests)
        ? json.requests
        : (Array.isArray(json?.jobs) ? json.jobs : null);
      if (res.ok && json?.success && rows) {
        setQueueAuthRequired(false);
        setQueuedJobs(rows);
        setQueueListError('');
      } else if (res.status === 401) {
        setQueueAuthRequired(true);
        setQueuedJobs([]);
        setQueueListError('');
      }
    } catch { /* non-blocking queue list */ }
  }, []);

  useEffect(() => {
    let active = true;
    let channel = null;
    refreshQueueJobs();
    if (typeof window === 'undefined' || !supabase) {
      return () => {
        active = false;
        queueAbortRef.current?.abort();
        solveAbortRef.current?.abort();
      };
    }
    (async () => {
      const token = await getFreshAccessToken();
      if (!active || !token) return;
      try {
        channel = supabase
          .channel('training-custom-solve-queue-live')
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'training_custom_solve_queue' },
            (payload) => {
              const nextRow = payload?.new;
              if (nextRow?.status === 'completed') {
                setRealtimeReadyJob(nextRow);
              }
              refreshQueueJobs();
            },
          )
          .subscribe((status) => {
            if (active) setRealtimeConnected(status === 'SUBSCRIBED');
          });
      } catch {
        if (active) setRealtimeConnected(false);
      }
    })();
    return () => {
      active = false;
      queueAbortRef.current?.abort();
      solveAbortRef.current?.abort();
      if (channel && supabase) {
        try { supabase.removeChannel(channel); } catch { /* ignore */ }
      }
    };
  }, [refreshQueueJobs]);

  const selectedBoard = useMemo(() => boardCards.filter(Boolean), [boardCards]);

  const duplicateQueuedJob = useMemo(() => {
    if (selectedBoard.length < 3 || !Array.isArray(queuedJobs) || queuedJobs.length === 0) return null;
    const targetBoardKey = [...selectedBoard].map((c) => String(c || '').trim()).sort().join('|');
    return queuedJobs.find((job) => {
      const jobBoard = Array.isArray(job?.board_cards) ? job.board_cards : [];
      if (jobBoard.length !== selectedBoard.length) return false;
      const jobBoardKey = [...jobBoard].map((c) => String(c || '').trim()).sort().join('|');
      return (
        jobBoardKey === targetBoardKey
        && String(job.hero_position || '').toUpperCase() === heroPos
        && String(job.villain_position || '').toUpperCase() === villainPos
        && Number(job.stack_depth) === Number(stackDepth)
      );
    }) || null;
  }, [queuedJobs, selectedBoard, heroPos, villainPos, stackDepth]);

  const activeQueueMeta = useMemo(() => {
    const pending = (queuedJobs || []).filter((j) => j?.status === 'queued' || j?.status === 'running');
    const byId = new Map();
    const chronological = [...pending].sort(
      (a, b) => Date.parse(a?.created_at || 0) - Date.parse(b?.created_at || 0),
    );
    chronological.forEach((job, idx) => {
      const position = Number.isInteger(Number(job?.queue_position)) ? Number(job.queue_position) : idx + 1;
      const etaMinutes = Number.isFinite(Number(job?.eta_minutes)) ? Number(job.eta_minutes) : position * 2;
      byId.set(job.id, { position, etaMinutes });
    });
    return { pendingCount: pending.length, byId };
  }, [queuedJobs]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const selectedBoardCount = selectedBoard.length;
  const isPreflopRfi = selectedBoardCount < 3;

  const effectiveBrainStreet = useMemo(() => {
    if (selectedBoardCount >= 5) return 'river';
    if (selectedBoardCount === 4) return 'turn';
    if (selectedBoardCount === 3) return 'flop';
    return 'flop';
  }, [selectedBoardCount]);

  // Real audited/reference hand-class matrix (zero heuristic horseBrain scoring).
  const heatmapCells = useMemo(() => {
    const handList = HEATMAP_HAND_CLASSES_BY_VARIANT[activeVariant] || HEATMAP_HAND_CLASSES_BY_VARIANT.nlh;
    if (solverMatrix?.grid) {
      const actionLabelById = Object.fromEntries((solverMatrix.actions || []).map((a) => [a.id, a.label]));
      return handList
        .filter((h) => solverMatrix.grid[h.label])
        .map((handEntry) => {
          const cell = solverMatrix.grid[handEntry.label];
          const bestId = cell.dominantAction || '';
          return {
            label: handEntry.label,
            cards: handEntry.cards,
            recommendedAction: actionLabelById[bestId] || bestId,
            recommendedId: bestId,
            frequencyPct: Math.round(Number(cell.frequencies?.[bestId] || 0)),
            evBb: Number(cell.evBb || 0),
            combos: cell.combos || 0,
          };
        });
    }
    if (preflopGrid) {
      return handList.map((handEntry) => {
        const entry = preflopGrid[handEntry.label] || null;
        if (!entry) {
          return {
            label: handEntry.label,
            cards: handEntry.cards,
            recommendedAction: 'Fold',
            recommendedId: 'fold',
            frequencyPct: 100,
            evBb: null,
            combos: null,
          };
        }
        const sorted = Object.entries(entry).sort((a, b) => Number(b[1]) - Number(a[1]));
        const [topAction, topFreq] = sorted[0] || ['Fold', 100];
        return {
          label: handEntry.label,
          cards: handEntry.cards,
          recommendedAction: topAction,
          recommendedId: /raise|bet/i.test(topAction) ? 'r' : 'fold',
          frequencyPct: Math.round(Number(topFreq) || 0),
          evBb: null,
          combos: null,
        };
      });
    }
    return [];
  }, [activeVariant, solverMatrix, preflopGrid]);

  const arenaLaunchHref = useMemo(
    () =>
      buildCustomTrainingArenaHref(
        {
          gameId: activeVariant === 'nlh' ? 'cash-002' : 'cash-005',
          variant: activeVariant,
          street: effectiveBrainStreet,
          position: heroPos,
          stackDepth,
          questionsCount: 10,
        },
        'custom-solve',
      ),
    [activeVariant, effectiveBrainStreet, heroPos, stackDepth],
  );

  useEffect(() => {
    if (!isPreflopRfi) return;
    if (!PREFLOP_RFI_POSITIONS.includes(heroPos)) setHeroPos('BTN');
    if (stackDepth !== 100) setStackDepth(100);
  }, [heroPos, isPreflopRfi, stackDepth]);

  const selectHeroPosition = useCallback((nextPosition) => {
    setHeroPos(nextPosition);
    setVillainPos((currentVillain) => (
      currentVillain === nextPosition
        ? POSITIONS.find((candidate) => candidate !== nextPosition) || 'BB'
        : currentVillain
    ));
  }, []);

  const handleSolve = useCallback(async () => {
    solveAbortRef.current?.abort();
    const controller = new AbortController();
    solveAbortRef.current = controller;
    setLoading(true);
    setError(null);

    try {
      const selectedBoard = boardCards.filter(Boolean);
      if (selectedBoard.length < 3) {
        const res = await trainingFetch(
          `/api/training/preflop-ranges?gameType=cash_6max&stackDepth=100&position=${heroPos}&scenario=rfi`,
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        const data = await res.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (!res.ok || !data?.range) throw new Error(data?.error || `Request failed (${res.status})`);

        const comboWeightedTotals = {};
        let totalCombos = 0;
        Object.entries(data.range.gridData || {}).forEach(([hand, entry]) => {
          const combos = preflopHandCombos(hand);
          totalCombos += combos;
          if (!entry) {
            comboWeightedTotals.Fold = (comboWeightedTotals.Fold || 0) + (100 * combos);
            return;
          }
          Object.entries(entry).forEach(([actionName, frequency]) => {
            comboWeightedTotals[actionName] =
              (comboWeightedTotals[actionName] || 0) + ((Number(frequency) || 0) * combos);
          });
        });
        setSolverMatrix(null);
        setPreflopGrid(data.range.gridData || null);
        setResult({
          source: data.range.source,
          isEstimate: true,
          authorityLabel: 'Authored Reference',
          message: `${data.range.spotLabel}. ${data.range.provenance?.disclosure || 'This is an authored reference, not a solver-exact export.'}`,
          actions: Object.entries(comboWeightedTotals).map(([actionName, total]) => ({
            action: actionName,
            freq: Math.round(total / Math.max(1, totalCombos)),
          })),
          range: null,
          rangePercent: data.range.stats?.rfiPct || 0,
        });
      } else {
        setPreflopGrid(null);
        setSolverMatrix(null);
        setQueueStatus(null);
        const token = await getFreshAccessToken();
        if (controller.signal.aborted) return;
        if (!token) {
          setError('Sign In Required To Query Audited Postflop PioSOLVER Root Nodes.');
          return;
        }
        const res = await trainingFetch('/api/training/solver-api', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            heroPosition: heroPos,
            villainPosition: villainPos,
            board: selectedBoard,
            stackDepth,
            gameType: 'cash',
            street: selectedBoard.length === 3 ? 'flop' : selectedBoard.length === 4 ? 'turn' : 'river',
          }),
        });
        if (controller.signal.aborted) return;
        const data = await res.json().catch(() => null);
        if (controller.signal.aborted) return;
        const hasExactSolverResult = data?.source === 'training_solver_artifact_catalog'
          && data?.matchQuality === 'exact_root_node'
          && data?.solution?.isEstimate === false
          && data?.solution?.actions
          && typeof data.solution.actions === 'object';
        if (!res.ok || !hasExactSolverResult) {
          throw new Error(data?.error || 'No audited exact solver result is available for this decision.');
        }
        if (data?.artifactId || data?.scenarioHash) {
          const mq = data.artifactId
            ? `artifactId=${encodeURIComponent(data.artifactId)}`
            : `scenarioHash=${encodeURIComponent(data.scenarioHash)}`;
          const mRes = await trainingFetch(`/api/training/node-range-matrix?${mq}`, { signal: controller.signal }).catch(() => null);
          if (controller.signal.aborted) return;
          const mJson = mRes && mRes.ok ? await mRes.json().catch(() => null) : null;
          if (!controller.signal.aborted && mJson?.success && mJson?.matrix?.grid) setSolverMatrix(mJson.matrix);
        }
        if (controller.signal.aborted) return;
        setResult({
          source: data.source,
          isEstimate: false,
          authorityLabel: 'Audited Solver Result',
          message: data.message,
          actions: Object.entries(data.solution.actions).map(([actionName, frequency]) => ({
            action: actionName.charAt(0).toUpperCase() + actionName.slice(1),
            freq: Math.round(Number(frequency) || 0),
          })),
          range: null,
          rangePercent: 0,
        });
      }
    } catch (e) {
      if (controller.signal.aborted || e?.name === 'AbortError') return;
      console.warn('[App] Handled exception:', e?.message || e);
      setError(e?.message || 'Solve failed. Please try again.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [heroPos, villainPos, stackDepth, boardCards]);

  const handleQueueCustomSolve = useCallback(async () => {
    if (selectedBoard.length < 3) return;
    const token = await getFreshAccessToken();
    if (!token) {
      setQueueAuthRequired(true);
      setQueueStatus({ ok: false, text: 'Sign In Required To Queue An On-Demand PioSOLVER 3.8.0 Solve.' });
      return;
    }
    setQueueLoading(true);
    setQueueStatus(null);
    try {
      const res = await trainingFetch('/api/training/custom-solve-queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          heroPosition: heroPos,
          villainPosition: villainPos,
          stackDepth,
          potType: 'srp',
          boardCards: selectedBoard,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setQueueStatus({ ok: false, text: json?.error || 'Sign In Required To Queue An On-Demand PioSOLVER 3.8.0 Solve.' });
      } else {
        setQueueStatus({ ok: true, text: 'Queued For M1/M2 PioSOLVER 3.8.0 Processing And Global Catalog Archival.' });
        refreshQueueJobs();
      }
    } catch (_err) {
      setQueueStatus({ ok: false, text: 'Unable To Submit Custom Solve Request Right Now.' });
    }
    setQueueLoading(false);
  }, [heroPos, villainPos, stackDepth, selectedBoard, refreshQueueJobs]);

  return (
    <>
      <SEOHead
        title="Custom GTO Spot And Preflop Reference"
        description="Configure Poker Stack Depth, Table Positions, And Action Lines To Query Audited 100BB Preflop Reference Ranges And Postflop Board Data On Smarter.Poker."
        canonical="/hub/training/custom-solve"
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(CUSTOM_SOLVE_FAQ_SCHEMA).replace(/</g, '\\u003c'),
        }}
      />

      <div className={at.shell}>
        <TrainingPageHead slug="training-custom-solve" note="Query Authored Preflop And Audited Root-Node Data" />

        <div className={at.page}>
          {/* Supported corpus — variants are not offered as no-op controls. */}
          <section className={`sd-panel ${at.panel} ${at.tight}`} aria-labelledby="cs-corpus-title">
            <h2 id="cs-corpus-title" className={at.label}>Supported Corpus</h2>
            <strong className={at.subTitle}>6-Max Cash</strong>
            <p className={at.small}>
              {isPreflopRfi
                ? 'Before A Complete Flop Is Selected, This Tool Queries Only The Authored 100BB First-In RFI Reference. No Opponent Exists In A First-In Decision.'
                : 'Postflop Requests Apply Hero, Opponent, Effective Stack, And Every Concrete Board Card. Only An Audited Exact Root Decision Is Displayed. If No Exact Match Exists, The Request Fails Closed And No Modeled Result Is Shown.'}
            </p>
          </section>

          <section className={`sd-panel ${at.panel}`} aria-label="Spot Setup">
            {/* Positions */}
            <div className={at.field}>
              <span className={at.label}>Hero Position</span>
              <div className={at.segmented} role="group" aria-label="Hero Position">
                {(isPreflopRfi ? PREFLOP_RFI_POSITIONS : POSITIONS).map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="sd-button"
                    aria-pressed={heroPos === p}
                    onClick={() => selectHeroPosition(p)}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div className={at.field}>
              <span className={at.label}>{isPreflopRfi ? 'Opponent' : 'Villain Position'}</span>
              {isPreflopRfi ? (
                <p data-preflop-opponent="not-applicable" className={at.note}>
                  Not Applicable For A First-In RFI Node
                </p>
              ) : (
                <div className={at.segmented} role="group" aria-label="Villain Position">
                  {POSITIONS.filter((p) => p !== heroPos).map((p) => (
                    <button
                      key={p}
                      type="button"
                      className="sd-button"
                      aria-pressed={villainPos === p}
                      onClick={() => setVillainPos(p)}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Stack Depth */}
            <div className={at.field}>
              <span className={at.label}>Effective Stack Depth</span>
              <div className={at.segmented} role="group" aria-label="Effective Stack Depth">
                {[20, 40, 60, 100, 150, 200].map((sd) => (
                  <button
                    key={sd}
                    type="button"
                    className="sd-button"
                    aria-pressed={stackDepth === sd}
                    onClick={() => {
                      if (!isPreflopRfi || sd === 100) setStackDepth(sd);
                    }}
                    disabled={isPreflopRfi && sd !== 100}
                    aria-label={`${sd} big blinds${isPreflopRfi && sd !== 100 ? ' unavailable for the first-in reference' : ''}`}
                  >
                    {sd}BB
                  </button>
                ))}
              </div>
            </div>

            {/* Board Card Selector */}
            <BoardCardSelector boardCards={boardCards} setBoardCards={setBoardCards} />

            {/* Solve Button */}
            <motion.button
              type="button"
              className={`sd-button sd-primary ${at.primary}`}
              whileTap={{ scale: 0.98 }}
              onClick={handleSolve}
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className={at.spinner} style={{ inlineSize: 16, blockSize: 16, borderWidth: 2 }} aria-hidden />
                  Solving...
                </>
              ) : (
                isPreflopRfi ? 'Load First-In RFI Reference' : 'Solve This Postflop Spot'
              )}
            </motion.button>

            {/* Error */}
            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  role="alert"
                  className={at.error}
                >
                  {error}
                </motion.div>
              )}
            </AnimatePresence>
          </section>

          {/* Result */}
          {result && (
            <SolveResult
              heroPos={heroPos}
              villainPos={villainPos}
              config={{ stackDepth, boardCards }}
              result={result}
            />
          )}

          {/* Hand-Class Action Frequency Matrix / Heatmap (Strictly Solver Or Reference Backed) */}
          <section data-custom-solve-heatmap="true" data-zero-heuristic-heatmap="true" className={`sd-panel ${at.panel}`} aria-labelledby="cs-heatmap-title">
            <div>
              <h2 id="cs-heatmap-title" className={at.sectionTitle}>
                Hand-Class Action Frequency Matrix &amp; Heatmap
              </h2>
              <p className={at.small}>
                {solverMatrix
                  ? `Audited PioSOLVER 3.8.0 Matrix On [${selectedBoard.join(' ')}] At ${stackDepth}BB`
                  : preflopGrid
                    ? `Authored 6-Max 100BB First-In Preflop Reference For ${heroPos}`
                    : 'Run A Query Above To Load Audited PioSOLVER 3.8.0 Or 100BB Preflop Reference Frequencies. No Heuristic Approximation Is Shown.'}
              </p>
            </div>
            <div className={at.field} data-custom-solve-variant-selector="true">
              <span className={at.label}>Matrix &amp; Drill Variant</span>
              <div className={at.segmented} role="group" aria-label="Matrix And Drill Variant">
                {CUSTOM_SOLVE_VARIANTS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="sd-button"
                    data-custom-solve-variant={v.id}
                    aria-pressed={activeVariant === v.id}
                    onClick={() => setActiveVariant(v.id)}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                className="sd-button sd-primary"
                data-lock-spot-drill-cta="true"
                onClick={() => router.push(arenaLaunchHref)}
              >
                Lock Spot &amp; Drill 10 Hands On Club Arena Felt →
              </button>
              {selectedBoard.length >= 3 && !solverMatrix && (
                <button
                  type="button"
                  className="sd-button"
                  data-queue-custom-solve="true"
                  disabled={queueLoading}
                  onClick={handleQueueCustomSolve}
                >
                  {queueLoading ? 'Queueing Solve...' : 'Queue On-Demand M1/M2 PioSOLVER 3.8.0 Solve'}
                </button>
              )}
            </div>
            {queueStatus && (
              <p className={at.small} data-queue-status={queueStatus.ok ? 'ok' : 'error'}>
                {queueStatus.text}
              </p>
            )}
            {duplicateQueuedJob && (
              <div
                data-duplicate-spot-hint="true"
                role="status"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'rgba(15, 23, 42, 0.84)',
                  border: '1px solid rgba(0, 212, 255, 0.35)',
                }}
              >
                <span style={{ fontSize: 12, color: '#E4E6EB' }}>
                  <strong style={{ color: '#00D4FF' }}>Duplicate Spot Detected:</strong>{' '}
                  {duplicateQueuedJob.status === 'completed'
                    ? 'This Exact Board, Stack, And Matchup Already Has A Completed Solve In Your Queue.'
                    : `This Exact Spot Is Already ${String(duplicateQueuedJob.status || 'queued').toUpperCase()} In Your Queue.`}
                </span>
                {duplicateQueuedJob.status === 'completed' && duplicateQueuedJob.result_artifact_id && (
                  <button
                    type="button"
                    className="sd-button sd-primary"
                    onClick={() => router.push(`/hub/training/spot-lab?artifactId=${encodeURIComponent(duplicateQueuedJob.result_artifact_id)}`)}
                  >
                    Open Existing Solve →
                  </button>
                )}
              </div>
            )}

            {heatmapCells.length > 0 && (
              <>
                <div className={cs.heatLegend} aria-hidden>
                  <span><i className={cs.heatSwatch} style={{ background: 'rgba(239, 68, 68, 0.6)' }} />Bet / Raise Lines</span>
                  <span><i className={cs.heatSwatch} style={{ background: 'rgba(56, 189, 248, 0.6)' }} />Check / Call Lines</span>
                </div>

                <div className={cs.heatGrid}>
                  {heatmapCells.map((cell) => {
                    const isAggressive = /^b|^r|allin/i.test(String(cell.recommendedId || ''));
                    return (
                      <div
                        key={cell.label}
                        data-heatmap-hand-cell={cell.label}
                        className={cs.heatCell}
                        data-tone={isAggressive ? 'aggressive' : 'passive'}
                      >
                        <div className={cs.heatTop}>
                          <span>{cell.label}</span>
                          <span>{cell.frequencyPct}%</span>
                        </div>
                        <div className={cs.heatAction}>{cell.recommendedAction}</div>
                        <div className={cs.heatMeta}>
                          {cell.evBb !== null
                            ? `EV ${cell.evBb >= 0 ? `+${cell.evBb}` : cell.evBb} BB · ${cell.combos} Combos`
                            : '100BB Preflop Reference'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>

          <section data-custom-solve-queue-list="true" className={`sd-panel ${at.panel}`} aria-labelledby="cs-queue-title">
            <div className={at.panelHead}>
              <div>
                <h2 id="cs-queue-title" className={at.sectionTitle}>On-Demand M1/M2 PioSOLVER Queue</h2>
                <p className={at.small}>
                  Track Your Queued Custom Solves And Open Completed Matrices Directly In Pro Spot Lab.
                </p>
              </div>
              <button type="button" className="sd-button" onClick={refreshQueueJobs}>
                Refresh Queue
              </button>
            </div>
            <div
              data-custom-solve-realtime="true"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
                padding: '10px 12px',
                borderRadius: 8,
                background: realtimeReadyJob ? 'rgba(244, 248, 255, 0.14)' : 'rgba(15, 23, 42, 0.78)',
                border: realtimeReadyJob ? '1px solid #F4F8FF' : '1px solid rgba(56, 189, 248, 0.28)',
                marginBottom: 10,
              }}
            >
              {realtimeReadyJob ? (
                <>
                  <div style={{ display: 'grid', gap: 2 }}>
                    <strong style={{ fontSize: 13, color: '#F4F8FF' }}>
                      Solve Ready: Open In Spot Lab
                    </strong>
                    <span style={{ fontSize: 12, color: '#E4E6EB' }}>
                      {(realtimeReadyJob.board_cards || []).join(' ')} ({realtimeReadyJob.hero_position} Vs {realtimeReadyJob.villain_position} · {realtimeReadyJob.stack_depth}BB) Completed On M1/M2 PioSOLVER 3.8.0.
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="sd-button sd-primary"
                      onClick={() => router.push(
                        realtimeReadyJob.result_artifact_id
                          ? `/hub/training/spot-lab?artifactId=${encodeURIComponent(realtimeReadyJob.result_artifact_id)}`
                          : '/hub/training/spot-lab',
                      )}
                    >
                      Solve Ready: Open In Spot Lab
                    </button>
                    <button
                      type="button"
                      className="sd-button"
                      onClick={() => router.push(
                        realtimeReadyJob.result_artifact_id
                          ? `/hub/training/arena/cash-002?level=1&artifactId=${encodeURIComponent(realtimeReadyJob.result_artifact_id)}`
                          : arenaLaunchHref,
                      )}
                    >
                      Drill In Arena
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <span style={{ fontSize: 12, color: '#E4E6EB' }}>
                    <strong style={{ color: realtimeConnected ? '#F4F8FF' : '#38BDF8' }}>
                      {realtimeConnected ? 'Realtime Queue Stream Live' : 'M1/M2 Queue Monitor'}
                    </strong>{' '}
                    · {countLabel(activeQueueMeta.pendingCount, 'Pending Job')}
                    {activeQueueMeta.pendingCount > 0 ? ` · Est. Queue ETA ~${activeQueueMeta.pendingCount * 2} Min` : ' · Ready For Immediate Dispatch'}
                  </span>
                  <span style={{ fontSize: 12, color: '#94A3B8' }}>
                    Auto-Notifies When Any Solve Reaches Completed
                  </span>
                </>
              )}
            </div>
            {queueAuthRequired ? (
              <TrainingSignInPrompt
                returnPath="/hub/training/custom-solve"
                message="Sign In To View And Queue On-Demand PioSOLVER 3.8.0 Solves."
              />
            ) : queueListError ? (
              <p className={at.small} style={{ color: '#f87171', marginBottom: 8 }}>
                {queueListError}
              </p>
            ) : null}
            {!queueAuthRequired && queuedJobs.length === 0 ? (
              <p className={at.small}>No Custom Solve Jobs Queued Yet. Pick A 3-Card Flop Above To Queue A Dedicated PioSOLVER 3.8.0 Solve.</p>
            ) : !queueAuthRequired ? (
              <div className={at.list}>
                {queuedJobs.map((job) => {
                  const qMeta = activeQueueMeta.byId.get(job.id) || null;
                  return (
                  <div key={job.id} className={at.listRow} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div>
                      <strong>{(job.board_cards || []).join(' ')} ({job.hero_position} Vs {job.villain_position} · {job.stack_depth}BB)</strong>
                      <div className={at.small}>
                        Status: {String(job.status || 'queued').toUpperCase()}
                        {qMeta ? ` · Queue Position #${qMeta.position} · Est. ~${qMeta.etaMinutes} Min ETA` : ''}
                      </div>
                    </div>
                    {job.status === 'completed' && job.result_artifact_id ? (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="sd-button sd-primary"
                          onClick={() => router.push(`/hub/training/spot-lab?artifactId=${encodeURIComponent(job.result_artifact_id)}`)}
                        >
                          Open Solved Matrix →
                        </button>
                        <button
                          type="button"
                          className="sd-button"
                          onClick={() => router.push(`/hub/training/arena/cash-002?level=1&artifactId=${encodeURIComponent(job.result_artifact_id)}`)}
                        >
                          Drill In Arena
                        </button>
                      </div>
                    ) : (
                      <span className={at.tag}>{String(job.status || 'queued').toUpperCase()}</span>
                    )}
                  </div>
                  );
                })}
              </div>
            ) : null}
          </section>

          {/* Server-Rendered Educational Methodology & FAQ Guide */}
          <section
            data-custom-solve-seo-guide="true"
            aria-labelledby="custom-solve-methodology-heading"
            style={{
              marginTop: 24,
              padding: '22px 20px',
              borderRadius: 8,
              background: '#0a1a2b',
              border: '1px solid rgba(56, 189, 248, 0.24)',
              color: '#E4E6EB',
              display: 'grid',
              gap: 18,
            }}
          >
            <header style={{ display: 'grid', gap: 6 }}>
              <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#00D4FF' }}>
                Audited GTO Solver Query Engine
              </p>
              <h2 id="custom-solve-methodology-heading" style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#E4E6EB', lineHeight: 1.3 }}>
                How Custom GTO Spot Queries And On-Demand PioSOLVER 3.8.0 Queues Work
              </h2>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.65, color: '#94a3b8' }}>
                Serious Holdem Study Requires Exact Stack-To-Pot Ratios, Accurate Position Matchups, And Concrete Board Textures Rather Than Vague Rules Of Thumb. Smarter.Poker Custom Solve Gives You Direct Access To Authored 100BB 6-Max First-In Preflop References, Exact Audited PioSOLVER 3.8.0 Postflop Root Nodes, Zero-Heuristic Hand-Class Heatmaps, And An On-Demand Solver Dispatch Queue In One Browser Workspace.
              </p>
            </header>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
              <article style={{ padding: 14, borderRadius: 6, background: '#071321', border: '1px solid rgba(56, 189, 248, 0.18)', display: 'grid', gap: 6 }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#38BDF8' }}>
                  1. Strict Fail-Closed Solver Provenance
                </h3>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                  Every Postflop Result Displayed On Custom Solve Must Match An Exact Validated PioSOLVER 3.8.0 Root Artifact Covering Your Exact Hero Position, Villain Position, Stack Depth, And Flop, Turn, Or River Cards. If An Exact Node Is Not Yet Archived, The Tool Fails Closed Rather Than Substituting Modeled Approximations.
                </p>
              </article>

              <article style={{ padding: 14, borderRadius: 6, background: '#071321', border: '1px solid rgba(56, 189, 248, 0.18)', display: 'grid', gap: 6 }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#38BDF8' }}>
                  2. Hand-Class Action Frequency Heatmaps
                </h3>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                  Inspect Exact Bet, Raise, Check, And Call Frequencies Alongside Expected Value In Big Blinds And Combo Counts Across Key Starting Hand Classes. Seeing How Premium Pairs, Broadway Combos, And Suited Connectors Split Across Aggressive And Passive Lines Clarifies Range Construction On Both Dry And Connected Textures.
                </p>
              </article>

              <article style={{ padding: 14, borderRadius: 6, background: '#071321', border: '1px solid rgba(56, 189, 248, 0.18)', display: 'grid', gap: 6 }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#38BDF8' }}>
                  3. Seamless Spot Lab And Arena Handoff
                </h3>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                  As Soon As A Queued M1 Or M2 PioSOLVER Job Reaches Completed, Realtime Queue Alerts Let You Open The Full 169-Hand Matrix And 52-Card Runout Shift Grid Inside Pro Spot Lab Or Launch An Immediate 10-Hand Arena Drill On The Exact Solved Artifact.
                </p>
              </article>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <Link href="/hub/training/spot-lab" style={{ color: '#00D4FF', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                Open Pro Spot Lab
              </Link>
              <Link href="/hub/training/solutions" style={{ color: '#00D4FF', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                Browse PioSOLVER Solutions Catalog
              </Link>
              <Link href="/hub/training/preflop-charts" style={{ color: '#38BDF8', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                Compare Multi-Stack Preflop Charts
              </Link>
              <Link href="/hub/training/hand-history-upload" style={{ color: '#38BDF8', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                Audit Uploaded Hand Histories
              </Link>
            </div>

            <div style={{ display: 'grid', gap: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#E4E6EB' }}>
                Frequently Asked Questions
              </h3>
              {CUSTOM_SOLVE_FAQS.map((faq) => (
                <article
                  key={faq.q}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 6,
                    background: '#040d18',
                    border: '1px solid rgba(56, 189, 248, 0.16)',
                    display: 'grid',
                    gap: 6,
                  }}
                >
                  <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#38BDF8', lineHeight: 1.4 }}>
                    {faq.q}
                  </h4>
                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                    {faq.a}
                  </p>
                </article>
              ))}
            </div>
          </section>
        </div>
      </div>
      <HubPageSummary page="training-custom-solve" />
    </>
  );
}
