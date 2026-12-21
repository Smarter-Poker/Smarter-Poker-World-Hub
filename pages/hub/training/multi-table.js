/**
 * MULTI-TABLE PRACTICE — Train on 2-4 Tables Simultaneously
 * ═══════════════════════════════════════════════════════════════════════════
 * Render multiple independent GodModeArena instances in a grid layout.
 * Combined stats across all tables. GTO Wizard-style multi-tabling.
 * ═══════════════════════════════════════════════════════════════════════════
 */

// TRAIN-CSS-TOKENS-BATCH5-32 — hex sweep batch 5: literals routed to --sp-* tokens
// TRAIN-CSS-GRADIENT-ADOPT-24 — gradient hex routed to rgba(var(--sp-*-rgb), 1)
import React, { useState, useMemo, useCallback, useEffect } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import SEOHead from '../../../src/components/seo/SEOHead';
import { hubProductSchema } from '../../../src/lib/seo/hubPageSchema';
import { useRouter } from 'next/router';
import dynamic from 'next/dynamic';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { eventBus, EventType } from '../../../src/engine/EventBus';
import { getAuthUser, getFreshAccessToken, authedFetch } from '../../../src/lib/authUtils';
import { normalizeTrainingSessionConfig } from '../../../src/lib/training/sessionConfigContract.mjs';
import { savePracticeSession } from '../../../src/lib/training/practiceSession';
import ConnectionToast from '../../../src/components/training/ConnectionToast';
import PokerSoundManager from '../../../src/components/poker/PokerSoundManager';

import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';
import { MAX_SIMULTANEOUS_TABLES } from '../../../src/lib/training/answerRecordingBudget.mjs';
import tp from '../../../src/styles/training/training-play.module.css';

// Every table records answers against one server counter, and that cap is computed from
// the largest table count offered here (answerRecordingBudget.mjs).
const TABLE_COUNT_OPTIONS = Array.from({ length: MAX_SIMULTANEOUS_TABLES - 1 }, (_, index) => index + 2);
function computePaneSpatialPan(paneIndex, totalTables) {
  const count = Math.max(1, Number(totalTables) || 1);
  if (count <= 1) return 0;
  const idx = Math.max(0, Math.min(count - 1, Number(paneIndex) || 0));
  return Number((((idx / (count - 1)) * 2 - 1) * 0.8).toFixed(2));
}

function resolveDefaultPaneConfigs(baseVariant = 'nlh') {
  const normalizedBase = ['nlh', 'plo4', 'plo5', 'plo6', 'plo8'].includes(String(baseVariant || '').toLowerCase())
    ? String(baseVariant).toLowerCase()
    : 'nlh';
  return [
    { variant: normalizedBase, bettingStructure: normalizedBase === 'nlh' ? 'no_limit' : 'pot_limit', format: 'cash' },
    { variant: normalizedBase, bettingStructure: normalizedBase === 'nlh' ? 'no_limit' : 'pot_limit', format: 'cash' },
    { variant: normalizedBase, bettingStructure: normalizedBase === 'nlh' ? 'no_limit' : 'pot_limit', format: 'cash' },
    { variant: normalizedBase, bettingStructure: normalizedBase === 'nlh' ? 'no_limit' : 'pot_limit', format: 'cash' },
  ];
}

// Dynamic import to avoid SSR issues with the Arena
const GodModeArena = dynamic(() => import('../../../src/components/training/GodModeArena'), {
  ssr: false,
  loading: () => (
    <div className={tp.loadingTable}>Loading Table...</div>
  ),
});

// ═══════════════════════════════════════════════════════════════════════════
// GAME PRESETS FOR MULTI-TABLE
// ═══════════════════════════════════════════════════════════════════════════

const MULTI_TABLE_GAMES = [
  { id: 'cash-002', name: '3-Bet Pots' },
  { id: 'cash-003', name: 'Continuation Betting' },
  { id: 'cash-004', name: 'Check-Raise Defense' },
  { id: 'cash-005', name: 'Blind Defense' },
  { id: 'mtt-001', name: 'ICM Preflop' },
  { id: 'mtt-002', name: 'Short Stack Play' },
  { id: 'mtt-003', name: 'Bubble Play' },
  { id: 'cash-006', name: 'River Decisions' },
];

const MULTI_TABLE_FAQS = Object.freeze([
  {
    question: 'How Many Simultaneous Tables And Poker Variants Does The Multi-Table GTO Simulator Support?',
    answer:
      'You Can Practice Across 2, 3, Or 4 Simultaneous Poker Tables In Five Supported Variants: No-Limit Texas Holdem (NLH), 4-Card PLO4, 5-Card PLO5, 6-Card PLO6, And PLO8 Omaha Hi-Lo. Each Table Runs An Independent Action Clock And Session Receipt.',
  },
  {
    question: 'How Do Keyboard Focus Shortcuts And Spatial Audio Work While Multi-Tabling?',
    answer:
      'Press Tab Or Shift+Tab, Number Keys 1 Through 4, Or Bracket Keys To Switch Active Focus Between Tables Instantly. Stereo Spatial Audio Pans Deal And Turn Alerts Left-To-Right By Table Slot, While Auto-Advance Automatically Moves Focus To The Next Pending Decision.',
  },
  {
    question: 'Is The Multi-Table GTO Practice Simulator Free And Mobile-Friendly?',
    answer:
      'Yes. Multi-Table GTO Practice Is Free With Zero Real-Money Gambling. On Desktop And Tablet Screens, Tables Tile Into A Crisp Container-Responsive Grid; On Phones Below 700 Pixels, A Zero-Reload Tab Switcher Keeps Every Mounted Table Clock And Session Alive.',
  },
]);

const MULTI_TABLE_SCHEMA = hubProductSchema({
  path: '/hub/training/multi-table',
  name: 'Smarter.Poker Free Multi-Table GTO Practice Simulator (NLH And PLO)',
  description:
    'Practice Free Multi-Table GTO Poker Across 2 To 4 Simultaneous NLH, PLO4, PLO5, PLO6, And PLO8 Tables With Live EV Ticker And Spatial Audio On Smarter.Poker.',
  applicationCategory: 'GameApplication',
  applicationSubCategory: 'Poker',
  trail: [
    ['Hub', '/hub'],
    ['GTO Training', '/hub/training'],
    ['Multi-Table GTO Simulator', '/hub/training/multi-table'],
  ],
  featureList: [
    '2, 3, Or 4 Simultaneous Server-Graded GTO Poker Tables',
    'Five Poker Variants: NLH, PLO4, PLO5, PLO6, And PLO8 Hi-Lo',
    'Live Hands-Per-Hour, Accuracy, And Cumulative EV-Loss Ticker',
    'Keyboard Focus Hotkeys (Tab, 1-4, Brackets) And Stereo Spatial Audio Panning',
    'Independent Per-Table Session Receipts With Zero Real-Money Gambling',
  ],
  faqs: MULTI_TABLE_FAQS,
});

// ═══════════════════════════════════════════════════════════════════════════
// MAIN PAGE
// ═══════════════════════════════════════════════════════════════════════════

