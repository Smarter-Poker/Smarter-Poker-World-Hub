/**
 * PRO SPOT & RANGE LAB
 * Route: /hub/training/spot-lab
 * Combines 3 solver-exact study engines backed directly by `public.solved_spots_gold`:
 *   1. Side-by-Side Equilibrium Vs Node-Locked Exploit Diff Viewer (/api/training/nodelock-diff)
 *   2. Audited Board-Texture & Runout Aggregate Explorer (/api/training/texture-aggregate)
 *   3. Interactive "Paint The Range" & "Find The Indifferent Combo" Drill (/api/training/node-range-matrix)
 */
import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import { authedFetch } from '../../../src/lib/authUtils';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import at from '../../../src/styles/training/analysis-tools.module.css';

const RANKS_DESC = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
const SUITS_META = [
  { code: 's', symbol: '♠', label: 'Spades', color: '#e2e8f0' },
  { code: 'h', symbol: '♥', label: 'Hearts', color: '#f87171' },
  { code: 'd', symbol: '♦', label: 'Diamonds', color: '#38bdf8' },
  { code: 'c', symbol: '♣', label: 'Clubs', color: '#6ee7b7' },
];

function computeAggFreq(cell, actions) {
  if (!cell?.frequencies || !Array.isArray(actions)) return null;
  const aggIds = actions.filter((a) => ['bet', 'raise', 'all_in'].includes(a.family)).map((a) => a.id);
  const targetIds = aggIds.length > 0 ? aggIds : actions.slice(0, 1).map((a) => a.id);
  return +targetIds.reduce((sum, id) => sum + Number(cell.frequencies?.[id] || 0), 0).toFixed(1);
}

const RUNOUT_CLASS_LABELS = {
  overcard: 'Overcard Turn',
  flush_completing: 'Flush Completing',
  board_pairing: 'Board Pairing',
  straight_completing: 'Straight Completing',
  brick: 'Low Brick',
};

const TEXTURE_FAMILIES = [
  { id: 'gto_v31_training_cash', label: '6-Max 100BB Cash' },
  { id: 'gto_v31_training_cash_raked', label: 'Raked Cash Tiers' },
  { id: 'gto_v31_training_cash_live', label: 'Live Casino 200BB' },
  { id: 'gto_v31_training_mtt_icm', label: 'MTT ICM Postflop' },
  { id: 'gto_v31_training_mtt', label: 'MTT Squeeze & Stop-Go' },
  { id: 'gto_v31_training_spin', label: '3-Max Spins' },
  { id: 'gto_v31_training_multistreet', label: 'Multi-Street Chains' },
];

