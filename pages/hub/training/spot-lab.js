/**
 * PRO SPOT & RANGE LAB
 * Route: /hub/training/spot-lab
 * Combines 3 solver-exact study engines backed directly by `public.solved_spots_gold`:
 *   1. Side-by-Side Equilibrium Vs Node-Locked Exploit Diff Viewer (/api/training/nodelock-diff)
 *   2. Audited Board-Texture & Runout Aggregate Explorer (/api/training/texture-aggregate)
 *   3. Interactive "Paint The Range" & "Find The Indifferent Combo" Drill (/api/training/node-range-matrix)
 */
import React, { useEffect, useState, useMemo } from 'react';
import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import { authedFetch } from '../../../src/lib/authUtils';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import at from '../../../src/styles/training/analysis-tools.module.css';

const RANKS_DESC = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];

const TEXTURE_FAMILIES = [
  { id: 'gto_v31_training_cash', label: '6-Max 100BB Cash' },
  { id: 'gto_v31_training_cash_raked', label: 'Raked Cash Tiers' },
  { id: 'gto_v31_training_cash_live', label: 'Live Casino 200BB' },
  { id: 'gto_v31_training_mtt', label: 'MTT Squeeze & ICM' },
  { id: 'gto_v31_training_spin', label: '3-Max Spins' },
  { id: 'gto_v31_training_multistreet', label: 'Multi-Street Chains' },
];

export default function SpotLabPage() {
  useTrainingBus('spot-lab');
  const [activeTab, setActiveTab] = useState('nodelock');
  const [nodelockData, setNodelockData] = useState(null);
  const [selectedProfileId, setSelectedProfileId] = useState(null);
  const [textureGameType, setTextureGameType] = useState('gto_v31_training_cash');
  const [textureData, setTextureData] = useState(null);
  const [paintMatrix, setPaintMatrix] = useState(null);
  const [paintedCells, setPaintedCells] = useState({});
  const [paintGraded, setPaintGraded] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    authedFetch('/api/training/nodelock-diff', { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json?.success) {
          setNodelockData(json);
          if (json.profiles?.[0]) setSelectedProfileId(json.profiles[0].profileId);
          const firstArt = json.profiles?.[0]?.samples?.[0]?.eqArtifactId || json.profiles?.[0]?.samples?.[0]?.artifactId;
          if (firstArt) {
            authedFetch(`/api/training/node-range-matrix?artifactId=${encodeURIComponent(firstArt)}`)
              .then((mr) => (mr.ok ? mr.json() : null))
              .then((mJson) => { if (mJson?.success && mJson.matrix) setPaintMatrix(mJson); })
              .catch(() => {});
          }
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    authedFetch(`/api/training/texture-aggregate?gameType=${encodeURIComponent(textureGameType)}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => { if (json?.success) setTextureData(json); })
      .catch(() => {});
    return () => controller.abort();
  }, [textureGameType]);

  const activeProfile = useMemo(() => {
    if (!nodelockData?.profiles?.length) return null;
    return nodelockData.profiles.find((p) => p.profileId === selectedProfileId) || nodelockData.profiles[0];
  }, [nodelockData, selectedProfileId]);

  const indifferentCombos = useMemo(() => {
    if (!paintMatrix?.matrix?.grid) return [];
    const actions = paintMatrix.matrix.actions || [];
    const primaryAgg = actions.find((a) => ['bet', 'raise', 'all_in', 'call'].includes(a.family));
    if (!primaryAgg) return [];
    return Object.entries(paintMatrix.matrix.grid)
      .map(([cls, cell]) => ({
        handClass: cls,
        freq: Number(cell.frequencies?.[primaryAgg.id] || 0),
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
    const aggAction = actions.find((a) => ['bet', 'raise', 'all_in'].includes(a.family)) || actions[0];
    let matched = 0;
    let total = 0;
    for (const [cls, cell] of Object.entries(grid)) {
      const solverWantsAgg = Number(cell.frequencies?.[aggAction.id] || 0) >= 50;
      const userPainted = Boolean(paintedCells[cls]);
      if (solverWantsAgg === userPainted) matched += 1;
      total += 1;
    }
    setPaintGraded({
      accuracyPct: total > 0 ? +((matched / total) * 100).toFixed(1) : 0,
      matched,
      total,
      targetAction: aggAction?.label || 'Bet',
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
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                className="sd-button"
                aria-selected={activeTab === tab.id}
                aria-pressed={activeTab === tab.id}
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
        </div>
      </div>
      <HubPageSummary page="training-spot-lab" />
    </>
  );
}