export default function MultiTablePage() {
  const router = useRouter();
  useTrainingBus('multi-table');
  const [tableCount, setTableCount] = useState(2);
  const [selectedVariant, setSelectedVariant] = useState('nlh');
  const paneConfigs = useMemo(() => resolveDefaultPaneConfigs(selectedVariant), [selectedVariant]);
  const soundMgrRef = React.useRef(null);
  useEffect(() => {
    if (typeof window !== 'undefined' && !soundMgrRef.current) {
      soundMgrRef.current = new PokerSoundManager();
    }
  }, []);
  const [isStarted, setIsStarted] = useState(false);
  const [selectedGames, setSelectedGames] = useState([
    'cash-002',
    'cash-003',
    'cash-004',
    'cash-005',
  ]);
  const [combinedStats, setCombinedStats] = useState({
    totalHands: 0,
    totalCorrect: 0,
    totalEVLoss: 0,
    measuredEVDecisions: 0,
    tablesCompleted: 0,
  });
  const [completedTables, setCompletedTables] = useState(new Set());
  const [showSummary, setShowSummary] = useState(false);
  const [saveStatus, setSaveStatus] = useState(null); // 'saving' | 'saved' | 'error'
  const hasSavedRef = React.useRef(false);
  // #10: which tables have already contributed to combinedStats. See the
  // SESSION_END listener below for why this is a ref and not derived state.
  const reportedTablesRef = React.useRef(new Set());

  // #10: exactly one table owns the keyboard and the confetti canvas at a time.
  // Both are viewport-global in GodModeArena — the key handler is bound to
  // `window` and the confetti is position:fixed — so without a focus owner one
  // keypress answered every table and one table's win animation covered the
  // rest. Clicking a table makes it the owner; the first table owns it on load
  // so the keyboard works before the player has clicked anything.
  const [focusedGameId, setFocusedGameId] = useState(null);
  const [autoAdvancePane, setAutoAdvancePane] = useState(true);
  const [sessionStartedAt, setSessionStartedAt] = useState(null);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const [tableStates, setTableStates] = useState({});
  const tableStatesRef = React.useRef({});
  const liveTableTallyRef = React.useRef({});

  // #10: a phone cannot show two felts side by side.
  //
  // GodModeArena sizes itself from `window.innerWidth`, not from the box it is
  // actually rendered into -- isMobile, isNarrow and the whole scale-lock in
  // UniversalDynamicTable all read the viewport. In a 2-up grid on a 375px
  // phone each cell is 187px wide while the arena inside it still lays out for
  // 375. Measured on production: the board cards overlapped each other and the
  // hero's hole cards, the pot pill sat on top of the board, the drill-name
  // watermark ran through the cards, the EV LOSS / MISTAKES / STREAK /
  // DIFFICULTY strip ran its four labels together with no gap, and table one's
  // header chips were clipped by the cell boundary.
  //
  // Fixing this inside the arena means making a component every training game
  // depends on measure its own container instead of the viewport -- a change
  // with far more blast radius than this screen is worth. The real parity
  // answer is the one GTOW uses anyway: phones do not tile felts. Below the
  // break we show ONE table at a time and put the others behind a switcher.
  // Every arena stays mounted, so the hidden tables keep their hand, their
  // clock and their session; only their visibility changes.
  const [isPhone, setIsPhone] = useState(false);
  useEffect(() => {
    const check = () => setIsPhone(window.innerWidth < 700);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  // #10: identifies one multi-table run. Each arena gets `<runId>-<gameId>` as
  // its sessionId; previously none of them got a sessionId at all.
  const [runId, setRunId] = useState('mt-0');

  // #10: the arena needs a real user id. This page never passed one, so every
  // table mounted with `userId` undefined — the question APIs authenticate by
  // Bearer token so questions still loaded, but per-user progress, mastery and
  // achievement writes had no subject.
  const [userId, setUserId] = useState(null);
  useEffect(() => {
    try {
      setUserId(getAuthUser()?.id || null);
    } catch (e) {
      setUserId(null);
    }
  }, []);

  // Restore the table count and selected drill from bookmarked and shared links.
  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query;
    const requested = parseInt(q.tables, 10);
    if (Number.isFinite(requested) && requested >= 2 && requested <= MAX_SIMULTANEOUS_TABLES) {
      setTableCount(requested);
    }
    if (typeof q.variant === 'string' && ['nlh', 'plo4', 'plo5', 'plo6', 'plo8'].includes(q.variant.toLowerCase())) {
      const nextVar = q.variant.toLowerCase();
      setSelectedVariant(nextVar);
    }
    if (typeof q.game === 'string' && q.game) {
      // Lead with the drill the player actually clicked, then fill the
      // remaining slots from the preset list without repeating it.
      setSelectedGames((prev) => {
        const rest = MULTI_TABLE_GAMES.map((g) => g.id).filter((id) => id !== q.game);
        return [q.game, ...rest];
      });
    }
  }, [router.isReady, router.query]);

  // #10: passed to every arena so none of them shows its own splash screen
  // asking for difficulty and timer a second time. Four tables meant four
  // splashes, each of which had to be dismissed before that table would deal.
  const arenaInitialConfig = useMemo(() => normalizeTrainingSessionConfig({
    // #10 residual, shared prefs: N arenas share the 'gma_difficulty'
    // localStorage key, and useGTOTrainer re-reads it at question-serve time,
    // so one table's mid-game difficulty change used to bleed into every other
    // table's engine on its next deal. prefsScope: 'table' tells useGTOTrainer
    // to resolve difficulty from THIS config and ignore the shared key.
    //
    // Per-pref decisions:
    //   - difficulty: PER-TABLE (it shapes that table's questions) -- isolated
    //     here via prefsScope.
    //   - timer / speed / feedbackRule / handSelection / autoAdvance: already
    //     per-table -- each flows through this config or per-mount state, with
    //     no live-read of shared storage.
    //   - the 'gma_difficulty' / 'gma_timer' localStorage keys remain a
    //     cross-SESSION "last used" default read once at single-table mount;
    //     that is genuinely global and intentionally left shared.
    //
    // Deferred to the GodModeArena.jsx owner (file under concurrent perf
    // work; do not edit here) -- two changes to complete per-table behaviour:
    //   1. src/components/training/GodModeArena.jsx, difficulty-persist effect
    //      (currently `useEffect(() => { if (typeof window !== 'undefined')
    //      localStorage.setItem('gma_difficulty', difficulty); },
    //      [difficulty]);`): add
    //      `setTrainerConfig((c) => (c ? { ...c, difficulty } : c));`
    //      before the closing brace so a mid-game settings-panel change
    //      reaches the table's own engine through trainerConfig (the hook now
    //      prefers it under prefsScope: 'table').
    //   2. Same file, 'adaptiveDifficultyChange' listener ("Phase 8" effect):
    //      change `const { from, to, direction } = eventData || {};` to
    //      `const { from, to, direction, gameId: fromGameId } = eventData || {};
    //      if (fromGameId && String(fromGameId) !== String(gameId)) return;`
    //      and the effect deps from [] to [gameId]. useGTOTrainer now stamps
    //      gameId on the emission; without the filter every mounted table
    //      still toasts table A's adaptive level change.
    prefsScope: 'table',
    difficulty: router.query.difficulty,
    // GTOW parity #4: 'off' is a value from the AUTO-ADVANCE vocabulary, not
    // the timebank one, which runs 'relaxed' | 'standard' | 'quick' | 'blitz'.
    // Handing it to the arena missed every entry in TIMER_DURATIONS and landed
    // on a 60-second fallback -- four times GTOW's longest timebank, and the
    // exact tier #4 removed. Measured live on the multi-table screen. Anything
    // unrecognised now means no timer, which is what 'off' was reaching for.
    timer: router.query.timer,
    mode: 'standard',
    scope: router.query.scope,
    targetStreet: router.query.targetStreet,
    autoAdvance: false,
    // GTOW parity #7: the hand-selection filter has to survive the hop through
    // the query string too, otherwise picking "Close only" and then 2 tables
    // silently reverted to the unfiltered set.
    handSelection: router.query.handSelection,
    // GTOW parity #9 and #6: the game-speed and feedback-rule choices were the
    // last two setup-modal settings that did not survive the hop to this route.
    // The single-table path forwards both; this one forwarded neither, so
    // picking Turbo and "Every action" and then 2 tables silently reverted to
    // Normal and "On mistakes". Same shape as the hand-selection defect above:
    // the control exists, the engine reads it, and the value never arrives.
    // Both are whitelisted rather than passed through, because speed resolves
    // to a DELAY -- an unknown key would land on the 3000ms Normal branch by
    // accident rather than by decision.
    speed: 'normal',
    feedbackRule: 'every',
    variant: selectedVariant,
    // Deliberately NOT `tables` — each arena here is a single table. The
    // wrapper's own multi-table branch was removed in this same change because
    // it rendered N identical copies of one drill.
  }, {
    difficulty: 'standard',
    timer: 'relaxed',
    mode: 'standard',
    scope: 'full',
    handSelection: 'all',
  }), [
    router.query.difficulty,
    router.query.timer,
    router.query.scope,
    router.query.targetStreet,
    router.query.handSelection,
    selectedVariant,
  ]);

  // The tables actually on screen, and which one currently owns the keyboard
  // and the confetti canvas. `focusedGameId` starts null so that it does not
  // have to be re-synced every time the table count or the drill list changes;
  // falling back to the first visible table here means the keyboard is live
  // from the first deal, before the player has clicked anything, and a focused
  // table that is removed from the grid hands focus back to table 1 instead of
  // stranding it on a game nobody can see.
  const visibleGames = useMemo(
    () => selectedGames.slice(0, tableCount),
    [selectedGames, tableCount],
  );
  const activeGameId =
    focusedGameId && visibleGames.includes(focusedGameId) ? focusedGameId : visibleGames[0];

  const activeTableIndex = useMemo(() => {
    const idx = visibleGames.indexOf(activeGameId);
    return idx >= 0 ? idx + 1 : 1;
  }, [visibleGames, activeGameId]);

  const liveTickerStats = useMemo(() => {
    const answered = Math.max(0, Number(combinedStats.totalHands) || 0);
    const correct = Math.max(0, Number(combinedStats.totalCorrect) || 0);
    const accuracyPct = answered > 0 ? Math.round((correct / answered) * 100) : 0;
    const elapsedMs = sessionStartedAt ? Math.max(60000, Math.max(nowTickMs, sessionStartedAt) - sessionStartedAt) : 60000;
    const handsPerHour = answered > 0 ? Math.round(answered / (elapsedMs / 3600000)) : 0;
    return { answered, accuracyPct, handsPerHour };
  }, [combinedStats.totalHands, combinedStats.totalCorrect, sessionStartedAt, nowTickMs]);

  useEffect(() => {
    if (!isStarted || showSummary) return undefined;
    setNowTickMs(Date.now());
    const intervalId = setInterval(() => {
      setNowTickMs(Date.now());
    }, 5000);
    return () => clearInterval(intervalId);
  }, [isStarted, showSummary]);



  // Automatic focus progression to the next unanswered table when a table's
  // hand is answered (showFeedback transitions false -> true) or completed.
  const handleTableStateChange = useCallback(
    (nextState) => {
      const id = String(nextState?.gameId || '');
      if (!id) return;
      const prev = tableStatesRef.current[id] || null;
      const unchanged =
        prev &&
        prev.awaitingDecision === nextState.awaitingDecision &&
        prev.showFeedback === nextState.showFeedback &&
        prev.gameComplete === nextState.gameComplete &&
        prev.questionNumber === nextState.questionNumber &&
        prev.questionId === nextState.questionId;
      if (unchanged) return;

      const updatedMap = {
        ...tableStatesRef.current,
        [id]: nextState,
      };
      tableStatesRef.current = updatedMap;
      setTableStates(updatedMap);

      const justAnswered = Boolean(
        (!prev?.showFeedback && nextState.showFeedback) ||
          (!prev?.gameComplete && nextState.gameComplete),
      );
      const justBecameReady = Boolean(!prev?.awaitingDecision && nextState.awaitingDecision);

      // Update real-time combinedStats as per-hand decisions are graded across tables
      // without double-counting when SESSION_END arrives.
      if (!reportedTablesRef.current.has(id)) {
        const prevTally = liveTableTallyRef.current[id] || {
          hands: 0,
          correct: 0,
          evLoss: 0,
          measuredEVDecisions: 0,
          lastCountedKey: null,
        };
        const explicitHands = Number(
          nextState?.totalHands ?? nextState?.questionsAnswered ?? nextState?.handsPlayed,
        );
        const explicitCorrect = Number(
          nextState?.questionsCorrect ?? nextState?.correctCount,
        );
        const explicitEvLoss = Number(nextState?.totalEVLoss ?? nextState?.evLoss);
        const explicitMeasured = Number(nextState?.measuredEVDecisions ?? nextState?.evLossHands);

          let nextHands = prevTally.hands;
          let nextCorrect = prevTally.correct;
          let nextEvLoss = prevTally.evLoss;
          let nextMeasured = prevTally.measuredEVDecisions;
          let nextCountedKey = prevTally.lastCountedKey;

          if (Number.isFinite(explicitHands) && explicitHands >= prevTally.hands) {
            nextHands = explicitHands;
            if (Number.isFinite(explicitCorrect)) nextCorrect = explicitCorrect;
            if (Number.isFinite(explicitEvLoss)) nextEvLoss = explicitEvLoss;
            if (Number.isFinite(explicitMeasured)) nextMeasured = explicitMeasured;
          } else if (justAnswered) {
            const handKey = `${nextState?.questionNumber || 1}:${nextState?.questionId || 'q'}`;
            if (handKey !== prevTally.lastCountedKey) {
              nextCountedKey = handKey;
              nextHands = prevTally.hands + 1;
              const isHandCorrect =
                nextState?.isCorrect !== undefined
                  ? Boolean(nextState.isCorrect)
                  : nextState?.feedbackResult
                    ? nextState.feedbackResult === 'correct'
                    : true;
              if (isHandCorrect) nextCorrect = prevTally.correct + 1;
              if (nextState?.lastEVLoss !== null && nextState?.lastEVLoss !== undefined && String(nextState.lastEVLoss).trim() !== '' && Number.isFinite(Number(nextState.lastEVLoss))) {
                nextEvLoss = prevTally.evLoss + Number(nextState.lastEVLoss);
                nextMeasured = prevTally.measuredEVDecisions + 1;
              }
            }
          }

          const dHands = nextHands - prevTally.hands;
          const dCorrect = nextCorrect - prevTally.correct;
          const dEvLoss = nextEvLoss - prevTally.evLoss;
          const dMeasured = nextMeasured - prevTally.measuredEVDecisions;

          if (dHands !== 0 || dCorrect !== 0 || dEvLoss !== 0 || dMeasured !== 0) {
            liveTableTallyRef.current[id] = {
              hands: nextHands,
              correct: nextCorrect,
              evLoss: nextEvLoss,
              evLossHands: nextMeasured,
              measuredEVDecisions: nextMeasured,
              lastCountedKey: nextCountedKey,
            };
            setCombinedStats((s) => {
              const updatedHands = Math.max(0, s.totalHands + dHands);
              const updatedCorrect = Math.max(0, s.totalCorrect + dCorrect);
              const updatedEvLoss = Math.max(0, s.totalEVLoss + dEvLoss);
              const updatedMeasured = Math.max(0, s.measuredEVDecisions + dMeasured);
              return {
                ...s,
                totalHands: updatedHands,
                hands: updatedHands,
                totalCorrect: updatedCorrect,
                correct: updatedCorrect,
                totalEVLoss: updatedEvLoss,
                evLoss: updatedEvLoss,
                measuredEVDecisions: updatedMeasured,
                evLossHands: updatedMeasured,
              };
            });
          }
      }

      if (autoAdvancePane && justAnswered && visibleGames.length > 1) {
        const startIdx = Math.max(0, visibleGames.indexOf(id));
        soundMgrRef.current?.playSpatial('deal', startIdx, tableCount);
        for (let offset = 1; offset < visibleGames.length; offset += 1) {
          const candidateIdx = (startIdx + offset) % visibleGames.length;
          const candidateId = visibleGames[candidateIdx];
          if (completedTables.has(candidateId)) continue;
          const candidateState = updatedMap[candidateId];
          if (!candidateState?.gameComplete && !candidateState?.showFeedback) {
            setFocusedGameId(candidateId);
            soundMgrRef.current?.playSpatial('yourTurn', candidateIdx, tableCount);
            return;
          }
        }
      } else if (autoAdvancePane && justBecameReady && visibleGames.length > 1) {
        const currentFocused =
          focusedGameId && visibleGames.includes(focusedGameId) ? focusedGameId : visibleGames[0];
        const focusedState = updatedMap[currentFocused];
        if (
          currentFocused !== id &&
          (completedTables.has(currentFocused) ||
            focusedState?.showFeedback ||
            focusedState?.gameComplete)
        ) {
          const readyIdx = Math.max(0, visibleGames.indexOf(id));
          setFocusedGameId(id);
          soundMgrRef.current?.playSpatial('yourTurn', readyIdx, tableCount);
        }
      }
    },
    [autoAdvancePane, visibleGames, completedTables, focusedGameId, tableCount],
  );

  // Keyboard table-focus switching: Tab / Shift+Tab, 1-4 direct pane jump, '[' / ']', or Alt+1..Alt+4
  useEffect(() => {
    if (!isStarted || showSummary || visibleGames.length <= 1) return undefined;
    const onKeyDown = (e) => {
      const target = e.target;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        const curIdx = Math.max(0, visibleGames.indexOf(activeGameId));
        const nextIdx = e.shiftKey
          ? (curIdx - 1 + visibleGames.length) % visibleGames.length
          : (curIdx + 1) % visibleGames.length;
        setFocusedGameId(visibleGames[nextIdx]);
        soundMgrRef.current?.playSpatial('yourTurn', nextIdx, tableCount);
        return;
      }
      if (e.key >= '1' && e.key <= '4' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const idx = Number(e.key) - 1;
        if (visibleGames[idx]) {
          e.preventDefault();
          setFocusedGameId(visibleGames[idx]);
          soundMgrRef.current?.playSpatial('yourTurn', idx, tableCount);
        }
        return;
      }
      if (e.altKey && !e.metaKey && !e.ctrlKey && e.key >= '1' && e.key <= '4') {
        const idx = Number(e.key) - 1;
        if (visibleGames[idx]) {
          e.preventDefault();
          setFocusedGameId(visibleGames[idx]);
          soundMgrRef.current?.playSpatial('yourTurn', idx, tableCount);
        }
        return;
      }
      if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.key === '[' || e.key === ']')) {
        e.preventDefault();
        const curIdx = Math.max(0, visibleGames.indexOf(activeGameId));
        const nextIdx = e.key === ']'
          ? (curIdx + 1) % visibleGames.length
          : (curIdx - 1 + visibleGames.length) % visibleGames.length;
        setFocusedGameId(visibleGames[nextIdx]);
        soundMgrRef.current?.playSpatial('yourTurn', nextIdx, tableCount);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isStarted, showSummary, visibleGames, activeGameId, tableCount]);

  // Listen for session-complete events from each table (NOT from ourselves)
  useEffect(() => {
    const unsub = eventBus.on(EventType?.SESSION_END || 'session:end', (event) => {
      // CRITICAL: ignore our own emitted events to prevent infinite loop
      // EventBus passes entire event object: { type, payload, timestamp, source }
      const detail = event?.payload || event;
      const source = event?.source;
      if (source === 'MultiTable') return;

      const finishedId = detail?.gameId;
      if (!finishedId) return;

      // Only completions from OUR OWN run count. The bus mirrors every emit
      // across tabs, and `source` stays 'GodModeArena' on the far side, so a
      // second tab's finished table used to be folded into this run's totals
      // and could trip the all-tables-done auto-save -- writing a session row
      // for hands nobody played here. An arena mounted by this route always
      // carries `<runId>-<gameId>`; an arena from anywhere else carries a
      // sessionId that does not match, and one from an older build carries
      // none at all, which is equally not ours.
      if (String(detail?.sessionId || '') !== `${runId}-${finishedId}`) return;

      // GTOW parity #10 — payload key mismatch. This block used to read
      // `totalQuestions`, `handsPlayed` and `correctCount`, none of which
      // GodModeArena has ever emitted: its SESSION_END payload carries
      // `totalHands` / `questionsAnswered` and `questionsCorrect`. Every
      // lookup fell through to the `|| 0` default, so the combined stats bar,
      // the grade on the summary screen and the row written to
      // training_sessions all read zero no matter how well the player did.
      // Canonical keys first, older aliases kept as fallbacks.
      const hands = Number(
        detail?.totalHands ?? detail?.questionsAnswered ?? detail?.totalQuestions ?? detail?.handsPlayed ?? 0,
      );
      const correct = Number(detail?.questionsCorrect ?? detail?.correctCount ?? 0);
      const measuredEVDecisions = Number(detail?.measuredEVDecisions);
      const reportedEVLoss = detail?.totalEVLoss ?? detail?.evLoss;
      const hasMeasuredEV = Number.isInteger(measuredEVDecisions)
        && measuredEVDecisions > 0
        && Number.isFinite(Number(reportedEVLoss));
      const evLoss = hasMeasuredEV ? Number(reportedEVLoss) : 0;

      // A table that has already reported must not be counted twice.
      // GodModeArena emits SESSION_END once, but `onExit` ALSO marks a table
      // complete, so a player who finishes a table and then closes it hit both
      // paths — inflating `tablesCompleted` past the table count and
      // double-adding that table's hands. The guard is a ref rather than a
      // check inside the setState updater because React invokes updaters more
      // than once (StrictMode, concurrent re-render), and accumulating stats
      // from inside one would double-count on exactly the renders that are
      // hardest to reproduce.
      if (reportedTablesRef.current.has(finishedId)) return;
      reportedTablesRef.current.add(finishedId);

      const liveTally = liveTableTallyRef.current[finishedId] || {
        hands: 0,
        correct: 0,
        evLoss: 0,
        measuredEVDecisions: 0,
      };
      const finalHands = Number.isFinite(hands) && hands > 0 ? hands : liveTally.hands;
      const finalCorrect = Number.isFinite(correct) && (hands > 0 || correct > 0) ? correct : liveTally.correct;
      const finalEvLoss = hasMeasuredEV ? evLoss : liveTally.evLoss;
      const finalMeasured = hasMeasuredEV ? measuredEVDecisions : liveTally.measuredEVDecisions;

      const deltaHands = finalHands - liveTally.hands;
      const deltaCorrect = finalCorrect - liveTally.correct;
      const deltaEvLoss = finalEvLoss - liveTally.evLoss;
      const deltaMeasured = finalMeasured - liveTally.measuredEVDecisions;

      liveTableTallyRef.current[finishedId] = {
        ...liveTally,
        hands: finalHands,
        correct: finalCorrect,
        evLoss: finalEvLoss,
        measuredEVDecisions: finalMeasured,
      };

      setCompletedTables((prev) => new Set([...prev, finishedId]));
      setCombinedStats((s) => {
        const updatedHands = Math.max(0, s.totalHands + deltaHands);
        const updatedCorrect = Math.max(0, s.totalCorrect + deltaCorrect);
        const updatedEvLoss = Math.max(0, s.totalEVLoss + deltaEvLoss);
        const updatedMeasured = Math.max(0, s.measuredEVDecisions + deltaMeasured);
        return {
          totalHands: updatedHands,
          hands: updatedHands,
          totalCorrect: updatedCorrect,
          correct: updatedCorrect,
          totalEVLoss: updatedEvLoss,
          evLoss: updatedEvLoss,
          measuredEVDecisions: updatedMeasured,
          evLossHands: updatedMeasured,
          tablesCompleted: s.tablesCompleted + 1,
        };
      });
    });
    return unsub;
    // runId identifies the run this listener belongs to; re-subscribe when it
    // changes so a restarted run does not keep matching against the old id.
  }, [runId]);

  // Auto-save combined session when all tables complete
  useEffect(() => {
    if (completedTables.size >= tableCount && isStarted && !hasSavedRef.current) {
      hasSavedRef.current = true; // Prevent double save
      setSaveStatus('saving');
      const saveMultiSession = async () => {
        try {
          const authToken = await getFreshAccessToken();
          if (!authToken) {
            setSaveStatus(null);
            return;
          }
          const accuracy =
            combinedStats.totalHands > 0
              ? Math.round((combinedStats.totalCorrect / combinedStats.totalHands) * 100)
              : 0;

          await savePracticeSession('multi-table', {
              gameId: 'multi-table',
              gameName: `Multi-Table (${tableCount} tables)`,
              gtowScore: accuracy,
              totalEVLoss: combinedStats.measuredEVDecisions > 0
                ? combinedStats.totalEVLoss
                : null,
              handsPlayed: combinedStats.totalHands,
              mistakeCount: combinedStats.totalHands - combinedStats.totalCorrect,
              accuracy,
              correctCount: combinedStats.totalCorrect,
              bestStreak: 0,
              levelPassed: accuracy >= 60,
              level: tableCount,
              context: {
                tableCount,
                variant: selectedVariant,
                measuredEVDecisions: combinedStats.measuredEVDecisions,
              },
          });
          try {
            await authedFetch('/api/training/tool-records', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                toolId: 'multi-table',
                recordType: 'multi_table_session',
                data: {
                  runId,
                  tableCount,
                  variant: selectedVariant,
                  totalHands: combinedStats.totalHands,
                  totalCorrect: combinedStats.totalCorrect,
                  accuracy,
                  totalEVLoss: combinedStats.measuredEVDecisions > 0 ? combinedStats.totalEVLoss : null,
                },
              }),
            });
          } catch {}
          setSaveStatus('saved');

          eventBus?.emit?.(
            EventType?.SESSION_END || 'session:end',
            {
              gameId: 'multi-table',
              handsPlayed: combinedStats.totalHands,
              accuracy,
            },
            'MultiTable'
          );
        } catch (err) {
          console.warn('[MultiTable] Save error:', err);
          setSaveStatus('error');
        }
      };
      saveMultiSession();
      setShowSummary(true);
    }
  }, [completedTables.size, tableCount, isStarted, combinedStats]);

  // One column on a phone -- see the isPhone note. The tiled layout is only
  // ever used where a cell is wide enough for the arena to lay out into.
  const gridCols = isPhone ? '1fr' : 'repeat(2, 1fr)';
  const gridRows = isPhone || tableCount <= 2 ? '1fr' : 'repeat(2, 1fr)';

  // Memoize per-table initialConfig, onComplete, and onExit so focusing one
  // table tile does not break React.memo(GodModeArena) on sibling tables.
  const noopOnComplete = useCallback(() => {}, []);

  const perTableInitialConfigs = useMemo(() => {
    const map = {};
    visibleGames.forEach((gid, idx) => {
      const cfg = paneConfigs[idx] || {
        variant: selectedVariant,
        bettingStructure: selectedVariant === 'nlh' ? 'no_limit' : 'pot_limit',
        format: 'cash',
      };
      map[gid] = {
        ...arenaInitialConfig,
        variant: cfg.variant || selectedVariant,
        bettingStructure: cfg.bettingStructure || 'no_limit',
        format: cfg.format || 'cash',
      };
    });
    return map;
  }, [arenaInitialConfig, paneConfigs, selectedVariant, visibleGames]);

  const perTableOnExitMap = useMemo(() => {
    const map = {};
    visibleGames.forEach((gid) => {
      map[gid] = () => setCompletedTables((prev) => new Set([...prev, gid]));
    });
    return map;
  }, [visibleGames]);

  return (
    <>
      <SEOHead
        title="Free Multi-Table GTO Simulator (NLH + PLO)"
        description="Practice Free Multi-Table GTO Poker Across 2 To 4 Simultaneous NLH, PLO4, PLO5, PLO6, And PLO8 Tables With Live EV Ticker And Spatial Audio On Smarter.Poker."
        canonical="/hub/training/multi-table"
        jsonLd={MULTI_TABLE_SCHEMA}
      />

      <div className={tp.shell}>
        {showSummary ? (
          /* Results Summary Screen */
          <main className={tp.page}>
            <TrainingPageHead slug="training-multi-table" />
            <motion.section
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 200, damping: 18 }}
              className={`sd-panel ${tp.panel}`}
              aria-labelledby="multi-table-summary-title"
            >
              {(() => {
                const accuracy =
                  combinedStats.totalHands > 0
                    ? Math.round((combinedStats.totalCorrect / combinedStats.totalHands) * 100)
                    : 0;
                const grade =
                  accuracy >= 90
                    ? 'A'
                    : accuracy >= 80
                      ? 'B'
                      : accuracy >= 70
                        ? 'C'
                        : accuracy >= 60
                          ? 'D'
                          : 'F';
                return (
                  <>
                    <div className={tp.gradeRow}>
                      <div className={`sd-metric ${tp.grade}`} aria-label={`Grade ${grade}`}>{grade}</div>
                      <div className={tp.panel}>
                        <h2 id="multi-table-summary-title" className={tp.sectionTitle}>Session Complete</h2>
                        <p className={tp.copy}>
                          {tableCount} Tables · {combinedStats.totalHands} Total Decisions
                        </p>
                        {/* Save Status Indicator */}
                        {saveStatus && (
                          <p role="status" className={saveStatus === 'saved' ? tp.up : saveStatus === 'error' ? tp.down : tp.small}>
                            {saveStatus === 'saving' && 'Saving Session...'}
                            {saveStatus === 'saved' && 'Saved To Profile'}
                            {saveStatus === 'error' && 'Save Failed - Results Still Shown'}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className={tp.metrics2}>
                      {[
                        { label: 'Accuracy', value: `${accuracy}%`, tone: 'ice' },
                        {
                          label: 'Measured EV Loss',
                          value: combinedStats.measuredEVDecisions > 0
                            ? `${combinedStats.totalEVLoss.toFixed(1)} BB`
                            : '-',
                          tone: combinedStats.measuredEVDecisions > 0 && combinedStats.totalEVLoss > 0 ? 'down' : undefined,
                        },
                        {
                          label: 'Correct',
                          value: `${combinedStats.totalCorrect}/${combinedStats.totalHands}`,
                        },
                        {
                          label: 'Tables Done',
                          value: `${combinedStats.tablesCompleted}/${tableCount}`,
                        },
                      ].map((stat, i) => (
                        <motion.div
                          key={stat.label}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.15 + i * 0.08 }}
                          className={`sd-metric ${tp.metric}`}
                        >
                          <span className={tp.metricLabel}>{stat.label}</span>
                          <strong className={tp.metricValue} data-tone={stat.tone}>{stat.value}</strong>
                        </motion.div>
                      ))}
                    </div>

                    <div className={tp.actions}>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        onClick={() => {
                          setShowSummary(false);
                          // #10: a fresh run needs a fresh run id and a fresh
                          // reported-tables set, or the second run's tables are
                          // all treated as already-counted and contribute
                          // nothing to the combined stats.
                          setRunId(`mt-${Date.now()}`);
                          setSessionStartedAt(Date.now());
                          setNowTickMs(Date.now());
                          reportedTablesRef.current = new Set();
                          liveTableTallyRef.current = {};
                          tableStatesRef.current = {};
                          setTableStates({});
                          setCompletedTables(new Set());
                          setCombinedStats({
                            totalHands: 0,
                            totalCorrect: 0,
                            totalEVLoss: 0,
                            measuredEVDecisions: 0,
                            tablesCompleted: 0,
                          });
                          hasSavedRef.current = false;
                        }}
                        className={`sd-button sd-primary ${tp.button}`}
                      >
                        Play Again
                      </motion.button>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        onClick={() => {
                          setShowSummary(false);
                          setIsStarted(false);
                          setSessionStartedAt(null);
                          reportedTablesRef.current = new Set();
                          liveTableTallyRef.current = {};
                          tableStatesRef.current = {};
                          setTableStates({});
                          setCompletedTables(new Set());
                          setCombinedStats({
                            totalHands: 0,
                            totalCorrect: 0,
                            totalEVLoss: 0,
                            measuredEVDecisions: 0,
                            tablesCompleted: 0,
                          });
                          hasSavedRef.current = false;
                        }}
                        className={`sd-button ${tp.button}`}
                      >
                        Change Setup
                      </motion.button>
                    </div>
                  </>
                );
              })()}
            </motion.section>
          </main>
        ) : !isStarted ? (
          /* Setup Screen */
          <main className={tp.page}>
            <TrainingPageHead slug="training-multi-table" />

            <section className={`sd-panel ${tp.panel}`} aria-labelledby="multi-table-setup-title">
              <h2 id="multi-table-setup-title" className={tp.sectionTitle}>Set Up Your Session</h2>
              <p className={tp.copy}>
                Train On Multiple Tables Simultaneously To Build Speed And Accuracy Under Pressure.
              </p>

              {/* 1-Tap Active Preset Summary Bar */}
              <div data-multitable-preset-summary="true" className={`sd-metric ${tp.metric} ${tp.metricLeft}`}>
                <span className={tp.metricLabel}>Active Multi-Table Preset</span>
                <strong className={tp.metricSmall}>
                  {tableCount} Tables · {selectedVariant.toUpperCase()} ({selectedVariant === 'nlh' ? 'No-Limit' : 'Pot-Limit'}) · 6-Max Cash · 100{'\u00a0'}BB
                </strong>
              </div>
            </section>

            {/* Table Count Selector */}
            <section className={`sd-panel ${tp.panel}`} aria-labelledby="multi-table-count-title">
              <h3 id="multi-table-count-title" className={tp.subTitle}>Number Of Tables</h3>
              <div className={tp.segmented} role="group" aria-labelledby="multi-table-count-title">
                {TABLE_COUNT_OPTIONS.map((n) => (
                  <motion.button
                    key={n}
                    type="button"
                    aria-label={`Select ${n} tables`}
                    aria-pressed={tableCount === n}
                    onClick={() => {
                      setTableCount(n);
                      setSelectedGames((prev) => {
                        if (prev.length >= n) return prev;
                        const next = [...prev];
                        for (const candidate of MULTI_TABLE_GAMES) {
                          if (!next.includes(candidate.id)) next.push(candidate.id);
                          if (next.length >= n) break;
                        }
                        return next;
                      });
                    }}
                    whileTap={{ scale: 0.95 }}
                    className={`sd-button ${tp.button} ${tp.countButton}`}
                  >
                    {n}
                  </motion.button>
                ))}
              </div>

              {/* Variant Selector (Hold'em / PLO4 / PLO5 / PLO6 / PLO8) */}
              <h3 id="multi-table-variant-title" className={tp.subTitle}>Poker Variant</h3>
              <div
                data-multitable-variant-selector="true"
                className={tp.chips}
                role="group"
                aria-labelledby="multi-table-variant-title"
              >
                {[
                  { id: 'nlh', label: "Hold'em (2)" },
                  { id: 'plo4', label: 'PLO4 (4)' },
                  { id: 'plo5', label: 'PLO5 (5)' },
                  { id: 'plo6', label: 'PLO6 (6)' },
                  { id: 'plo8', label: 'PLO8 (Hi-Lo)' },
                ].map((v) => {
                  const active = selectedVariant === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      data-multitable-variant={v.id}
                      aria-pressed={active}
                      onClick={() => {
                        setSelectedVariant(v.id);
                      }}
                      className={`sd-button ${tp.button}`}
                    >
                      {v.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Game Selection Grid */}
            <section className={`sd-panel ${tp.panel}`} aria-labelledby="multi-table-drills-title">
              <h3 id="multi-table-drills-title" className={tp.subTitle}>Drills (Select {tableCount})</h3>
              <div className={tp.drillGrid}>
                {MULTI_TABLE_GAMES.map((g) => {
                  const isSelected = visibleGames.includes(g.id);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        setSelectedGames((prev) => {
                          const visible = prev.slice(0, tableCount);
                          if (visible.includes(g.id)) {
                            if (visible.length <= 1) return visible;
                            return visible.filter((x) => x !== g.id);
                          }
                          if (visible.length >= tableCount) return [...visible.slice(1), g.id];
                          return [...visible, g.id];
                        });
                      }}
                      className={`sd-button ${tp.button} ${tp.drillButton}`}
                    >
                      {g.name}
                    </button>
                  );
                })}
              </div>
            </section>

            <motion.button
              type="button"
              disabled={visibleGames.length === 0}
              onClick={() => {
                if (visibleGames.length === 0) return;
                // #10: one run id per START press. Each arena derives its own
                // sessionId from it, so the four tables in a run write four
                // distinct rows instead of colliding on one, and a PLAY AGAIN
                // starts a genuinely new run rather than appending to the last.
                setRunId(`mt-${Date.now()}`);
                setSessionStartedAt(Date.now());
                setNowTickMs(Date.now());
                reportedTablesRef.current = new Set();
                liveTableTallyRef.current = {};
                tableStatesRef.current = {};
                setTableStates({});
                setCompletedTables(new Set());
                setCombinedStats({
                  totalHands: 0,
                  totalCorrect: 0,
                  totalEVLoss: 0,
                  measuredEVDecisions: 0,
                  tablesCompleted: 0,
                });
                hasSavedRef.current = false;
                setIsStarted(true);
              }}
              whileTap={{ scale: 0.97 }}
              className={`sd-button sd-primary ${tp.primaryAction}`}
            >
              Start {tableCount} Tables
            </motion.button>

            <section
              data-multitable-seo-guide="true"
              className={`sd-panel ${tp.panel}`}
              aria-labelledby="multitable-methodology-title"
              style={{ marginTop: 18 }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#00D4FF' }}>
                Multi-Table GTO Training Methodology
              </div>
              <h2 id="multitable-methodology-title" className={tp.sectionTitle}>
                Build Real Online Grinding Speed Across 2 To 4 Simultaneous NLH And PLO Tables
              </h2>
              <p className={tp.copy}>
                Single-Table Study Teaches Theoretical Concepts, But Live Online Cash And Tournament Sessions Demand Fast Pattern Recognition When Multiple Action Clocks Tick Simultaneously. The Smarter.Poker Multi-Table GTO Practice Simulator Mounts Up To Four Independent Server-Graded Training Arenas Side By Side With Live Accuracy, Hands-Per-Hour Velocity, And Cumulative EV-Loss Tracking. Every Hand Runs With Play Credits And Solver Receipts Only, With Zero Real-Money Gambling.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                <div style={{ padding: '12px 14px', borderRadius: 8, background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.22)' }}>
                  <h3 style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 700, color: '#38BDF8' }}>
                    Five Supported Variants (NLH &amp; PLO)
                  </h3>
                  <p className={tp.small} style={{ margin: 0, color: '#E4E6EB', lineHeight: 1.55 }}>
                    Configure Your Entire Multi-Table Session For No-Limit Texas Holdem (2 Cards), Pot-Limit Omaha PLO4 (4 Cards), PLO5 (5 Cards), PLO6 (6 Cards), Or PLO8 Hi-Lo. Mix 3-Bet Pots, Continuation Betting, Check-Raise Defense, Blind Defense, ICM Preflop, Short Stack, Bubble, And River Spots Across Separate Panes.
                  </p>
                </div>
                <div style={{ padding: '12px 14px', borderRadius: 8, background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.22)' }}>
                  <h3 style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 700, color: '#38BDF8' }}>
                    Keyboard Focus &amp; Spatial Audio Panning
                  </h3>
                  <p className={tp.small} style={{ margin: 0, color: '#E4E6EB', lineHeight: 1.55 }}>
                    Exactly One Table Owns Keyboard Focus At A Time So Hotkeys Never Leak Across Panes. Jump Instantly With Tab, Keys 1 Through 4, Or Bracket Keys, Or Enable Auto-Advance Focus To Rotate Automatically To The Next Unanswered Table As Directional Stereo Cues Pan Left To Right.
                  </p>
                </div>
                <div style={{ padding: '12px 14px', borderRadius: 8, background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.22)' }}>
                  <h3 style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 700, color: '#38BDF8' }}>
                    Live EV-Loss Ledger &amp; Verified Receipts
                  </h3>
                  <p className={tp.small} style={{ margin: 0, color: '#E4E6EB', lineHeight: 1.55 }}>
                    Monitor Per-Table Hands Played, Solver Accuracy Percentage, And Measured Big-Blind EV Loss In Real Time Inside The Top Ledger Strip. Completed Multi-Table Runs Combine Into One Verified Session Grade And Save Directly To Your Smarter.Poker Training Profile Without Double-Counting.
                  </p>
                </div>
                <div style={{ padding: '12px 14px', borderRadius: 8, background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.22)' }}>
                  <h3 style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 700, color: '#38BDF8' }}>
                    Desktop Tiling &amp; Mobile Zero-Reload Switcher
                  </h3>
                  <p className={tp.small} style={{ margin: 0, color: '#E4E6EB', lineHeight: 1.55 }}>
                    Desktop And Tablet Viewports Render Two-To-Four Container-Responsive Felt Tiles Without Scaled Blurring Or Clipped Action Controls. On Phones Below 700 Pixels, Every Active Arena Stays Mounted Behind An Instant Tab Bar So Switching Tables Preserves Your Exact Hand State, Shot Clock, And EV Ledger.
                  </p>
                </div>
              </div>

              <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#E4E6EB' }}>
                  Frequently Asked Questions About Multi-Table GTO Practice
                </h3>
                {MULTI_TABLE_FAQS.map((faq) => (
                  <details
                    key={faq.question}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: '#0a1a2b',
                      border: '1px solid rgba(56, 189, 248, 0.2)',
                    }}
                  >
                    <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 700, color: '#E4E6EB' }}>
                      {faq.question}
                    </summary>
                    <p className={tp.small} style={{ margin: '8px 0 0', color: '#94a3b8', lineHeight: 1.55 }}>
                      {faq.answer}
                    </p>
                  </details>
                ))}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                <Link href="/hub/training/spot-lab" className={`sd-button ${tp.button}`}>
                  Open Pro Spot &amp; Range Lab
                </Link>
                <Link href="/hub/training/icm-calculator" className={`sd-button ${tp.button}`}>
                  Free ICM &amp; PKO Bounty Calculator
                </Link>
                <Link href="/compare/best-free-gto-wizard-alternatives" className={`sd-button ${tp.button}`}>
                  Compare Free GTO Wizard Alternatives
                </Link>
                <Link href="/compare/best-free-plo-trainers-and-calculators" className={`sd-button ${tp.button}`}>
                  Compare Free PLO Trainers &amp; Calculators
                </Link>
              </div>
            </section>
          </main>
        ) : (
          /* Playing Screen — Multi Table Grid */
          <div className={tp.playChrome}>
            {/* Top Stats Bar */}
            <div className={tp.playBar}>
              <button
                type="button"
                onClick={() => {
                  setIsStarted(false);
                  setSessionStartedAt(null);
                  reportedTablesRef.current = new Set();
                  liveTableTallyRef.current = {};
                  tableStatesRef.current = {};
                  setTableStates({});
                  setCompletedTables(new Set());
                  setCombinedStats({
                    totalHands: 0,
                    totalCorrect: 0,
                    totalEVLoss: 0,
                    measuredEVDecisions: 0,
                    tablesCompleted: 0,
                  });
                }}
                className={`sd-button ${tp.barButton}`}
              >
                Exit
              </button>
              <span className={tp.barTitle}>
                {tableCount}-Table Mode
              </span>
              <div
                data-multitable-variant-selector="true"
                className={tp.barGroup}
                role="group"
                aria-label="Poker Variant"
              >
                {[
                  { id: 'nlh', label: "Hold'em" },
                  { id: 'plo4', label: 'PLO4' },
                  { id: 'plo5', label: 'PLO5' },
                  { id: 'plo6', label: 'PLO6' },
                  { id: 'plo8', label: 'PLO8' },
                ].map((v) => {
                  const active = selectedVariant === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      data-multitable-variant={v.id}
                      aria-pressed={active}
                      onClick={() => {
                        if (selectedVariant === v.id) return;
                        setSelectedVariant(v.id);
                        setRunId(`mt-${Date.now()}`);
                        setSessionStartedAt(Date.now());
                        setNowTickMs(Date.now());
                        reportedTablesRef.current = new Set();
                        liveTableTallyRef.current = {};
                        tableStatesRef.current = {};
                        setTableStates({});
                        setCompletedTables(new Set());
                        setCombinedStats({
                          totalHands: 0,
                          totalCorrect: 0,
                          totalEVLoss: 0,
                          measuredEVDecisions: 0,
                          tablesCompleted: 0,
                        });
                        hasSavedRef.current = false;
                      }}
                      className={`sd-button ${tp.barButton}`}
                    >
                      {v.label}
                    </button>
                  );
                })}
              </div>
              {!isPhone && (
                <span data-multi-table-hotkey-hint="true" className={tp.barHint}>
                  Keys: Tab Or 1-4 Switch Table
                </span>
              )}
              <div className={tp.barStats}>
                <span>Hands: <strong>{combinedStats.totalHands}</strong></span>
                <span>Correct: <strong>{combinedStats.totalCorrect}</strong></span>
                <span>
                  Measured EV Loss:{' '}
                  <strong>
                    {combinedStats.measuredEVDecisions > 0
                      ? `${combinedStats.totalEVLoss.toFixed(1)} BB`
                      : '-'}
                  </strong>
                </span>
                <span>
                  Done: <strong>{completedTables.size}/{tableCount}</strong>
                </span>
              </div>
            </div>

            {/* Unified Live Session Ticker */}
            <div
              data-multitable-live-ticker="true"
              className={tp.playBar}
              style={{
                borderTop: '1px solid rgba(56, 189, 248, 0.22)',
                background: 'rgba(6, 18, 34, 0.92)',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, fontSize: 12, color: '#E4E6EB' }}>
                <span style={{ color: '#00D4FF', fontWeight: 700 }}>Live Session Ticker</span>
                <span>
                  Answered: <strong style={{ color: '#E4E6EB' }}>{countLabel(liveTickerStats.answered, 'Hand')}</strong>
                </span>
                <span>
                  Combined Accuracy:{' '}
                  <strong style={{ color: liveTickerStats.accuracyPct >= 75 ? '#22C55E' : '#38BDF8' }}>
                    {liveTickerStats.accuracyPct}%
                  </strong>
                </span>
                <span>
                  Pace: <strong style={{ color: '#38BDF8' }}>{countLabel(liveTickerStats.handsPerHour, 'Hand')}/Hr</strong>
                </span>
                <span
                  style={{
                    padding: '2px 8px',
                    borderRadius: 6,
                    border: '1px solid rgba(0, 212, 255, 0.35)',
                    background: 'rgba(0, 212, 255, 0.12)',
                    color: '#00D4FF',
                    fontWeight: 700,
                    fontSize: 12,
                  }}
                >
                  Table {activeTableIndex} Of {visibleGames.length}
                </span>
              </div>
              <button
                type="button"
                data-multitable-auto-advance="true"
                aria-pressed={autoAdvancePane}
                onClick={() => setAutoAdvancePane((prev) => !prev)}
                className={`sd-button ${tp.barButton}`}
                style={{
                  borderRadius: 6,
                  fontSize: 12,
                  borderColor: autoAdvancePane ? '#00D4FF' : 'rgba(148, 163, 184, 0.35)',
                  color: autoAdvancePane ? '#00D4FF' : '#94A3B8',
                }}
              >
                Auto-Advance Pane: {autoAdvancePane ? 'On' : 'Off'}
              </button>
            </div>

            {/* Live Multi-Table Decision Queue & Per-Table EV Ledger Bar */}
            <div data-multitable-focus-queue="true" className={tp.playBar}>
              <span className={tp.barLabel}>
                Action Queue &amp; EV Ledger
              </span>
              {visibleGames.map((gameId, idx) => {
                const tally = liveTableTallyRef.current[gameId] || {
                  hands: 0,
                  correct: 0,
                  evLoss: 0,
                };
                const tState = tableStates[gameId] || {};
                const answeredCount = Number(
                  tally.hands || tState.totalHands || tState.questionsAnswered || 0,
                );
                const correctCount = Number(
                  tally.correct || tState.questionsCorrect || tState.correctCount || 0,
                );
                const accPct = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
                const evLossVal = Number(tally.evLoss || tState.totalEVLoss || tState.evLoss || 0);
                const isFocusedTable = gameId === activeGameId;
                const isDoneTable = completedTables.has(gameId) || Boolean(tState.gameComplete);
                const isPendingDecision = !isDoneTable && !tState.showFeedback;
                const gameLabel = MULTI_TABLE_GAMES.find((g) => g.id === gameId)?.name || gameId;

                return (
                  <button
                    key={gameId}
                    type="button"
                    data-multitable-ledger-pill={gameId}
                    data-active-table={isFocusedTable ? 'true' : 'false'}
                    data-table-status={isDoneTable ? 'completed' : isPendingDecision ? 'pending' : 'answered'}
                    aria-pressed={isFocusedTable}
                    onClick={() => setFocusedGameId(gameId)}
                    className={`sd-button ${tp.barButton} ${tp.ledgerPill}`}
                  >
                    <span>T{idx + 1} · {gameLabel}</span>
                    <span className={tp.ledgerMeta}>({answeredCount}H · {accPct}%)</span>
                    <span className={evLossVal > 0 ? tp.down : tp.ledgerMeta}>
                      -{evLossVal.toFixed(2)} BB
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                data-jump-next-pending-table="true"
                onClick={() => {
                  if (visibleGames.length === 0) return;
                  const curIdx = Math.max(0, visibleGames.indexOf(activeGameId));
                  for (let offset = 1; offset <= visibleGames.length; offset += 1) {
                    const candidateId = visibleGames[(curIdx + offset) % visibleGames.length];
                    if (completedTables.has(candidateId)) continue;
                    const candidateState = tableStates[candidateId];
                    if (!candidateState?.gameComplete && !candidateState?.showFeedback) {
                      setFocusedGameId(candidateId);
                      return;
                    }
                  }
                  const nextId = visibleGames[(curIdx + 1) % visibleGames.length];
                  if (nextId) setFocusedGameId(nextId);
                }}
                className={`sd-button sd-primary ${tp.barButton} ${tp.barEnd}`}
              >
                Jump To Next Pending Table
              </button>
            </div>

            {/* Table switcher — phones only. See the isPhone note: below the
                break exactly one felt is on screen, so the player needs a way
                to reach the others. A completed table keeps its slot rather
                than disappearing, so the tab positions never shift under a
                thumb mid-session. */}
            {isPhone && visibleGames.length > 1 && (
              <div role="tablist" aria-label="Tables" className={`${tp.playBar} ${tp.tabScroll}`}>
                {visibleGames.map((gameId, i) => {
                  const isActive = gameId === activeGameId;
                  const isDone = completedTables.has(gameId);
                  return (
                    <button
                      key={gameId}
                      type="button"
                      role="tab"
                      className={`sd-button ${tp.barButton}`}
                      aria-selected={isActive}
                      onClick={() => setFocusedGameId(gameId)}
                    >
                      Table {i + 1}
                      {isDone ? ' · Complete' : ''}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Table Grid */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: gridCols,
                gridTemplateRows: gridRows,
                height: isPhone && visibleGames.length > 1
                  ? 'calc(100dvh - 138px)'
                  : 'calc(100dvh - 96px)',
                gap: 2,
              }}
            >
              {visibleGames.map((gameId, i) => {
                const paneCfg = paneConfigs[i] || {
                  variant: selectedVariant,
                  bettingStructure: selectedVariant === 'nlh' ? 'no_limit' : 'pot_limit',
                  format: 'cash',
                };
                const panValue = computePaneSpatialPan(i, tableCount);
                const tableStatus = gameId === activeGameId
                  ? 'Active Focus'
                  : completedTables.has(gameId) || tableStates[gameId]?.gameComplete
                    ? 'Done'
                    : tableStates[gameId]?.showFeedback
                      ? 'Answered'
                      : 'Unanswered';
                return (
                <div
                  key={gameId}
                  data-multitable-slot={gameId}
                  data-multitable-index={i + 1}
                  data-multitable-focused={gameId === activeGameId ? 'true' : 'false'}
                  data-spatial-audio-pan={String(panValue)}
                  data-pane-variant={paneCfg.variant}
                  data-pane-betting-structure={paneCfg.bettingStructure}
                  data-pane-format={paneCfg.format}
                  data-multitable-status={
                    completedTables.has(gameId) || tableStates[gameId]?.gameComplete
                      ? 'completed'
                      : tableStates[gameId]?.showFeedback
                        ? 'answered'
                        : 'unanswered'
                  }
                  // #10: clicking anywhere in a table makes it the focus owner.
                  // Capture phase, because the arena's own controls sit on top
                  // and stop propagation on some of their handlers — without
                  // capture, clicking an action button would answer the wrong
                  // table's question without ever transferring focus to it.
                  onClickCapture={() => {
                    if (gameId !== activeGameId) {
                      setFocusedGameId(gameId);
                      soundMgrRef.current?.playSpatial('yourTurn', i, tableCount);
                    }
                  }}
                  style={{
                    // Hidden, not unmounted. Unmounting would restart the
                    // hidden table's drill from question one every time the
                    // player switched tabs; `display: none` keeps the arena's
                    // hand, clock and session intact. The felt's ResizeObserver
                    // ignores zero-sized entries, so it does not clobber its
                    // measured geometry while hidden and re-measures on return.
                    display: isPhone && gameId !== activeGameId ? 'none' : undefined,
                    overflow: 'hidden',
                    borderRadius: 0,
                    border: completedTables.has(gameId)
                      ? '2px solid rgba(124, 158, 187, 0.45)'
                      : gameId === activeGameId
                        ? '2px solid #49b8ff'
                        : '1px solid rgba(255,255,255,0.04)',
                    position: 'relative',
                  }}
                >
                  {/* Table Number & Focus Badge */}
                  <div data-multitable-focus-badge={gameId} className={tp.focusBadge}>
                    <span className={tp.tableNumber}>{i + 1}</span>
                    <span className={tp.badgeTag} data-focus={gameId === activeGameId ? 'true' : undefined}>
                      {tableStatus}
                    </span>
                    <span className={tp.badgeTag}>
                      {String(paneCfg.variant || selectedVariant).toUpperCase()} · {String(paneCfg.format || 'cash').toUpperCase()} · Pan {panValue > 0 ? `+${panValue}` : String(panValue)}
                    </span>
                  </div>

                  {/* Container-responsive tile without transform: scale(), so
                      overlays/modals stay unclipped and geometry stays crisp. */}
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      containerType: 'inline-size',
                    }}
                  >
                    <GodModeArena
                      presetOnly
                      gameId={gameId}
                      gameName={MULTI_TABLE_GAMES.find((g) => g.id === gameId)?.name || gameId}
                      level={1}
                      // #10: all four of these were missing. Without `userId`
                      // the arena had no subject to write progress for; without
                      // `sessionId` the tables could not be told apart; without
                      // `initialConfig` every table showed its own difficulty /
                      // timer splash that had to be dismissed before it dealt;
                      // and without `isFocused` one keypress answered all four
                      // tables at once and any table's win covered the screen.
                      userId={userId}
                      sessionId={`${runId}-${gameId}`}
                      initialConfig={perTableInitialConfigs[gameId]}
                      isFocused={gameId === activeGameId}
                      onTableStateChange={handleTableStateChange}
                      autoAdvance={false}
                      onComplete={noopOnComplete}
                      onExit={perTableOnExitMap[gameId]}
                    />
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
      <ConnectionToast />
    </>
  );
}