export default function SpotLabPage() {
  useTrainingBus('spot-lab');
  const router = useRouter();
  const [activeTab, setActiveTab] = useState('nodelock');
  const [nodelockData, setNodelockData] = useState(null);
  const [selectedProfileId, setSelectedProfileId] = useState(null);
  const [selectedSampleId, setSelectedSampleId] = useState('');
  const [diffMatrices, setDiffMatrices] = useState({ sampleId: '', nl: null, eq: null, loading: false });
  const [hoveredDiffClass, setHoveredDiffClass] = useState(null);
  const [textureGameType, setTextureGameType] = useState('gto_v31_training_cash');
  const [textureData, setTextureData] = useState(null);
  const [paintMatrix, setPaintMatrix] = useState(null);
  const [paintedCells, setPaintedCells] = useState({});
  const [paintGraded, setPaintGraded] = useState(null);
  const [runoutFlop, setRunoutFlop] = useState('');
  const [runoutFlopQuery, setRunoutFlopQuery] = useState('');
  const [runoutData, setRunoutData] = useState(null);
  const [flipBusy, setFlipBusy] = useState(false);
  const [flipNotice, setFlipNotice] = useState('');
  const [matrixLoading, setMatrixLoading] = useState(false);
  const [matrixError, setMatrixError] = useState('');
  const [textureError, setTextureError] = useState('');
  const matrixAbortRef = useRef(null);
  const matrixReqIdRef = useRef(0);
  const dragBrushRef = useRef({ active: false, paintValue: true, pointerHandled: false });

  const loadMatrixByArtifactId = useCallback((artId) => {
    if (!artId) return;
    if (matrixAbortRef.current) matrixAbortRef.current.abort();
    const ctrl = new AbortController();
    matrixAbortRef.current = ctrl;
    const reqId = ++matrixReqIdRef.current;
    setMatrixLoading(true);
    setMatrixError('');
    setFlipNotice('');
    authedFetch(`/api/training/node-range-matrix?artifactId=${encodeURIComponent(artId)}`, { signal: ctrl.signal })
      .then((mr) => (mr.ok ? mr.json() : null))
      .then((mJson) => {
        if (ctrl.signal.aborted || reqId !== matrixReqIdRef.current) return;
        if (mJson?.success && mJson.matrix) {
          setPaintMatrix(mJson);
          setPaintedCells({});
          setPaintGraded(null);
        } else {
          setMatrixError('Requested PioSOLVER 3.8.0 Matrix Could Not Be Loaded.');
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted && reqId === matrixReqIdRef.current) {
          setMatrixError('Unable To Reach The Solver Matrix Service Right Now.');
        }
      })
      .finally(() => {
        if (!ctrl.signal.aborted && reqId === matrixReqIdRef.current) {
          setMatrixLoading(false);
        }
      });
  }, []);

  useEffect(() => () => {
    if (matrixAbortRef.current) matrixAbortRef.current.abort();
  }, []);

  useEffect(() => {
    if (!router.isReady) return;
    const qArt = typeof router.query.artifactId === 'string' ? router.query.artifactId.trim() : '';
    const qTab = typeof router.query.tab === 'string' ? router.query.tab.trim().toLowerCase() : '';
    if (qArt) {
      setActiveTab('paint');
      loadMatrixByArtifactId(qArt);
    } else if (['nodelock', 'aggregate', 'paint', 'runouts'].includes(qTab)) {
      setActiveTab(qTab);
    }
  }, [router.isReady, router.query.artifactId, router.query.tab, loadMatrixByArtifactId]);

  useEffect(() => {
    if (!router.isReady) return undefined;
    const controller = new AbortController();
    const hasDeepLink = typeof router.query.artifactId === 'string' && router.query.artifactId.trim().length > 0;
    authedFetch('/api/training/nodelock-diff', { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (controller.signal.aborted) return;
        if (json?.success) {
          setNodelockData(json);
          if (json.profiles?.[0]) setSelectedProfileId(json.profiles[0].profileId);
          const firstArt = json.profiles?.[0]?.samples?.[0]?.eqArtifactId || json.profiles?.[0]?.samples?.[0]?.artifactId;
          if (!hasDeepLink && firstArt) {
            loadMatrixByArtifactId(firstArt);
          }
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [router.isReady, loadMatrixByArtifactId, router.query.artifactId]);

  useEffect(() => {
    if (runoutFlop && runoutData?.flop === runoutFlop) return undefined;
    const controller = new AbortController();
    const q = runoutFlop ? `&flop=${encodeURIComponent(runoutFlop)}` : '';
    authedFetch(`/api/training/node-chain?mode=runouts${q}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (controller.signal.aborted) return;
        if (json?.success) {
          setRunoutData(json);
          if (!runoutFlop && json.flop) setRunoutFlop(json.flop);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [runoutFlop, runoutData?.flop]);

  const handleFlipSeat = async () => {
    const currentId = paintMatrix?.artifactId;
    if (!currentId) return;
    setFlipBusy(true);
    setFlipNotice('');
    try {
      const res = await authedFetch(`/api/training/node-chain?mode=flip&artifactId=${encodeURIComponent(currentId)}`);
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json.target?.artifactId) {
        loadMatrixByArtifactId(json.target.artifactId);
      } else {
        setFlipNotice('No Opposing-Seat Mirror Node Exists For This Tree.');
      }
    } catch {
      setFlipNotice('Unable To Load Opposing-Seat Mirror Right Now.');
    }
    setFlipBusy(false);
  };

  useEffect(() => {
    const controller = new AbortController();
    setTextureError('');
    authedFetch(`/api/training/texture-aggregate?gameType=${encodeURIComponent(textureGameType)}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (controller.signal.aborted) return;
        if (json?.success) {
          setTextureData(json);
        } else {
          setTextureData(null);
          setTextureError('Unable To Load Texture Aggregate For This Family.');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setTextureData(null);
          setTextureError('Unable To Reach The Texture Aggregate Service.');
        }
      });
    return () => controller.abort();
  }, [textureGameType]);

  const activeProfile = useMemo(() => {
    if (!nodelockData?.profiles?.length) return null;
    return nodelockData.profiles.find((p) => p.profileId === selectedProfileId) || nodelockData.profiles[0];
  }, [nodelockData, selectedProfileId]);

  const activeSample = useMemo(() => {
    const samples = activeProfile?.samples || [];
    if (!samples.length) return null;
    return samples.find((s) => s.artifactId === selectedSampleId)
      || samples.find((s) => Boolean(s.eqArtifactId))
      || samples[0];
  }, [activeProfile, selectedSampleId]);

  useEffect(() => {
    const endDrag = () => {
      dragBrushRef.current.active = false;
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    return () => {
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, []);

  useEffect(() => {
    if (!activeSample?.artifactId) {
      setDiffMatrices({ sampleId: '', nl: null, eq: null, loading: false });
      return undefined;
    }
    const ctrl = new AbortController();
    setDiffMatrices({ sampleId: activeSample.artifactId, nl: null, eq: null, loading: true });
    const reqs = [
      authedFetch(`/api/training/node-range-matrix?artifactId=${encodeURIComponent(activeSample.artifactId)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      activeSample.eqArtifactId
        ? authedFetch(`/api/training/node-range-matrix?artifactId=${encodeURIComponent(activeSample.eqArtifactId)}`, { signal: ctrl.signal })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null),
    ];
    Promise.all(reqs).then(([nlJson, eqJson]) => {
      if (ctrl.signal.aborted) return;
      setDiffMatrices({
        sampleId: activeSample.artifactId,
        nl: nlJson?.success ? nlJson.matrix : null,
        eq: eqJson?.success ? eqJson.matrix : null,
        loading: false,
      });
    });
    return () => ctrl.abort();
  }, [activeSample?.artifactId, activeSample?.eqArtifactId]);

  const nodelockDeltaGrid = useMemo(() => {
    const map = {};
    if (diffMatrices.nl?.grid && diffMatrices.eq?.grid) {
      const nlActions = diffMatrices.nl.actions || [];
      const eqActions = diffMatrices.eq.actions || [];
      for (const [cls, nlCell] of Object.entries(diffMatrices.nl.grid)) {
        const eqCell = diffMatrices.eq.grid[cls];
        if (!eqCell) continue;
        const nlAgg = computeAggFreq(nlCell, nlActions);
        const eqAgg = computeAggFreq(eqCell, eqActions);
        if (nlAgg !== null && eqAgg !== null) {
          map[cls] = {
            handClass: cls,
            nodelockAggPct: nlAgg,
            equilibriumAggPct: eqAgg,
            deltaAggPct: +(nlAgg - eqAgg).toFixed(1),
          };
        }
      }
    } else if (activeSample?.topShifts?.length) {
      for (const sh of activeSample.topShifts) {
        map[sh.handClass] = {
          handClass: sh.handClass,
          nodelockAggPct: sh.nodelockAggPct,
          equilibriumAggPct: sh.equilibriumAggPct,
          deltaAggPct: sh.deltaAggPct,
        };
      }
    }
    return map;
  }, [diffMatrices.nl, diffMatrices.eq, activeSample]);

  const filteredAvailableFlops = useMemo(() => {
    const all = runoutData?.availableFlops || [];
    const q = runoutFlopQuery.trim().toLowerCase().replace(/\s+/g, '');
    if (!q) return all;
    return all.filter((fl) => fl.toLowerCase().includes(q));
  }, [runoutData?.availableFlops, runoutFlopQuery]);

  const runoutCardLookup = useMemo(() => {
    const byCard = new Map();
    for (const c of runoutData?.cards || []) {
      const raw = String(c.card || '').trim();
      if (raw.length === 2) {
        byCard.set(`${raw[0].toUpperCase()}${raw[1].toLowerCase()}`, c);
      }
    }
    const dead = new Set();
    const fl = String(runoutData?.flop || runoutFlop || '').replace(/\s+/g, '');
    for (let idx = 0; idx + 1 < fl.length; idx += 2) {
      dead.add(`${fl[idx].toUpperCase()}${fl[idx + 1].toLowerCase()}`);
    }
    return { byCard, dead };
  }, [runoutData?.cards, runoutData?.flop, runoutFlop]);

  const activeArtifactId = paintMatrix?.artifactId
    || activeSample?.artifactId
    || activeSample?.eqArtifactId
    || '';

  const indifferentCombos = useMemo(() => {
    if (!paintMatrix?.matrix?.grid) return [];
    const actions = paintMatrix.matrix.actions || [];
    const aggActions = actions.filter((a) => ['bet', 'raise', 'all_in'].includes(a.family));
    const targetIds = aggActions.length > 0
      ? aggActions.map((a) => a.id)
      : actions.filter((a) => a.family === 'call').map((a) => a.id);
    if (targetIds.length === 0) return [];
    return Object.entries(paintMatrix.matrix.grid)
      .map(([cls, cell]) => ({
        handClass: cls,
        freq: +targetIds.reduce((sum, id) => sum + Number(cell.frequencies?.[id] || 0), 0).toFixed(1),
        evBb: cell.evBb,
      }))
      .filter((x) => x.freq >= 35 && x.freq <= 65)
      .sort((a, b) => Math.abs(a.freq - 50) - Math.abs(b.freq - 50))
      .slice(0, 6);
  }, [paintMatrix]);

  const handleGradePaint = () => {
    if (!paintMatrix?.matrix?.grid) return;
    const grid = paintMatrix.matrix.grid;
    const actions = paintMatrix.matrix.actions || [];
    if (actions.length === 0) return;
    const aggActions = actions.filter((a) => ['bet', 'raise', 'all_in'].includes(a.family));
    const targetActions = aggActions.length > 0 ? aggActions : [actions[0]];
    const targetIds = targetActions.map((a) => a.id);
    let matched = 0;
    let total = 0;
    let tp = 0;
    let fp = 0;
    let fn = 0;
    let tn = 0;
    const cellDiffs = {};
    for (const [cls, cell] of Object.entries(grid)) {
      const totalAggFreq = +targetIds.reduce((sum, id) => sum + Number(cell.frequencies?.[id] || 0), 0).toFixed(1);
      const solverWantsAgg = totalAggFreq >= 50;
      const userPainted = Boolean(paintedCells[cls]);
      if (solverWantsAgg && userPainted) {
        matched += 1;
        tp += 1;
        cellDiffs[cls] = { status: 'tp', freq: totalAggFreq };
      } else if (!solverWantsAgg && userPainted) {
        fp += 1;
        cellDiffs[cls] = { status: 'fp', freq: totalAggFreq };
      } else if (solverWantsAgg && !userPainted) {
        fn += 1;
        cellDiffs[cls] = { status: 'fn', freq: totalAggFreq };
      } else {
        matched += 1;
        tn += 1;
        cellDiffs[cls] = { status: 'tn', freq: totalAggFreq };
      }
      total += 1;
    }
    setPaintGraded({
      accuracyPct: total > 0 ? +((matched / total) * 100).toFixed(1) : 0,
      matched,
      total,
      tp,
      fp,
      fn,
      tn,
      cellDiffs,
      targetAction: aggActions.length > 1 ? 'Bet / Raise (All Sizes)' : (targetActions[0]?.label || 'Bet'),
    });
  };

  return (
    <>
      <SEOHead
        title="Pro Spot & Range Lab"
        description="Explore Side-By-Side Node-Lock Exploit Diffs, Audited Board-Texture Aggregates, And Interactive Paint-The-Range Drills Backed By PioSOLVER 3.8.0."
        canonical="/hub/training/spot-lab"
      />
      <div className={at.shell}>
        <TrainingPageHead
          slug="training-spot-trainer"
          title="Pro Spot & Range Lab"
          note="PioSOLVER 3.8.0 Node-Lock Diffs, Texture Aggregates, And Range Painting"
        />
        <div className={at.page} data-spot-lab="true">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div className={at.segmented} role="tablist" aria-label="Spot Lab Modes">
              {[
                { id: 'nodelock', label: 'Node-Lock Exploit Diff' },
                { id: 'aggregate', label: 'Texture & Runout Aggregate' },
                { id: 'paint', label: 'Paint The Range Drill' },
                { id: 'runouts', label: '52-Card Runout Shift Matrix' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  className="sd-button"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            {activeArtifactId && (
              <Link
                href={`/hub/training/arena/cash-002?level=1&artifactId=${encodeURIComponent(activeArtifactId)}`}
                className="sd-button sd-primary"
                data-drill-spot-in-arena="true"
                style={{ textDecoration: 'none' }}
              >
                Drill This Exact Spot In Arena →
              </Link>
            )}
          </div>

          {activeTab === 'nodelock' && (
            <section className={`sd-panel ${at.panel}`} data-nodelock-diff-viewer="true">
              <h2 className={at.sectionTitle}>Equilibrium Vs Node-Locked Live &amp; Online Exploits</h2>
              <p className={at.small}>
                Select A Villain Archetype To Inspect Measured PioSOLVER 3.8.0 Strategy Shifts Against Zero-Rake Equilibrium On Identical Flops.
              </p>
              <div className={at.segmented} role="group" aria-label="Villain Archetype">
                {(nodelockData?.profiles || []).map((p) => (
                  <button
                    key={p.profileId}
                    type="button"
                    className="sd-button"
                    aria-pressed={activeProfile?.profileId === p.profileId}
                    onClick={() => {
                      setSelectedProfileId(p.profileId);
                      setSelectedSampleId('');
                      setHoveredDiffClass(null);
                    }}
                  >
                    {p.profileId.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())} ({p.nodesAnalyzed})
                  </button>
                ))}
              </div>
              {activeProfile && (
                <div style={{ display: 'grid', gap: 12 }}>
                  <p className={at.copy}>{activeProfile.summary}</p>
                  <div className={`${at.metrics} ${at.metrics3}`}>
                    <div className={`sd-metric ${at.metric}`}>
                      <span className={at.metricLabel}>Exploit Bet Freq</span>
                      <strong className={at.metricValue} data-tone="ice">{activeProfile.nodelock.betPct}%</strong>
                    </div>
                    <div className={`sd-metric ${at.metric}`}>
                      <span className={at.metricLabel}>Equilibrium Bet Freq</span>
                      <strong className={at.metricValue}>{activeProfile.equilibrium ? `${activeProfile.equilibrium.betPct}%` : 'N/A'}</strong>
                    </div>
                    <div className={`sd-metric ${at.metric}`}>
                      <span className={at.metricLabel}>Delta Vs Equilibrium</span>
                      <strong className={at.metricValue} data-tone="up">
                        {activeProfile.deltaBetPct !== null ? `${activeProfile.deltaBetPct >= 0 ? `+${activeProfile.deltaBetPct}` : activeProfile.deltaBetPct}%` : 'N/A'}
                      </strong>
                    </div>
                  </div>

                  {activeSample && (
                    <div
                      data-nodelock-delta-matrix="true"
                      style={{
                        display: 'grid',
                        gap: 8,
                        padding: 12,
                        background: 'rgba(15, 23, 42, 0.72)',
                        border: '1px solid rgba(56, 189, 248, 0.25)',
                        borderRadius: 6,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong className={at.subTitle}>
                          13x13 Equilibrium Vs Node-Lock Aggression Delta: {activeSample.board} ({activeSample.heroPosition})
                        </strong>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                          <span className={at.small} style={{ color: '#6ee7b7' }}>Green = More Bet (+)</span>
                          <span className={at.small} style={{ color: '#f87171' }}>Red = Less Bet (-)</span>
                          <button
                            type="button"
                            className="sd-button"
                            onClick={() => {
                              loadMatrixByArtifactId(activeSample.artifactId);
                              setActiveTab('paint');
                            }}
                          >
                            Paint This Node
                          </button>
                        </div>
                      </div>
                      {hoveredDiffClass && nodelockDeltaGrid[hoveredDiffClass] && (
                        <div className={at.small} style={{ color: '#e2e8f0' }}>
                          <strong>{hoveredDiffClass}</strong>: Node-Lock {nodelockDeltaGrid[hoveredDiffClass].nodelockAggPct}% Vs Equilibrium {nodelockDeltaGrid[hoveredDiffClass].equilibriumAggPct}% (Delta {nodelockDeltaGrid[hoveredDiffClass].deltaAggPct >= 0 ? `+${nodelockDeltaGrid[hoveredDiffClass].deltaAggPct}` : nodelockDeltaGrid[hoveredDiffClass].deltaAggPct}%)
                        </div>
                      )}
                      {diffMatrices.loading && (
                        <span className={at.small}>Computing Full 13x13 Solver Delta...</span>
                      )}
                      <div style={{ overflowX: 'auto' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(13, minmax(26px, 1fr))', gap: 2, minWidth: 340 }}>
                          {RANKS_DESC.flatMap((r1, i) => RANKS_DESC.map((r2, j) => {
                            const cls = i === j ? `${r1}${r2}` : i < j ? `${r1}${r2}s` : `${r2}${r1}o`;
                            const d = nodelockDeltaGrid[cls];
                            const delta = d?.deltaAggPct ?? 0;
                            const mag = Math.min(0.82, Math.max(0.18, Math.abs(delta) / 60));
                            const bg = !d
                              ? 'rgba(15, 23, 42, 0.35)'
                              : delta >= 8
                                ? `rgba(34, 197, 94, ${mag.toFixed(2)})`
                                : delta <= -8
                                  ? `rgba(239, 68, 68, ${mag.toFixed(2)})`
                                  : 'rgba(30, 41, 59, 0.78)';
                            const border = !d
                              ? '1px solid rgba(148, 163, 184, 0.12)'
                              : delta >= 8
                                ? '1px solid #22c55e'
                                : delta <= -8
                                  ? '1px solid #ef4444'
                                  : '1px solid rgba(148, 163, 184, 0.25)';
                            return (
                              <button
                                key={cls}
                                type="button"
                                onMouseEnter={() => setHoveredDiffClass(cls)}
                                onFocus={() => setHoveredDiffClass(cls)}
                                onClick={() => setHoveredDiffClass(cls)}
                                title={d ? `${cls}: Exploit ${d.nodelockAggPct}% vs Eq ${d.equilibriumAggPct}% (${delta >= 0 ? `+${delta}` : delta}%)` : `${cls}: Not In Paired Range`}
                                style={{
                                  padding: '3px 0',
                                  borderRadius: 3,
                                  fontSize: 12,
                                  fontWeight: 700,
                                  border,
                                  background: bg,
                                  color: d ? '#f8fafc' : '#64748b',
                                  cursor: d ? 'pointer' : 'default',
                                  lineHeight: 1.15,
                                }}
                              >
                                <div>{cls}</div>
                                <div style={{ fontSize: 12, opacity: 0.9 }}>
                                  {d ? (delta >= 0 ? `+${Math.round(delta)}` : `${Math.round(delta)}`) : ''}
                                </div>
                              </button>
                            );
                          }))}
                        </div>
                      </div>
                    </div>
                  )}

                  {activeProfile.samples?.map((sample) => {
                    const isSelectedSample = activeSample?.artifactId === sample.artifactId;
                    return (
                      <div
                        key={sample.artifactId}
                        className={at.listRow}
                        style={{
                          display: 'grid',
                          gap: 6,
                          borderColor: isSelectedSample ? '#38bdf8' : undefined,
                        }}
                      >
                        <div className={at.barHead} style={{ margin: 0, flexWrap: 'wrap', gap: 8 }}>
                          <strong>Board {sample.board} ({sample.heroPosition} {sample.street.toUpperCase()})</strong>
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            <span className={at.ice}>Exploit Bet {sample.nodelock.betPct}% · Check {sample.nodelock.checkPct}%</span>
                            <button
                              type="button"
                              className="sd-button"
                              aria-pressed={isSelectedSample}
                              onClick={() => {
                                setSelectedSampleId(sample.artifactId);
                                setHoveredDiffClass(null);
                              }}
                            >
                              {isSelectedSample ? 'Viewing 13x13 Diff' : 'Compare 13x13'}
                            </button>
                          </div>
                        </div>
                        {sample.topShifts?.length > 0 && (
                          <span className={at.small}>
                            Largest Hand Shifts: {sample.topShifts.slice(0, 5).map((sh) => `${sh.handClass} (${sh.deltaAggPct >= 0 ? `+${sh.deltaAggPct}` : sh.deltaAggPct}%)`).join(' · ')}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {activeTab === 'aggregate' && (
            <section className={`sd-panel ${at.panel}`} data-texture-aggregate-viewer="true">
              <h2 className={at.sectionTitle}>Audited Board-Texture &amp; Runout Aggregate Frequencies</h2>
              <div className={at.segmented} role="group" aria-label="Solver Family">
                {TEXTURE_FAMILIES.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className="sd-button"
                    aria-pressed={textureGameType === f.id}
                    onClick={() => setTextureGameType(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              {textureError && <p className={at.small}>{textureError}</p>}
              {textureData && (
                <div style={{ display: 'grid', gap: 12 }}>
                  <p className={at.small}>
                    Aggregated Across {textureData.analyzedNodes} Validated PioSOLVER 3.8.0 Nodes ({textureData.gameType}).
                  </p>
                  <div className={at.list}>
                    {(textureData.textures || []).map((t) => (
                      <div key={t.key} className={at.listRow} style={{ display: 'grid', gap: 4 }}>
                        <div className={at.barHead} style={{ margin: 0 }}>
                          <strong>{t.key} Flops ({t.spots} Nodes)</strong>
                          <span className={at.ice}>Bet {t.betPct}% · Check {t.checkPct}% · Raise {t.raisePct}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  {(textureData.runoutShifts || []).length > 0 && (
                    <div className={at.list}>
                      <h3 className={at.subTitle}>Turn &amp; River Runout Shift Impact</h3>
                      {textureData.runoutShifts.map((r) => (
                        <div key={r.key} className={at.listRow} style={{ display: 'grid', gap: 4 }}>
                          <div className={at.barHead} style={{ margin: 0 }}>
                            <strong>{r.key} Runouts ({r.spots} Nodes)</strong>
                            <span className={at.ice}>Bet {r.betPct}% · Check {r.checkPct}% · Fold {r.foldPct}%</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {activeTab === 'paint' && (
            <section className={`sd-panel ${at.panel}`} data-paint-range-drill="true">
              <h2 className={at.sectionTitle}>Paint The Range &amp; Indifferent Combos Drill</h2>
              {matrixError && <p className={at.small}>{matrixError}</p>}
              {flipNotice && <p className={at.small}>{flipNotice}</p>}
              {matrixLoading && !paintMatrix && <p className={at.small}>Loading Validated PioSOLVER 3.8.0 Matrix...</p>}
              <p className={at.small}>
                {paintMatrix?.matrix
                  ? `Board [${paintMatrix.matrix.board.join(' ')}] (${paintMatrix.matrix.heroPosition} Vs ${paintMatrix.matrix.villainPosition}, Pot ${paintMatrix.matrix.potBb}BB). Click Or Drag Across Hand Classes You Believe Belong In The Primary Aggressive Range, Then Grade Against PioSOLVER 3.8.0.`
                  : 'Loading Validated PioSOLVER 3.8.0 Matrix...'}
              </p>
              {paintMatrix?.matrix?.grid && (
                <>
                  <div
                    data-paint-range-grid="true"
                    onPointerUp={() => { dragBrushRef.current.active = false; }}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(13, minmax(0, 1fr))',
                      gap: 2,
                      userSelect: 'none',
                      touchAction: 'none',
                    }}
                  >
                    {RANKS_DESC.flatMap((r1, i) => RANKS_DESC.map((r2, j) => {
                      const cls = i === j ? `${r1}${r2}` : i < j ? `${r1}${r2}s` : `${r2}${r1}o`;
                      const inRange = Boolean(paintMatrix.matrix.grid[cls]);
                      const painted = Boolean(paintedCells[cls]);
                      const diff = paintGraded?.cellDiffs?.[cls] || null;
                      let cellBorder = painted ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.1)';
                      let cellBg = painted ? 'rgba(14, 165, 233, 0.72)' : inRange ? 'rgba(15, 23, 42, 0.8)' : 'rgba(15, 23, 42, 0.25)';
                      let badgeText = '';
                      let badgeColor = '#e2e8f0';
                      if (diff) {
                        if (diff.status === 'tp') {
                          cellBorder = '2px solid #22c55e';
                          cellBg = 'rgba(34, 197, 94, 0.36)';
                          badgeText = 'TP';
                          badgeColor = '#6ee7b7';
                        } else if (diff.status === 'fp') {
                          cellBorder = '2px solid #ef4444';
                          cellBg = 'rgba(239, 68, 68, 0.44)';
                          badgeText = 'FP';
                          badgeColor = '#f87171';
                        } else if (diff.status === 'fn') {
                          cellBorder = '2px dashed #38bdf8';
                          cellBg = 'rgba(56, 189, 248, 0.16)';
                          badgeText = 'FN';
                          badgeColor = '#38bdf8';
                        } else {
                          cellBorder = '1px solid rgba(148, 163, 184, 0.18)';
                          cellBg = 'rgba(15, 23, 42, 0.75)';
                        }
                      }
                      return (
                        <button
                          key={cls}
                          type="button"
                          disabled={!inRange}
                          aria-pressed={painted}
                          data-cell-diff={diff?.status || 'ungraded'}
                          title={diff ? `${cls}: Solver ${diff.freq}% (${diff.status.toUpperCase()})` : cls}
                          onPointerDown={(e) => {
                            if (!inRange) return;
                            e.preventDefault();
                            const nextVal = !painted;
                            dragBrushRef.current = { active: true, paintValue: nextVal, pointerHandled: true };
                            setPaintGraded(null);
                            setPaintedCells((prev) => ({ ...prev, [cls]: nextVal }));
                          }}
                          onPointerEnter={() => {
                            if (!inRange || !dragBrushRef.current.active) return;
                            const nextVal = dragBrushRef.current.paintValue;
                            setPaintGraded(null);
                            setPaintedCells((prev) => (prev[cls] === nextVal ? prev : { ...prev, [cls]: nextVal }));
                          }}
                          onPointerUp={() => {
                            dragBrushRef.current.active = false;
                          }}
                          onClick={() => {
                            if (!inRange) return;
                            if (dragBrushRef.current.pointerHandled) {
                              dragBrushRef.current.pointerHandled = false;
                              return;
                            }
                            setPaintGraded(null);
                            setPaintedCells((prev) => ({ ...prev, [cls]: !prev[cls] }));
                          }}
                          style={{
                            padding: '5px 0',
                            borderRadius: 3,
                            fontSize: 12,
                            fontWeight: 700,
                            border: cellBorder,
                            background: cellBg,
                            color: inRange ? '#f8fafc' : '#475569',
                            cursor: inRange ? 'pointer' : 'default',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            lineHeight: 1.15,
                          }}
                        >
                          <span>{cls}</span>
                          {badgeText && (
                            <span style={{ fontSize: 12, fontWeight: 800, color: badgeColor }}>{badgeText}</span>
                          )}
                        </button>
                      );
                    }))}
                  </div>
                  {paintGraded && (
                    <div
                      data-paint-diff-legend="true"
                      style={{
                        display: 'flex',
                        gap: 12,
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        padding: '8px 12px',
                        borderRadius: 6,
                        background: 'rgba(15, 23, 42, 0.72)',
                        border: '1px solid rgba(56, 189, 248, 0.25)',
                        fontSize: 12,
                      }}
                    >
                      <span style={{ color: '#6ee7b7', fontWeight: 700 }}>■ TP Hit ({paintGraded.tp})</span>
                      <span style={{ color: '#f87171', fontWeight: 700 }}>■ FP Over-Bet ({paintGraded.fp})</span>
                      <span style={{ color: '#38bdf8', fontWeight: 700 }}>□ FN Missed Bet ({paintGraded.fn})</span>
                      <span style={{ color: '#94a3b8' }}>■ TN Correct Check ({paintGraded.tn})</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button type="button" className="sd-button sd-primary" onClick={handleGradePaint}>
                      Grade Painted Range Against PioSOLVER 3.8.0
                    </button>
                    <button type="button" className="sd-button" onClick={() => { setPaintedCells({}); setPaintGraded(null); }}>
                      Clear Grid
                    </button>
                    <button type="button" className="sd-button" disabled={flipBusy} onClick={handleFlipSeat} data-flip-seat-button="true">
                      {flipBusy ? 'Flipping Seat...' : 'Flip Seat (Play As Villain)'}
                    </button>
                    {paintMatrix?.artifactId && (
                      <Link
                        href={`/hub/training/arena/cash-002?level=1&artifactId=${encodeURIComponent(paintMatrix.artifactId)}`}
                        className="sd-button"
                        style={{ textDecoration: 'none' }}
                      >
                        Drill This Spot In Arena →
                      </Link>
                    )}
                    {paintGraded && (
                      <strong className={at.ice}>
                        Range Construction Accuracy: {paintGraded.accuracyPct}% ({paintGraded.matched}/{paintGraded.total} Classes For {paintGraded.targetAction})
                      </strong>
                    )}
                  </div>
                  {indifferentCombos.length > 0 && (
                    <div className={at.listRow} style={{ display: 'grid', gap: 4 }}>
                      <strong className={at.subTitle}>Solver Indifferent Threshold Combos (35% To 65% Mixed)</strong>
                      <span className={at.small}>
                        {indifferentCombos.map((c) => `${c.handClass} (${c.freq}% · EV ${c.evBb >= 0 ? `+${c.evBb}` : c.evBb} BB)`).join(' · ')}
                      </span>
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {activeTab === 'runouts' && (
            <section className={`sd-panel ${at.panel}`} data-runout-shift-matrix="true">
              <h2 className={at.sectionTitle}>52-Card Turn &amp; River Runout Shift Matrix</h2>
              <p className={at.small}>
                Inspect How PioSOLVER 3.8.0 Shifts Aggression Frequencies Across All 49 Remaining Turn Cards Grouped By Strategic Runout Class. Click Any Card To Load Its Solved Node In The Range Matrix.
              </p>
              {runoutData?.availableFlops?.length > 0 && (
                <div style={{ display: 'grid', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      type="search"
                      value={runoutFlopQuery}
                      onChange={(e) => setRunoutFlopQuery(e.target.value)}
                      placeholder="Filter Flops (e.g. AsKd, 7c, Qh)..."
                      aria-label="Filter Solved Flop Trees"
                      style={{
                        padding: '7px 12px',
                        borderRadius: 6,
                        border: '1px solid rgba(56, 189, 248, 0.3)',
                        background: '#0f172a',
                        color: '#e2e8f0',
                        fontSize: 13,
                        minWidth: 220,
                      }}
                    />
                    <span className={at.small}>
                      Showing {filteredAvailableFlops.length} Of {runoutData.availableFlops.length} Solved Flop Trees
                    </span>
                  </div>
                  <div
                    className={at.segmented}
                    role="group"
                    aria-label="Solved Flop Trees"
                    style={{ maxHeight: 132, overflowY: 'auto', alignContent: 'flex-start' }}
                  >
                    {filteredAvailableFlops.map((fl) => (
                      <button
                        key={fl}
                        type="button"
                        className="sd-button"
                        aria-pressed={runoutFlop === fl}
                        onClick={() => setRunoutFlop(fl)}
                      >
                        {fl.slice(0, 2)} {fl.slice(2, 4)} {fl.slice(4, 6)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {runoutData?.runoutClasses && Object.keys(runoutData.runoutClasses).length > 0 && (
                <div className={at.list}>
                  {Object.values(runoutData.runoutClasses).map((rc) => (
                    <div key={rc.runoutClass} className={at.listRow} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <div>
                        <strong>{RUNOUT_CLASS_LABELS[rc.runoutClass] || rc.runoutClass}</strong>{' '}
                        <span className={at.small}>({countLabel(rc.nodes, 'Node')} · Sample {rc.sampleCard})</span>
                      </div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <span className={at.ice}>Bet {rc.avgBetPct}% · Check {rc.avgCheckPct}%</span>
                        <button
                          type="button"
                          className="sd-button"
                          onClick={() => {
                            loadMatrixByArtifactId(rc.sampleArtifactId);
                            setActiveTab('paint');
                          }}
                        >
                          Inspect Matrix
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {Array.isArray(runoutData?.cards) && runoutData.cards.length > 0 && (
                <div data-runout-13x4-heatmap="true" style={{ display: 'grid', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <strong className={at.subTitle}>13-Rank By 4-Suit Runout Heatmap</strong>
                    <div style={{ display: 'flex', gap: 10, fontSize: 12 }}>
                      <span style={{ color: '#38bdf8' }}>■ High Bet (55%+)</span>
                      <span style={{ color: '#94a3b8' }}>■ Mixed (36-54%)</span>
                      <span style={{ color: '#6ee7b7' }}>■ Check-Heavy (0-35%)</span>
                    </div>
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '44px repeat(13, minmax(40px, 1fr))', gap: 4, minWidth: 600, alignItems: 'center' }}>
                      <div style={{ fontSize: 12, color: '#94a3b8', fontWeight: 700, textAlign: 'center' }}>Suit</div>
                      {RANKS_DESC.map((rank) => (
                        <div key={rank} style={{ fontSize: 12, color: '#e2e8f0', fontWeight: 800, textAlign: 'center' }}>{rank}</div>
                      ))}
                      {SUITS_META.map((suit) => (
                        <React.Fragment key={suit.code}>
                          <div style={{ fontSize: 16, fontWeight: 800, color: suit.color, textAlign: 'center' }} aria-label={suit.label}>
                            {suit.symbol}
                          </div>
                          {RANKS_DESC.map((rank) => {
                            const cardKey = `${rank}${suit.code}`;
                            const isDead = runoutCardLookup.dead.has(cardKey);
                            const c = runoutCardLookup.byCard.get(cardKey);
                            if (isDead) {
                              return (
                                <div
                                  key={cardKey}
                                  style={{
                                    background: 'rgba(15, 23, 42, 0.45)',
                                    border: '1px dashed rgba(148, 163, 184, 0.28)',
                                    borderRadius: 5,
                                    padding: '6px 2px',
                                    textAlign: 'center',
                                    color: '#64748b',
                                    fontSize: 12,
                                    fontWeight: 700,
                                  }}
                                >
                                  <div>{rank}{suit.symbol}</div>
                                  <div style={{ fontSize: 12 }}>FLOP</div>
                                </div>
                              );
                            }
                            const bet = c?.avgBetPct !== null && c?.avgBetPct !== undefined ? Number(c.avgBetPct) : null;
                            const bg = bet === null
                              ? 'rgba(15, 23, 42, 0.5)'
                              : bet >= 55
                                ? 'rgba(14, 165, 233, 0.44)'
                                : bet <= 35
                                  ? 'rgba(34, 197, 94, 0.36)'
                                  : 'rgba(30, 41, 59, 0.88)';
                            return (
                              <button
                                key={cardKey}
                                type="button"
                                disabled={!c?.sampleArtifactId}
                                onClick={() => {
                                  if (c?.sampleArtifactId) {
                                    loadMatrixByArtifactId(c.sampleArtifactId);
                                    setActiveTab('paint');
                                  }
                                }}
                                title={c ? `${rank}${suit.symbol}: Bet ${c.avgBetPct ?? '--'}%` : `${rank}${suit.symbol}: Unsolved`}
                                style={{
                                  background: bg,
                                  border: c?.isExactSolvedCard ? '2px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.28)',
                                  borderRadius: 5,
                                  padding: '5px 2px',
                                  color: '#f8fafc',
                                  fontSize: 12,
                                  cursor: c?.sampleArtifactId ? 'pointer' : 'default',
                                  textAlign: 'center',
                                }}
                              >
                                <div style={{ fontWeight: 800, color: suit.color }}>{rank}{suit.symbol}</div>
                                <div style={{ fontSize: 12, color: '#e2e8f0' }}>{bet !== null ? `${Math.round(bet)}%` : '--'}</div>
                              </button>
                            );
                          })}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
      <HubPageSummary page="training-spot-lab" />
    </>
  );
}
