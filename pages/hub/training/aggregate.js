/**
 * Aggregate Reports - Live V31 Texture & Runout Aggregate Explorer.
 *
 * Wired directly to provenance-complete PioSOLVER 3.8.0 V31 aggregates via
 * GET /api/training/texture-aggregate?gameType=... across Cash, MTT EV,
 * MTT ICM, Spin, Raked Cash, and Live Straddle datasets.
 * TRAIN-AGGREGATE-A11Y-1 remains enforced: navigation controls carry visible
 * labels and currentColor SVG icons.
 */
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { authedFetch } from '../../../src/lib/authUtils';
import s from '../../../src/styles/training/sessions-coaching.module.css';

function ShieldIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M12 3 20 6v5c0 5.2-3.2 8.4-8 10-4.8-1.6-8-4.8-8-10V6l8-3Z" />
      <path d="m8.8 12 2 2 4.5-4.5" />
    </svg>
  );
}

function BackArrowIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M19 12H5" />
      <path d="m12 19-7-7 7-7" />
    </svg>
  );
}

export const AGGREGATE_SURFACE_ICONS = Object.freeze({
  ShieldIcon,
  BackArrowIcon,
});

const DATASETS = [
  { id: 'gto_v31_training_cash', label: 'Cash 6-Max 100BB', gameId: 'cash-002' },
  { id: 'gto_v31_training_mtt', label: 'MTT ChipEV', gameId: 'mtt-001' },
  { id: 'gto_v31_training_mtt_icm', label: 'MTT ICM', gameId: 'mtt-001' },
  { id: 'gto_v31_training_spin', label: '3-Max Spin', gameId: 'spins-001' },
  { id: 'gto_v31_training_cash_raked', label: 'Raked Cash', gameId: 'cash-002' },
  { id: 'gto_v31_training_cash_live', label: 'Live Straddle', gameId: 'cash-002' },
];

