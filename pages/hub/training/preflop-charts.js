/**
 * PREFLOP CHARTS — Authored 6-Max Cash 100BB Reference Browser
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * Phase 17: Standalone study tool for browsing preflop ranges by position,
 * stack depth, and action scenario. Compare mode for side-by-side analysis.
 *
 * Route: /hub/training/preflop-charts
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

// TRAIN-CSS-TOKENS-BATCH5-39 — hex sweep batch 5: literals routed to --sp-* tokens
// TRAIN-CSS-GRADIENT-ADOPT-32 — gradient hex routed to rgba(var(--sp-*-rgb), 1)
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import { useRouter } from 'next/router';
import { motion, AnimatePresence } from 'framer-motion';
import RangeGrid from '../../../src/components/training/RangeGrid';
import PreflopChartStats from '../../../src/components/training/PreflopChartStats';
import ChartStudyProgress from '../../../src/components/training/ChartStudyProgress';
import { chartKeyFor } from '../../../src/lib/training/chartStudy';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { authedFetch } from '../../../src/lib/authUtils';
import ConnectionToast from '../../../src/components/training/ConnectionToast';
import useVIPGate from '../../../src/hooks/useVIPGate';

const BottomSheet = dynamic(() => import('../../../src/components/ui/BottomSheet'), { ssr: false });
const VIPGateModal = dynamic(() => import('../../../src/components/ui/VIPGateModal'), { ssr: false });

import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import at from '../../../src/styles/training/analysis-tools.module.css';
// TRAIN-CSS-MOTION-ADOPT-18 — durations routed through MOTION tokens matched to
// --sp-motion-* CSS contract (TRAIN-CSS-MOTION-1). Values kept in seconds.
const MOTION = { fast: 0.12, standard: 0.2, slow: 0.32, glacial: 0.52 };
// TRAIN-CSS-MOBILE-ADOPT-2 — adoption of mobile data-attr patterns from TRAIN-CSS-MOBILE-1

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// CONSTANTS
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

const SUPPORTED_GAME_TYPE = 'cash_6max';
const SUPPORTED_STACK_DEPTH = 100;

const MULTI_STACK_OPTIONS = Object.freeze([
  { key: 'cash_6max_40', gameType: 'cash_6max', stackDepth: 40, label: '6-Max 40BB' },
  { key: 'cash_6max_60', gameType: 'cash_6max', stackDepth: 60, label: '6-Max 60BB' },
  { key: 'cash_6max_100', gameType: 'cash_6max', stackDepth: 100, label: '6-Max 100BB' },
  { key: 'cash_6max_200', gameType: 'cash_6max', stackDepth: 200, label: '6-Max 200BB' },
  { key: 'cash_9max_live_200', gameType: 'cash_9max_live', stackDepth: 200, label: '9-Max Live 200BB' },
  { key: 'mtt_bba_30', gameType: 'mtt_bba', stackDepth: 30, label: 'MTT 30BB (BBA)' },
  { key: 'mtt_bba_50', gameType: 'mtt_bba', stackDepth: 50, label: 'MTT 50BB (BBA)' },
]);

const CALIBRATION_HERO_CARDS_BY_VARIANT = Object.freeze({
  nlh: ['As', 'Ks'],
  plo4: ['As', 'Ks', 'Qh', 'Jh'],
  plo5: ['As', 'Ks', 'Qh', 'Jh', 'Td'],
  plo6: ['As', 'Ks', 'Qh', 'Jh', 'Td', '9d'],
  plo8: ['As', 'Ks', 'Qh', 'Jh'],
});

const CALIBRATION_VARIANTS = Object.freeze(['nlh', 'plo4', 'plo5', 'plo6', 'plo8']);
const CALIBRATION_POSITIONS = Object.freeze(['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB']);
const CALIBRATION_STACKS = Object.freeze([20, 40, 100]);

const SCENARIOS = [
  { value: 'rfi', label: 'RFI (Raise First In)', desc: 'Open-raising range' },
  { value: 'vs3bet', label: 'Vs 3-Bet', desc: 'Facing a 3-bet after opening' },
  { value: 'bb_defense', label: 'BB Defense', desc: 'Defending Big-Blind vs open' },
];

const POSITIONS_BY_SCENARIO = Object.freeze({
  rfi: Object.freeze(['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB']),
  vs3bet: Object.freeze(['UTG', 'CO', 'BTN']),
  bb_defense: Object.freeze(['UTG', 'CO', 'BTN', 'SB']),
});

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// PAGE COMPONENT
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

export default function PreflopCharts() {
  const router = useRouter();
  // TRAIN-WIRE-BOTTOMSHEET-5 — info sheet state
  useTrainingBus('preflop-charts');
  
  // Filters
  const { allowed, showUpgradeModal, upgradeModalVisible, hideUpgradeModal } = useVIPGate('gto-training');
  const [scenario, setScenario] = useState('rfi');
  const [position, setPosition] = useState('BTN');
  const [selectedStackKey, setSelectedStackKey] = useState('cash_6max_100');
  const activeStackOption = useMemo(
    () => MULTI_STACK_OPTIONS.find((opt) => opt.key === selectedStackKey) || MULTI_STACK_OPTIONS[2],
    [selectedStackKey],
  );
  const gameType = activeStackOption.gameType;
  const stackDepth = activeStackOption.stackDepth;

  // Data
  const [rangeData, setRangeData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState(null);
  const [actions, setActions] = useState([]);
  const [provenance, setProvenance] = useState(null);
  const [rangeError, setRangeError] = useState('');
  const primaryRequestId = useRef(0);
  const compareRequestId = useRef(0);
  const primaryAbortRef = useRef(null);
  const compareAbortRef = useRef(null);

  useEffect(() => () => {
    primaryAbortRef.current?.abort();
    compareAbortRef.current?.abort();
  }, []);

  // Compare mode
  const [compareMode, setCompareMode] = useState(false);
  const [comparePosition, setComparePosition] = useState('UTG');
  const [compareData, setCompareData] = useState(null);
  const [compareStats, setCompareStats] = useState(null);
  const [compareActions, setCompareActions] = useState([]);
  const [loadingCompare, setLoadingCompare] = useState(false);

  // Live audited tournament & PKO chart library from memory_charts_gold
  const [auditedChartFamily, setAuditedChartFamily] = useState('Tournament_9max_bba');
  const [auditedCharts, setAuditedCharts] = useState([]);
  const [selectedAuditedChartId, setSelectedAuditedChartId] = useState(null);
  const [auditedChartsLoading, setAuditedChartsLoading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setAuditedChartsLoading(true);
    authedFetch(`/api/training/pushfold-chart-library?gameType=${encodeURIComponent(auditedChartFamily)}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.success && Array.isArray(data.charts)) {
          setAuditedCharts(data.charts);
          setSelectedAuditedChartId(data.charts[0]?.chart_id || null);
        } else {
          setAuditedCharts([]);
          setSelectedAuditedChartId(null);
        }
      })
      .catch(() => { /* non-blocking audited chart library preview */ })
      .finally(() => setAuditedChartsLoading(false));
    return () => controller.abort();
  }, [auditedChartFamily]);

  const selectedAuditedChart = useMemo(() => {
    if (!Array.isArray(auditedCharts) || auditedCharts.length === 0) return null;
    return auditedCharts.find((c) => c.chart_id === selectedAuditedChartId) || auditedCharts[0];
  }, [auditedCharts, selectedAuditedChartId]);

  const auditedChartSummary = useMemo(() => {
    if (!selectedAuditedChart) return null;
    const rawMatrix = selectedAuditedChart.hand_matrix;
    const pushHands = [];
    const callHands = [];
    if (Array.isArray(rawMatrix)) {
      rawMatrix.forEach((h) => {
        if (typeof h === 'string') pushHands.push(h);
        else if (h && typeof h === 'object' && h.hand) pushHands.push(h.hand);
      });
    } else if (rawMatrix && typeof rawMatrix === 'object') {
      if (Array.isArray(rawMatrix.push)) pushHands.push(...rawMatrix.push);
      else if (Array.isArray(rawMatrix.shove)) pushHands.push(...rawMatrix.shove);
      else {
        Object.entries(rawMatrix).forEach(([hand, val]) => {
          if (typeof val === 'number' && val > 0) {
            pushHands.push(hand);
          } else if (typeof val === 'string') {
            if (/push|shove|all|jam|raise/i.test(val)) pushHands.push(hand);
            else if (/call/i.test(val)) callHands.push(hand);
          } else if (val && typeof val === 'object') {
            const pFreq = Number(val.push ?? val.shove ?? val.allin ?? val.raise ?? val.freq ?? 0);
            const cFreq = Number(val.call ?? 0);
            if (pFreq > 0) pushHands.push(hand);
            else if (cFreq > 0) callHands.push(hand);
          }
        });
      }
    }
    return {
      pushHands,
      callHands,
      totalActive: pushHands.length + callHands.length,
    };
  }, [selectedAuditedChart]);

  // Horse Brain Calibration Panel state

  // Displayed positions depend on scenario
  const displayedPositions = useMemo(
    () => POSITIONS_BY_SCENARIO[scenario] || POSITIONS_BY_SCENARIO.rfi,
    [scenario],
  );

  const selectScenario = useCallback((nextScenario) => {
    const supportedPositions = POSITIONS_BY_SCENARIO[nextScenario];
    if (!supportedPositions) return;

    const nextPosition = supportedPositions.includes(position) ? position : supportedPositions[0];
    const nextComparePosition = supportedPositions.includes(comparePosition) && comparePosition !== nextPosition
      ? comparePosition
      : supportedPositions.find((candidate) => candidate !== nextPosition) || nextPosition;

    setScenario(nextScenario);
    setPosition(nextPosition);
    setComparePosition(nextComparePosition);
  }, [position, comparePosition]);

  const selectPosition = useCallback((nextPosition) => {
    setPosition(nextPosition);
    if (compareMode && comparePosition === nextPosition) {
      const alternative = displayedPositions.find((candidate) => candidate !== nextPosition);
      if (alternative) setComparePosition(alternative);
    }
  }, [compareMode, comparePosition, displayedPositions]);

  // Fetch range data
  const fetchRange = useCallback(
    async (pos, isCompare = false) => {
      const requestRef = isCompare ? compareRequestId : primaryRequestId;
      const abortRef = isCompare ? compareAbortRef : primaryAbortRef;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const requestId = requestRef.current + 1;
      requestRef.current = requestId;

      if (isCompare) {
        setLoadingCompare(true);
        setCompareData(null);
        setCompareStats(null);
      } else {
        setLoading(true);
        setRangeData(null);
        setStats(null);
        setProvenance(null);
        setRangeError('');
      }

      try {
        const params = new URLSearchParams({
          gameType,
          stackDepth: stackDepth.toString(),
          position: pos,
          scenario,
        });

        const isBaseline100 = gameType === SUPPORTED_GAME_TYPE && stackDepth === SUPPORTED_STACK_DEPTH;
        const endpoint = isBaseline100 ? '/api/training/preflop-ranges' : '/api/training/preflop-multistack';
        const res = await authedFetch(`${endpoint}?${params}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        const data = await res.json().catch(() => null);
        if (controller.signal.aborted || requestRef.current !== requestId) return;
        if (!res.ok || !data?.success) {
          throw new Error(data?.error || `Request failed (${res.status})`);
        }

        const resolvedRange = data.range || (data.gridData ? {
          gridData: data.gridData,
          stats: data.stats,
          actions: data.actions,
          provenance: data.provenance,
        } : null);
        if (data.success && resolvedRange) {
          if (isCompare) {
            setCompareData(resolvedRange.gridData || null);
            setCompareStats(resolvedRange.stats || null);
            setCompareActions(Array.isArray(resolvedRange.actions) ? resolvedRange.actions : []);
          } else {
            setRangeData(resolvedRange.gridData || null);
            setStats(resolvedRange.stats || null);
            setActions(Array.isArray(resolvedRange.actions) ? resolvedRange.actions : []);
            setProvenance(resolvedRange.provenance || null);
          }
        }
      } catch (err) {
        if (controller.signal.aborted || err?.name === 'AbortError') return;
        console.warn('[PreflopCharts] Fetch error:', err);
        if (!isCompare && requestRef.current === requestId) {
          setRangeError(err?.message || 'Reference range unavailable.');
        }
      } finally {
        if (!controller.signal.aborted && requestRef.current === requestId) {
          if (isCompare) setLoadingCompare(false);
          else setLoading(false);
        }
      }
    },
    [gameType, stackDepth, scenario]
  );

  // Fetch primary range on filter change
  useEffect(() => {
    fetchRange(position);
  }, [position, fetchRange]);

  // Fetch compare range
  useEffect(() => {
    if (compareMode) {
      fetchRange(comparePosition, true);
    }
  }, [comparePosition, compareMode, fetchRange]);

  // Reset compare when turning off
  useEffect(() => {
    if (!compareMode) {
      setCompareData(null);
      setCompareStats(null);
    }
  }, [compareMode]);

  return (
    <>
      <SEOHead
        title="6-Max 100BB Preflop Range Browser"
        description="Browse And Compare Authored 6-Max 100BB Cash Game Preflop Ranges By Table Position, Raise-First-In, And Three-Bet Scenario On Smarter.Poker."
        canonical="/hub/training/preflop-charts"
      />

      <div className={at.shell}>
        <TrainingPageHead
          slug="training-range-browser"
          note={activeStackOption?.label || 'Multi-Stack Preflop Ranges'}
          helpContent={(
            <>
              <p>
                Each Chart Shows An Authored Teaching Mix For One Supported
                6-Max Cash 100BB Reference Spot. Highlighted Cells Show Raise,
                Call, Or Fold Frequencies In That Reference.
              </p>
              <div className={at.helpBlock}>
                <h3>How Preflop Charts Work</h3>
                <p>
                  <strong>RFI</strong> Charts Show Your First-In Raising Range.
                  <strong> Vs RFI</strong> Charts Show How To Respond To An Opener.
                  <strong> 3-Bet</strong> Charts Show 3-Bet Ranges When Facing An Open.
                </p>
                <p>
                  These Charts Are Not Provenance-Sealed Solver Exports. No Solver
                  Binary Checksum, Tree Identity, Or Source Artifact Is Attached,
                  So They Must Be Used As Authored Study References Rather Than
                  Solver-Exact GTO Truth.
                </p>
              </div>
            </>
          )}
        />

        <div className={at.page}>
          {/* ●●● Filters ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●● */}
          <section className={`sd-panel ${at.panel}`} aria-label="Chart Filters">
            <div className={at.field}>
              <span className={at.label}>Scenario</span>
              <div data-pills-row className={at.chips}>
                {SCENARIOS.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    className="sd-button"
                    aria-pressed={scenario === s.value}
                    onClick={() => {
                      if (s.value !== 'rfi' && !allowed) {
                        showUpgradeModal();
                        return;
                      }
                      selectScenario(s.value);
                    }}
                    title={s.desc}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className={at.field} data-multistack-selector="true">
              <div className={at.panelHead}>
                <span className={at.label}>Format &amp; Stack Depth</span>
                <span className={at.tag}>{activeStackOption.label}</span>
              </div>
              <div className={at.chips} role="group" aria-label="Format And Stack Depth">
                {MULTI_STACK_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    className="sd-button"
                    aria-pressed={selectedStackKey === opt.key}
                    onClick={() => setSelectedStackKey(opt.key)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <hr className={at.rule} />

            <div className={at.field}>
              <span className={at.label}>{scenario === 'bb_defense' ? 'Opener' : 'Position'}</span>
              <div className={at.segmented}>
                {displayedPositions.map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    className="sd-button"
                    aria-pressed={position === pos}
                    onClick={() => selectPosition(pos)}
                  >
                    {pos}
                  </button>
                ))}
              </div>
            </div>

            {/* Compare Toggle */}
            <button
              type="button"
              className="sd-button"
              aria-pressed={compareMode}
              onClick={() => {
                if (!compareMode && !allowed) {
                  showUpgradeModal();
                  return;
                }
                setCompareMode(!compareMode);
                if (!compareMode && comparePosition === position) {
                  const alt = displayedPositions.find((p) => p !== position);
                  if (alt) setComparePosition(alt);
                }
              }}
            >
              {compareMode ? '✕ Close Compare' : '⇄ Compare Positions'}
            </button>

            {/* Compare position selector */}
            <AnimatePresence>
              {compareMode && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className={at.field}
                  style={{ overflow: 'hidden' }}
                >
                  <span className={at.label}>Compare With</span>
                  <div className={at.segmented}>
                    {displayedPositions
                      .filter((p) => p !== position)
                      .map((pos) => (
                        <button
                          key={pos}
                          type="button"
                          className="sd-button"
                          aria-pressed={comparePosition === pos}
                          onClick={() => setComparePosition(pos)}
                        >
                          {pos}
                        </button>
                      ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </section>

          {/* ●●● Main Content ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●● */}
          <div role="note" className={`sd-panel ${at.note}`} style={{ borderLeft: 0 }}>
            <strong>Authored Reference · Not Solver-Exact</strong>
            <br />
            {provenance?.disclosure ||
              `This ${activeStackOption.label} (${stackDepth}BB) teaching corpus has no attached solver checksum, tree identity, or audited source artifact.`}
          </div>

          {rangeError && (
            <div role="alert" className={at.error}>
              {rangeError}
            </div>
          )}

          {/* ●●● Grid(s) + Stats ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●● */}
          <section className={`sd-panel ${at.panel} ${at.rangeHost}`} aria-labelledby="pc-primary-title">
            <div className={at.panelHead}>
              <h2 id="pc-primary-title" className={at.subTitle}>
                {scenario === 'bb_defense' ? `BB Vs ${position}` : position} - {stackDepth}BB
              </h2>
            </div>

            {loading ? (
              <div className={at.empty} role="status">
                <span className={at.spinner} aria-hidden />
                <span className={at.small}>Loading Range...</span>
              </div>
            ) : rangeData ? (
              <motion.div
                key={`${position}-${scenario}-${stackDepth}`}
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: MOTION.standard }}
                className={at.gridBox}
              >
                <RangeGrid
                  gridData={rangeData}
                  actions={actions}
                  cellSize={compareMode ? 'clamp(20px, 6vw, 28px)' : 'clamp(21px, 6.5vw, 34px)'}
                  colorMode="action"
                />
              </motion.div>
            ) : (
              <div className={at.empty}>
                <span className={at.copy}>No Range Data Available For This Configuration</span>
              </div>
            )}
          </section>

          {/* Compare Range */}
          <AnimatePresence>
            {compareMode && (
              <motion.section
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                className={`sd-panel ${at.panel} ${at.rangeHost}`}
                aria-labelledby="pc-compare-title"
              >
                <h2 id="pc-compare-title" className={at.subTitle}>
                  {scenario === 'bb_defense' ? `BB Vs ${comparePosition}` : comparePosition} - {stackDepth}BB
                </h2>

                {loadingCompare ? (
                  <div className={at.empty} role="status">
                    <span className={at.spinner} aria-hidden />
                  </div>
                ) : compareData ? (
                  <div className={at.gridBox}>
                    <RangeGrid
                      gridData={compareData}
                      actions={compareActions}
                      cellSize={'clamp(20px, 6vw, 28px)'}
                      colorMode="action"
                    />
                  </div>
                ) : null}
              </motion.section>
            )}
          </AnimatePresence>

          {/* Stats */}
          <div className={compareMode && compareStats ? `${at.cardsGrid} ${at.cardsGrid2}` : undefined}>
            <PreflopChartStats
              stats={stats}
              position={scenario === 'bb_defense' ? `BB Vs ${position}` : position}
              scenario={scenario}
              actions={actions}
            />

            {/* Compare Stats */}
            {compareMode && compareStats && (
              <PreflopChartStats
                stats={compareStats}
                position={scenario === 'bb_defense' ? `BB Vs ${comparePosition}` : comparePosition}
                scenario={scenario}
                actions={compareActions}
              />
            )}
          </div>

          {/* Chart study reward (gto_chart_study): server-recorded, signed-in only */}
          <ChartStudyProgress chartKey={chartKeyFor(scenario, position)} />

          {/* Live Audited Nash Push/Fold & PKO Charts from public.memory_charts_gold */}
          <section className={`sd-panel ${at.panel} ${at.tight}`} aria-labelledby="pc-audited-library-title" data-training-audited-chart-library="true">
            <h2 id="pc-audited-library-title" className={at.sectionTitle}>Live Audited Tournament &amp; PKO Push/Fold Charts</h2>
            <div className={at.segmented} style={{ marginBottom: 10 }}>
              {[
                { id: 'Tournament_9max_bba', label: '9-Max BBA' },
                { id: 'Tournament_6max_bba', label: '6-Max BBA' },
                { id: 'Tournament_6max_pko_bba', label: '6-Max PKO' },
                { id: 'Tournament_6max_pko_late_bba', label: '6-Max PKO Late' },
                { id: 'Tournament_3max_bba', label: '3-Max Spin' },
              ].map((fam) => (
                <button
                  key={fam.id}
                  type="button"
                  className="sd-button"
                  aria-pressed={auditedChartFamily === fam.id}
                  onClick={() => setAuditedChartFamily(fam.id)}
                >
                  {fam.label}
                </button>
              ))}
            </div>
            {auditedChartsLoading ? (
              <p className={at.copy}>Loading Audited Nash Charts From Live Database...</p>
            ) : auditedCharts.length === 0 ? (
              <p className={at.copy}>No Audited Push/Fold Charts Available For {auditedChartFamily}.</p>
            ) : (
              <div style={{ display: 'grid', gap: 12 }}>
                <p className={at.small} style={{ margin: 0 }}>
                  Select A Live Nash Equilibrium Chart ({auditedCharts.length} Verified Spots In <strong>{auditedChartFamily}</strong>):
                </p>
                <div
                  role="group"
                  aria-label="Audited Push/Fold Chart Selector"
                  style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}
                >
                  {auditedCharts.slice(0, 16).map((chart) => {
                    const isSelected = selectedAuditedChart?.chart_id === chart.chart_id;
                    return (
                      <button
                        key={chart.chart_id}
                        type="button"
                        className="sd-button"
                        aria-pressed={isSelected}
                        data-audited-chart-pill={chart.chart_id}
                        onClick={() => setSelectedAuditedChartId(chart.chart_id)}
                        style={{
                          padding: '6px 10px',
                          fontSize: 12,
                          borderColor: isSelected ? '#00D4FF' : undefined,
                          color: isSelected ? '#00D4FF' : undefined,
                        }}
                      >
                        {chart.hero_position || 'BTN'} · {chart.stack_depth}BB
                      </button>
                    );
                  })}
                </div>
                {selectedAuditedChart && auditedChartSummary && (
                  <div
                    data-audited-chart-preview="true"
                    className={`sd-metric ${at.panel} ${at.tight}`}
                    style={{
                      textAlign: 'left',
                      borderColor: 'rgba(0, 212, 255, 0.35)',
                      background: 'rgba(15, 23, 42, 0.78)',
                    }}
                  >
                    <div className={at.panelHead} style={{ marginBottom: 6, flexWrap: 'wrap', gap: 8 }}>
                      <strong className={at.white}>
                        {selectedAuditedChart.hero_position || 'Hero'} · {selectedAuditedChart.stack_depth}BB
                        {selectedAuditedChart.villain_action ? ` (${selectedAuditedChart.villain_action})` : ''}
                      </strong>
                      <span className={at.tag}>
                        {auditedChartSummary.pushHands.length} Push Hands
                        {auditedChartSummary.callHands.length > 0 ? ` | ${auditedChartSummary.callHands.length} Call Hands` : ''}
                      </span>
                    </div>
                    <p className={at.small} style={{ margin: 0, color: '#E4E6EB', lineHeight: 1.5 }}>
                      {auditedChartSummary.pushHands.length > 0
                        ? `Shove Range Preview: ${auditedChartSummary.pushHands.slice(0, 24).join(', ')}${auditedChartSummary.pushHands.length > 24 ? ` (+${auditedChartSummary.pushHands.length - 24} More)` : ''}`
                        : 'Verified Chart Metadata Loaded. Open Full Spot Matrix For Detailed Combos.'}
                    </p>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* ●●● Scenario Description ●●●●●●●●●●●●●●●●●●●●●●●●●●●● */}
          <section className={`sd-panel ${at.panel} ${at.tight}`} aria-labelledby="pc-about-title">
            <h2 id="pc-about-title" className={at.sectionTitle}>About This Chart</h2>
            <p className={at.copy}>
              {scenario === 'rfi' && (
                <>
                  Open-Raising Range (RFI) Shows Which Hands To Raise With When Folded To You In
                  This Position. Pure Raise (100%) Hands Are Always Opened. Mixed Frequency Hands
                  Are Sometimes Raised, Sometimes Folded In This Authored {activeStackOption.label} Reference Mix.
                </>
              )}
              {scenario === 'vs3bet' && (
                <>
                  Shows How To React When You Open-Raise And Face A 3-Bet. High-Equity Hands 4-Bet,
                  Medium-Equity Hands Flat Call, And The Rest Fold. Mixed Frequencies Are Common -
                  Use Them As Study References, Not Solver-Exact Prescriptions.
                </>
              )}
              {scenario === 'bb_defense' && (
                <>
                  BB Defense Range Against An Open-Raise From The Selected Position. Wider Defense
                  Ranges Apply Against Late Position Opens (BTN, CO) And Tighter Ranges Vs Early
                  Position (UTG). Includes Both Call And 3-Bet Frequencies.
                </>
              )}
            </p>
          </section>
        </div>
      </div>
      <VIPGateModal
        visible={upgradeModalVisible}
        onClose={hideUpgradeModal}
        featureName="Advanced Preflop Charts"
      />
      <ConnectionToast />
      <div style={{ maxWidth: 1120, margin: '24px auto', padding: '0 16px' }}>
        <SmarterAccountUnlockGate
          variant="solver-matrix"
          context="training-preflop-charts"
          redirectPath="/hub/training/preflop-charts"
        />
      </div>
      <HubPageSummary page="training-preflop-charts" />
    </>
  );
}
