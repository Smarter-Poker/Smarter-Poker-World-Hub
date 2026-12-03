/**
 * PRO SPOT & RANGE LAB
 * Route: /hub/training/spot-lab
 * Combines 3 solver-exact study engines backed directly by `public.solved_spots_gold`:
 *   1. Side-by-Side Equilibrium Vs Node-Locked Exploit Diff Viewer (/api/training/nodelock-diff)
 *   2. Audited Board-Texture & Runout Aggregate Explorer (/api/training/texture-aggregate)
 *   3. Interactive "Paint The Range" & "Find The Indifferent Combo" Drill (/api/training/node-range-matrix)
 */
import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useRouter } from 'next/router';
import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import { authedFetch } from '../../../src/lib/authUtils';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import at from '../../../src/styles/training/analysis-tools.module.css';

const RANKS_DESC = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];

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
  const [textureGameType, setTextureGameType] = useState('gto_v31_training_cash');
  const [textureData, setTextureData] = useState(null);
  const [paintMatrix, setPaintMatrix] = useState(null);
  const [paintedCells, setPaintedCells] = useState({});
  const [paintGraded, setPaintGraded] = useState(null);
  const [runoutFlop, setRunoutFlop] = useState('');
  const [runoutData, setRunoutData] = useState(null);
  const [flipBusy, setFlipBusy] = useState(false);
  const [flipNotice, setFlipNotice] = useState('');
  const [matrixLoading, setMatrixLoading] = useState(false);
  const [matrixError, setMatrixError] = useState('');
  const [textureError, setTextureError] = useState('');
  const matrixAbortRef = useRef(null);
  const matrixReqIdRef = useRef(0);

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
    for (const [cls, cell] of Object.entries(grid)) {
      const totalAggFreq = targetIds.reduce((sum, id) => sum + Number(cell.frequencies?.[id] || 0), 0);
      const solverWantsAgg = totalAggFreq >= 50;
      const userPainted = Boolean(paintedCells[cls]);
      if (solverWantsAgg === userPainted) matched += 1;
      total += 1;
    }
    setPaintGraded({
      accuracyPct: total > 0 ? +((matched / total) * 100).toFixed(1) : 0,
      matched,
      total,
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
                    onClick={() => setSelectedProfileId(p.profileId)}
                  >
                    {p.profileId.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())} ({p.nodesAnalyzed})
                  </button>
                ))}
              </div>
              {activeProfile && (
                <div style={{ display: 'grid', gap: 10 }}>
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
                  {activeProfile.samples?.map((sample) => (
                    <div key={sample.artifactId} className={at.listRow} style={{ display: 'grid', gap: 4 }}>
                      <div className={at.barHead} style={{ margin: 0 }}>
                        <strong>Board {sample.board} ({sample.heroPosition} {sample.street.toUpperCase()})</strong>
                        <span className={at.ice}>Exploit Bet {sample.nodelock.betPct}% · Check {sample.nodelock.checkPct}%</span>
                      </div>
                      {sample.topShifts?.length > 0 && (
                        <span className={at.small}>
                          Largest Hand Shifts: {sample.topShifts.slice(0, 5).map((sh) => `${sh.handClass} (${sh.deltaAggPct >= 0 ? `+${sh.deltaAggPct}` : sh.deltaAggPct}%)`).join(' · ')}
                        </span>
                      )}
                    </div>
                  ))}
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
                  ? `Board [${paintMatrix.matrix.board.join(' ')}] (${paintMatrix.matrix.heroPosition} Vs ${paintMatrix.matrix.villainPosition}, Pot ${paintMatrix.matrix.potBb}BB). Click Hand Classes You Believe Belong In The Primary Aggressive Range, Then Grade Against PioSOLVER 3.8.0.`
                  : 'Loading Validated PioSOLVER 3.8.0 Matrix...'}
              </p>
              {paintMatrix?.matrix?.grid && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(13, minmax(0, 1fr))', gap: 2 }}>
                    {RANKS_DESC.flatMap((r1, i) => RANKS_DESC.map((r2, j) => {
                      const cls = i === j ? `${r1}${r2}` : i < j ? `${r1}${r2}s` : `${r2}${r1}o`;
                      const inRange = Boolean(paintMatrix.matrix.grid[cls]);
                      const painted = Boolean(paintedCells[cls]);
                      return (
                        <button
                          key={cls}
                          type="button"
                          disabled={!inRange}
                          onClick={() => setPaintedCells((prev) => ({ ...prev, [cls]: !prev[cls] }))}
                          style={{
                            padding: '5px 0',
                            borderRadius: 3,
                            fontSize: 12,
                            fontWeight: 700,
                            border: painted ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.1)',
                            background: painted ? 'rgba(239, 68, 68, 0.78)' : inRange ? 'rgba(15, 23, 42, 0.8)' : 'rgba(15, 23, 42, 0.25)',
                            color: inRange ? '#f8fafc' : '#475569',
                            cursor: inRange ? 'pointer' : 'default',
                          }}
                        >
                          {cls}
                        </button>
                      );
                    }))}
                  </div>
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
                <div className={at.segmented} role="group" aria-label="Solved Flop Trees">
                  {runoutData.availableFlops.slice(0, 8).map((fl) => (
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
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(74px, 1fr))', gap: 6 }}>
                  {runoutData.cards.map((c) => {
                    const bet = Number(c.avgBetPct ?? 50);
                    const bg = bet >= 55
                      ? 'rgba(14, 165, 233, 0.42)'
                      : bet <= 35
                        ? 'rgba(34, 197, 94, 0.35)'
                        : 'rgba(30, 41, 59, 0.85)';
                    return (
                      <button
                        key={c.card}
                        type="button"
                        disabled={!c.sampleArtifactId}
                        onClick={() => {
                          if (c.sampleArtifactId) {
                            loadMatrixByArtifactId(c.sampleArtifactId);
                            setActiveTab('paint');
                          }
                        }}
                        style={{
                          background: bg,
                          border: c.isExactSolvedCard ? '2px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.28)',
                          borderRadius: 6,
                          padding: '6px 4px',
                          color: '#f8fafc',
                          fontSize: 12,
                          cursor: c.sampleArtifactId ? 'pointer' : 'default',
                          textAlign: 'center',
                        }}
                      >
                        <div style={{ fontWeight: 700 }}>{c.card}</div>
                        <div style={{ fontSize: 12, color: '#cbd5e1' }}>{c.avgBetPct !== null ? `${Math.round(c.avgBetPct)}%` : '--'}</div>
                      </button>
                    );
                  })}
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