export default function AggregateReports() {
  useTrainingBus('aggregate-reports');

  const [gameType, setGameType] = useState(DATASETS[0].id);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [sortBy, setSortBy] = useState('betPct');
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setErrorMsg('');
    authedFetch(`/api/training/texture-aggregate?gameType=${encodeURIComponent(gameType)}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((json) => {
        if (controller.signal.aborted) return;
        if (json?.success) {
          setData(json);
        } else {
          setData(null);
          setErrorMsg(json?.error || 'Unable To Load Audited Texture Aggregates For This Dataset.');
        }
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === 'AbortError') return;
        setData(null);
        setErrorMsg('Audited Texture Aggregate Service Is Temporarily Unavailable.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [gameType, retryNonce]);

  const activeDataset = useMemo(
    () => DATASETS.find((d) => d.id === gameType) || DATASETS[0],
    [gameType],
  );

  const sortedTextures = useMemo(() => {
    const list = Array.isArray(data?.textures) ? [...data.textures] : [];
    return list.sort((a, b) => Number(b[sortBy] || 0) - Number(a[sortBy] || 0));
  }, [data?.textures, sortBy]);

  const totals = useMemo(() => {
    const list = Array.isArray(data?.textures) ? data.textures : [];
    if (list.length === 0) return null;
    const totalSpots = list.reduce((sum, row) => sum + Number(row.spots || 0), 0);
    if (totalSpots <= 0) return null;
    const weighted = (key) => +(list.reduce((sum, row) => sum + Number(row[key] || 0) * Number(row.spots || 0), 0) / totalSpots).toFixed(1);
    return {
      spots: totalSpots,
      betPct: weighted('betPct'),
      checkPct: weighted('checkPct'),
      raisePct: weighted('raisePct'),
    };
  }, [data?.textures]);

  return (
    <>
      <SEOHead
        title="Texture & Runout Aggregate Explorer"
        description="Explore Live Audited PioSOLVER 3.8.0 V31 Board-Texture And Turn/River Runout Aggregate Frequencies Across Cash, MTT EV, MTT ICM, Spin, Raked Cash, And Live Straddle Cohorts."
        canonical="/hub/training/aggregate"
      />

      <main
        className="aggregate-boundary"
        data-aggregate-explorer="true"
        style={{ minHeight: '100dvh', width: '100%', maxWidth: '100vw', overflowX: 'clip', background: '#040d18', color: '#f2f7ff' }}
      >
        <TrainingPageHead
          slug="training-aggregate"
          title="V31 Texture & Runout Aggregate Explorer"
          note="Live Audited PioSOLVER 3.8.0 Frequencies Across 6 Solver Cohorts"
        />

        <div className={s.page}>
          <section className={`sd-panel ${s.panel}`} aria-labelledby="aggregate-title">
            <div className={s.panelHead}>
              <span className={s.tag}>
                <ShieldIcon />
                PioSOLVER 3.8.0 Verified
              </span>
              <p className={s.eyebrow}>Canonical Row Identity · Complete Solver Lineage · Documented Weighting</p>
            </div>
            <h2 id="aggregate-title" className={s.sectionTitle}>Board-Texture &amp; Runout Aggregate Frequencies</h2>
            <p className={s.copy}>
              Select A Verified V31 Solver Cohort Below To Inspect Exact Flop C-Bet, Check, Raise, And Turn/River Runout Shift Frequencies Aggregated Across Provenance-Complete Nodes.
            </p>

            <div
              role="group"
              aria-label="V31 Solver Datasets"
              style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}
            >
              {DATASETS.map((ds) => (
                <button
                  key={ds.id}
                  type="button"
                  className={gameType === ds.id ? 'sd-button sd-primary' : 'sd-button'}
                  aria-pressed={gameType === ds.id}
                  onClick={() => setGameType(ds.id)}
                >
                  {ds.label}
                </button>
              ))}
            </div>
          </section>

          {loading ? (
            <section className={`sd-panel ${s.panel}`} aria-live="polite">
              <p className={s.copy}>Loading Audited {activeDataset.label} Aggregate Frequencies...</p>
            </section>
          ) : errorMsg ? (
            <section className={`sd-panel ${s.panel}`} role="alert">
              <p className={s.copy} style={{ color: '#f87171', marginBottom: 12 }}>{errorMsg}</p>
              <button
                type="button"
                className="sd-button sd-primary"
                style={{ minHeight: 44 }}
                onClick={() => setRetryNonce((n) => n + 1)}
              >
                Retry
              </button>
            </section>
          ) : (
            <>
              <section className={`sd-panel ${s.panel}`} aria-label="Cohort Summary Metrics">
                <div className={s.cardGrid}>
                  <article className={`sd-metric ${s.card}`}>
                    <span className={s.eyebrow}>Analyzed V31 Nodes</span>
                    <strong className={s.subTitle} style={{ color: '#38bdf8', fontSize: 22 }}>
                      {data?.analyzedNodes ?? 0}
                    </strong>
                    <p className={s.copy}>{activeDataset.label} ({data?.solverVersion || 'PioSOLVER 3.8.0'})</p>
                  </article>
                  <article className={`sd-metric ${s.card}`}>
                    <span className={s.eyebrow}>Weighted Flop Bet Freq</span>
                    <strong className={s.subTitle} style={{ color: '#6ee7b7', fontSize: 22 }}>
                      {totals ? `${totals.betPct}%` : '--'}
                    </strong>
                    <p className={s.copy}>Across {totals?.spots ?? 0} Flop Nodes</p>
                  </article>
                  <article className={`sd-metric ${s.card}`}>
                    <span className={s.eyebrow}>Weighted Flop Check Freq</span>
                    <strong className={s.subTitle} style={{ color: '#e2e8f0', fontSize: 22 }}>
                      {totals ? `${totals.checkPct}%` : '--'}
                    </strong>
                    <p className={s.copy}>Raise {totals ? `${totals.raisePct}%` : '--'}</p>
                  </article>
                </div>
              </section>

              <section className={`sd-panel ${s.panel}`} aria-labelledby="texture-table-heading" data-aggregate-texture-table="true">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
                  <h2 id="texture-table-heading" className={s.sectionTitle} style={{ margin: 0 }}>
                    Flop Texture Breakdown
                  </h2>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span style={{ fontSize: 12, color: '#94a3b8' }}>Sort By:</span>
                    {[
                      { id: 'betPct', label: 'Bet %' },
                      { id: 'checkPct', label: 'Check %' },
                      { id: 'spots', label: 'Node Count' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className="sd-button"
                        aria-pressed={sortBy === opt.id}
                        onClick={() => setSortBy(opt.id)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {sortedTextures.length === 0 ? (
                  <p className={s.copy}>No Audited Flop Texture Buckets Were Returned For This Cohort.</p>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.25)', color: '#94a3b8', textAlign: 'left' }}>
                          <th style={{ padding: '10px 8px' }}>Board Texture</th>
                          <th style={{ padding: '10px 8px' }}>Nodes</th>
                          <th style={{ padding: '10px 8px' }}>Bet %</th>
                          <th style={{ padding: '10px 8px' }}>Check %</th>
                          <th style={{ padding: '10px 8px' }}>Raise %</th>
                          <th style={{ padding: '10px 8px' }}>Frequency Split</th>
                          <th style={{ padding: '10px 8px' }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sortedTextures.map((row) => {
                          const spotLabHref = row.sampleArtifactId
                            ? `/hub/training/spot-lab?artifactId=${encodeURIComponent(row.sampleArtifactId)}`
                            : '/hub/training/spot-lab?tab=aggregate';
                          const arenaHref = row.sampleArtifactId
                            ? `/hub/training/arena/${activeDataset.gameId}?level=1&artifactId=${encodeURIComponent(row.sampleArtifactId)}`
                            : `/hub/training/arena/${activeDataset.gameId}?level=1&source=aggregate`;
                          const betW = Math.max(0, Math.min(100, Number(row.betPct || 0)));
                          const checkW = Math.max(0, Math.min(100 - betW, Number(row.checkPct || 0)));
                          const raiseW = Math.max(0, Math.min(100 - betW - checkW, Number(row.raisePct || 0)));
                          return (
                            <tr key={row.key} style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.14)' }}>
                              <td style={{ padding: '10px 8px', fontWeight: 700, color: '#e2e8f0' }}>{row.key}</td>
                              <td style={{ padding: '10px 8px', color: '#94a3b8' }}>{row.spots}</td>
                              <td style={{ padding: '10px 8px', color: '#38bdf8', fontWeight: 700 }}>{row.betPct}%</td>
                              <td style={{ padding: '10px 8px', color: '#6ee7b7', fontWeight: 700 }}>{row.checkPct}%</td>
                              <td style={{ padding: '10px 8px', color: '#f87171', fontWeight: 700 }}>{row.raisePct}%</td>
                              <td style={{ padding: '10px 8px', minWidth: 140 }}>
                                <div
                                  aria-label={`Bet ${row.betPct}%, Check ${row.checkPct}%, Raise ${row.raisePct}%`}
                                  style={{ display: 'flex', height: 8, width: '100%', background: '#0f172a', borderRadius: 4, overflow: 'hidden' }}
                                >
                                  <div style={{ width: `${betW}%`, background: '#0ea5e9' }} />
                                  <div style={{ width: `${checkW}%`, background: '#22c55e' }} />
                                  <div style={{ width: `${raiseW}%`, background: '#ef4444' }} />
                                </div>
                              </td>
                              <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                  <Link href={spotLabHref} className="sd-button" style={{ textDecoration: 'none', padding: '4px 10px', fontSize: 12 }}>
                                    Spot Lab →
                                  </Link>
                                  <Link href={arenaHref} className="sd-button sd-primary" style={{ textDecoration: 'none', padding: '4px 10px', fontSize: 12 }}>
                                    Drill →
                                  </Link>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {Array.isArray(data?.runoutShifts) && data.runoutShifts.length > 0 && (
                <section className={`sd-panel ${s.panel}`} aria-labelledby="runout-shifts-heading" data-aggregate-runout-shifts="true">
                  <h2 id="runout-shifts-heading" className={s.sectionTitle}>Turn &amp; River Runout Shift Aggregates</h2>
                  <div className={s.cardGrid}>
                    {data.runoutShifts.map((r) => (
                      <article key={r.key} className={`sd-metric ${s.card}`}>
                        <span className={s.eyebrow}>{r.spots} Nodes</span>
                        <strong className={s.subTitle}>{r.key}</strong>
                        <p className={s.copy} style={{ color: '#38bdf8' }}>
                          Bet {r.betPct}% · Check {r.checkPct}% · Fold {r.foldPct}%
                        </p>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {Array.isArray(data?.runoutRanks) && data.runoutRanks.length > 0 && (
                <section className={`sd-panel ${s.panel}`} aria-labelledby="runout-ranks-heading">
                  <h2 id="runout-ranks-heading" className={s.sectionTitle}>Runout Rank Aggression Curve (A To 2)</h2>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(78px, 1fr))', gap: 8 }}>
                    {data.runoutRanks.map((rk) => (
                      <div
                        key={rk.key}
                        style={{
                          padding: '8px 6px',
                          borderRadius: 6,
                          background: rk.betPct >= 50 ? 'rgba(14, 165, 233, 0.25)' : 'rgba(15, 23, 42, 0.8)',
                          border: '1px solid rgba(56, 189, 248, 0.28)',
                          textAlign: 'center',
                        }}
                      >
                        <div style={{ fontSize: 16, fontWeight: 800, color: '#e2e8f0' }}>{rk.key}</div>
                        <div style={{ fontSize: 12, color: '#38bdf8', fontWeight: 700 }}>Bet {rk.betPct}%</div>
                        <div style={{ fontSize: 12, color: '#94a3b8' }}>{rk.spots} Nodes</div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          <nav className={`sd-panel ${s.panel}`} aria-label="Aggregate Explorer Navigation">
            <div className={s.actions} style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <Link className={`sd-button sd-primary ${s.button} ${s.primary}`} href="/hub/training/spot-lab?tab=aggregate" style={{ textDecoration: 'none' }}>
                Open Full Spot &amp; Range Lab →
              </Link>
              <Link className={`sd-button ${s.button}`} href="/hub/training/solutions" style={{ textDecoration: 'none' }}>
                Browse Audited Solutions
              </Link>
              <Link className={`sd-button ${s.button}`} data-training-destination="true" href="/hub/training/reports" style={{ textDecoration: 'none' }}>
                View My Training Reports
              </Link>
              <Link className={`sd-button ${s.button}`} href="/hub/training" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <BackArrowIcon />
                Return To Training Hub
              </Link>
            </div>
          </nav>
        </div>
      </main>
      <HubPageSummary page="training-spot-lab" />
    </>
  );
}

AggregateReports.displayName = 'AggregateReports';
