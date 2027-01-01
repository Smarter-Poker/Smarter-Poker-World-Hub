/**
 * BestTimeToGoWidget: observed-history intelligence for venue detail pages.
 * v2.0 includes:
 *   - Quiet Hours natural language analysis
 *   - Game-specific ETA predictions (e.g., "Usually opens Omaha Fri 6 PM")
 *   - Mini 7-day activity bar chart
 *   - Semantic confidence bar
 */
import { useState, useEffect, useMemo } from 'react';
import { eventBus, EventType } from '../../engine/EventBus';
import { PokerNearMePanelShell, PokerNearMeConsoleIcon } from './PokerNearMeConsole';

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function intensityColor(intensity) {
  if (intensity === 0) return 'rgba(255,255,255,0.03)';
  if (intensity < 20) return 'rgba(0, 212, 255, 0.12)';
  if (intensity < 40) return 'rgba(0, 212, 255, 0.25)';
  if (intensity < 60) return 'rgba(0, 212, 255, 0.45)';
  if (intensity < 80) return 'rgba(55, 133, 197, 0.55)';
  return 'rgba(55, 133, 197, 0.8)';
}

function confidenceColor(conf) {
  if (conf >= 80) return '#4a9bde';
  if (conf >= 50) return '#00D4FF';
  if (conf >= 30) return '#bfe6ff';
  return '#f87171';
}

// onAvailabilityChange (optional): the venue page lists an empty widget in its
// shared "Not Yet Available" group instead of printing a framed empty panel.
// When it is passed the widget reports true (nothing observed) or false once
// it has loaded, and renders nothing while it has nothing to show.
export default function BestTimeToGoWidget({ venueId, venueName, onAvailabilityChange }) {
  const [predictions, setPredictions] = useState(null);
  const [heatmapData, setHeatmapData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [selectedGame, setSelectedGame] = useState(null);

  useEffect(() => {
    if (!venueId) return;
    let mounted = true;

    let lastRefreshAt = 0;
    const fetchAllData = ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      lastRefreshAt = Date.now();
      const gameTypePart = selectedGame ? `&game_type=${encodeURIComponent(selectedGame)}` : '';

      Promise.all([
        fetch(`/api/poker/game-predictions?venue_id=${venueId}`).then(r => r.ok ? r.json() : null).catch(() => null),
        fetch(`/api/poker/peak-activity?venue_id=${encodeURIComponent(venueId)}&venue=${encodeURIComponent(venueName || '')}${gameTypePart}`).then(r => r.ok ? r.json() : null).catch(() => null),
        fetch(`/api/poker/venue-predictions-batch?venue_ids=${venueId}`).then(r => r.ok ? r.json() : null).catch(() => null),
      ]).then(([predData, heatData, batchData]) => {
        if (!mounted) return;
        setPredictions(predData?.success ? predData : null);
        setHeatmapData(
          heatData?.data_mode === 'observed_history' && heatData?.heatmap?.length
            ? heatData
            : null
        );
        // Merge batch data into predictions for quiet hours / game ETA
        if (batchData?.success && batchData.predictions?.[venueId]) {
          setPredictions(prev => ({
            ...(prev || {}),
            batchInsights: batchData.predictions[venueId],
          }));
        }
        setLoading(false);
      });
    };

    fetchAllData();

    // Listen for live data mutations via global bus (throttled to 5 min & silent so no spinner flash)
    const unsub = eventBus.on(EventType.DATA_MUTATED, (e) => {
      if (e?.payload?.entity === 'live_tables' && Date.now() - lastRefreshAt >= 5 * 60 * 1000) {
        fetchAllData({ silent: true });
      }
    });

    return () => {
      mounted = false;
      if (typeof unsub === 'function') unsub();
    };
  }, [venueId, venueName, selectedGame]);

  const heatmapGrid = useMemo(() => {
    // BUG FIX: `!heatmapData?.heatmap` passes for `heatmap: []` (an empty array is
    // truthy), so the loops below still built a full 7x24 grid of zero-intensity cells,
    // `hasHeatmap` became true, and the widget presented a completely dead heatmap as
    // though the venue genuinely had zero activity every hour of the week.
    // PeakActivityHeatmap.jsx gets this right with `!data?.heatmap?.length`.
    if (!heatmapData?.heatmap?.length) return [];
    const grid = [];
    for (let d = 0; d < 7; d++) {
      const row = [];
      for (let h = 0; h < 24; h++) {
        const cell = heatmapData.heatmap.find(c => c.day === d && c.hour === h);
        row.push(cell || { day: d, hour: h, avg_tables: 0, intensity: 0 });
      }
      grid.push(row);
    }
    return grid;
  }, [heatmapData]);

  const batchInsights = predictions?.batchInsights;
  const hasPredictions = predictions?.predictions?.length > 0;
  const hasHeatmap = heatmapGrid.length > 0;
  const hasBatchData = batchInsights?.has_data;
  const isEmpty = !hasPredictions && !hasHeatmap && !hasBatchData;

  useEffect(() => {
    if (!onAvailabilityChange || loading) return;
    onAvailabilityChange(isEmpty);
  }, [onAvailabilityChange, loading, isEmpty]);

  if (loading) {
    return (
      <PokerNearMePanelShell className="bttg-widget venue-console-body">
        <div className="bttg-loading">
          <div className="bttg-spinner" />
          <span>Analyzing Activity Patterns...</span>
        </div>
        <style>{STYLES}</style>
      </PokerNearMePanelShell>
    );
  }

  if (isEmpty) {
    if (onAvailabilityChange) return null;
    return (
      <PokerNearMePanelShell className="bttg-widget bttg-empty venue-console-body" role="status">
        <div className="bttg-title-row">
          <PokerNearMeConsoleIcon name="info" />
          <h3>Observed Activity Intelligence</h3>
        </div>
        <p>{predictions?.message || 'Verified Activity Patterns Are Not Available For This Venue Yet.'}</p>
        <small>Best-Time Recommendations Use Positive Observed Tables Only. Modeled Estimates Are Excluded.</small>
        <style>{STYLES}</style>
      </PokerNearMePanelShell>
    );
  }

  const activePrediction = selectedGame
    ? predictions?.predictions?.find(p => p.game_type === selectedGame)
    : predictions?.predictions?.[0];

  return (
    <PokerNearMePanelShell className="bttg-widget venue-console-body">
      {/* Header */}
      <div className="bttg-header">
        <div className="bttg-title-row">
          <PokerNearMeConsoleIcon name="info" />
          <h3>Best Time To Go</h3>
        </div>
        {(predictions?.summary?.data_quality || batchInsights?.data_quality) && (
          <span className={`bttg-quality bttg-quality-${(batchInsights?.data_quality || predictions?.summary?.data_quality || '').toLowerCase()}`}>
            {batchInsights?.data_quality || predictions?.summary?.data_quality} Observed History
          </span>
        )}
      </div>

      {/* Summary badges */}
      <div className="bttg-summary">
        {(predictions?.summary?.best_time || batchInsights?.best_time) && (
          <div className="bttg-badge bttg-badge-peak">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#4a9bde" strokeWidth="2">
              <path d="M23 6l-9.5 9.5-5-5L1 18" /><polyline points="17 6 23 6 23 12" />
            </svg>
            <div>
              <span className="bttg-badge-label">Peak Time</span>
              <span className="bttg-badge-value">{batchInsights?.best_time || predictions?.summary?.best_time}</span>
            </div>
          </div>
        )}
        {(activePrediction?.quiet_hour || batchInsights?.quiet_hours) && (
          <div className="bttg-badge bttg-badge-quiet">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#60a5fa" strokeWidth="2">
              <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
            </svg>
            <div>
              <span className="bttg-badge-label">Quiet Hours</span>
              <span className="bttg-badge-value">{batchInsights?.quiet_hours || activePrediction?.quiet_hour?.label}</span>
            </div>
          </div>
        )}
      </div>

      {/* === Mini 7-Day Activity Bar Chart === */}
      {batchInsights?.day_scores && batchInsights.day_scores.some(s => s > 0) && (
        <div className="bttg-day-chart">
          <span className="bttg-day-chart-title">Weekly Activity</span>
          <div className="bttg-day-bars">
            {batchInsights.day_scores.map((score, idx) => (
              <div key={idx} className="bttg-day-bar-col">
                <div className="bttg-day-bar-track">
                  <div
                    className="bttg-day-bar-fill"
                    style={{
                      height: `${Math.max(score, 4)}%`,
                      background: score >= 70
                        ? 'linear-gradient(180deg, #4a9bde, #3785c5)'
                        : score >= 40
                          ? 'linear-gradient(180deg, #00D4FF, #0891b2)'
                          : 'linear-gradient(180deg, rgba(255,255,255,0.25), rgba(255,255,255,0.12))',
                      boxShadow: score >= 70 ? '0 0 6px rgba(55,133,197,0.4)' : 'none',
                    }}
                  />
                </div>
                <span className="bttg-day-bar-label">{DAY_SHORT[idx]}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* === Game-Specific ETA Predictions === */}
      {batchInsights?.game_eta?.length > 0 && (
        <div className="bttg-game-eta-section">
          <span className="bttg-game-eta-title">Game-Specific Predictions</span>
          {batchInsights.game_eta.map((eta, idx) => (
            <div key={idx} className="bttg-game-eta-row">
              <span className="bttg-game-eta-chip">{eta.game}</span>
              <span className="bttg-game-eta-label">{eta.label}</span>
              <div className="bttg-confidence-bar-wrap">
                <div className="bttg-confidence-bar-track">
                  <div
                    className="bttg-confidence-bar-fill"
                    style={{
                      width: `${eta.confidence}%`,
                      background: confidenceColor(eta.confidence),
                    }}
                  />
                </div>
                <span className="bttg-confidence-pct" style={{ color: confidenceColor(eta.confidence) }}>
                  {eta.confidence}%
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Game-specific prediction tabs */}
      {hasPredictions && predictions.predictions.length > 1 && (
        <div className="bttg-game-tabs">
          {predictions.predictions.slice(0, 5).map(p => (
            <button
              key={p.game_type}
              className={`bttg-game-tab ${selectedGame === p.game_type || (!selectedGame && p === predictions.predictions[0]) ? 'active' : ''}`}
              onClick={() => setSelectedGame(p.game_type)}
            >
              {p.game_type}
            </button>
          ))}
        </div>
      )}

      {/* Active prediction detail */}
      {activePrediction && (
        <div className="bttg-prediction">
          <p className="bttg-prediction-text">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" style={{ flexShrink: 0, marginTop: 2 }}>
              <circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
            {activePrediction.prediction}
          </p>
          <div className="bttg-pred-meta">
            {activePrediction.typical_open_range && (
              <span className="bttg-pred-tag">Typical Observed Window: {activePrediction.typical_open_range}</span>
            )}
            {activePrediction.peak_days?.length > 0 && (
              <span className="bttg-pred-tag">Peak: {activePrediction.peak_days.join(', ')}</span>
            )}
            <span className="bttg-pred-tag bttg-pred-confidence">
              {activePrediction.confidence}% Confidence
            </span>
          </div>
        </div>
      )}

      {/* Mini heatmap toggle */}
      {hasHeatmap && (
        <>
          <button className="bttg-heatmap-toggle" onClick={() => setShowHeatmap(!showHeatmap)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
              <line x1="3" y1="9" x2="21" y2="9" /><line x1="3" y1="15" x2="21" y2="15" />
              <line x1="9" y1="3" x2="9" y2="21" /><line x1="15" y1="3" x2="15" y2="21" />
            </svg>
            {showHeatmap ? 'Hide' : 'Show'} Activity Heatmap
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
              style={{ transform: showHeatmap ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>

          {showHeatmap && (
            <div className="bttg-heatmap">
              {/* Mobile phase 3: each day is a 24-cell grid that wraps eight
                  hours per row, every cell labelled at 12px, instead of a
                  24-wide strip inside an overflow-x scroller. */}
              {heatmapGrid.map((row, dayIndex) => (
                <div key={dayIndex} className="bttg-hm-row">
                  <span className="bttg-hm-day">{DAY_SHORT[dayIndex]}</span>
                  <div className="bttg-hm-cells" role="list" aria-label={`${DAY_SHORT[dayIndex]} activity by hour`}>
                    {row.map((cell, hourIndex) => (
                      <div
                        key={hourIndex}
                        className="bttg-hm-cell"
                        role="listitem"
                        style={{ background: intensityColor(cell.intensity) }}
                        title={`${DAY_SHORT[dayIndex]} ${hourIndex}:00 - ${cell.avg_tables} avg tables`}
                      >
                        {hourIndex === 0 ? '12a' : hourIndex < 12 ? `${hourIndex}a` : hourIndex === 12 ? '12p' : `${hourIndex - 12}p`}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              <div className="bttg-hm-legend">
                <span>Less</span>
                {[0, 20, 40, 60, 80].map(i => (
                  <div key={i} className="bttg-hm-legend-box" style={{ background: intensityColor(i + 10) }} />
                ))}
                <span>More</span>
              </div>
            </div>
          )}
        </>
      )}

      <style>{STYLES}</style>
    </PokerNearMePanelShell>
  );
}

const STYLES = `
  .bttg-widget {
    background: #080b10;
    border: 1px solid rgba(170,184,196,0.34);
    border-radius: 3px;
    padding: 20px;
    margin: 16px 0;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.05), 0 18px 45px rgba(0,0,0,0.28);
  }
  .bttg-empty p { margin: 12px 0 5px; color: #c7d0d8; font-size: 14px; }
  .bttg-empty small { color: #718096; font-size: 12px; line-height: 1.45; }
  .bttg-loading {
    display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 20px;
  }
  .bttg-spinner {
    width: 24px; height: 24px; border: 3px solid rgba(255,255,255,0.1);
    border-top-color: #00D4FF; border-radius: 50%;
    animation: bttg-spin 0.8s linear infinite;
  }
  .bttg-loading span { color: rgba(255,255,255,0.4); font-size: 13px; }
  @keyframes bttg-spin { to { transform: rotate(360deg); } }

  .bttg-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
  .bttg-title-row { display: flex; align-items: center; gap: 8px; }
  .bttg-title-row h3 { margin: 0; font-size: 16px; font-weight: 700; color: #fff; }
  .bttg-quality {
    font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 6px; letter-spacing: 0.3px;
  }
  .bttg-quality-excellent { background: rgba(55,133,197,0.15); color: #4a9bde; border: 1px solid rgba(55,133,197,0.3); }
  .bttg-quality-good { background: rgba(59,130,246,0.15); color: #60a5fa; border: 1px solid rgba(59,130,246,0.3); }
  .bttg-quality-limited { background: rgba(159,216,255,0.15); color: #bfe6ff; border: 1px solid rgba(159,216,255,0.3); }

  .bttg-summary { display: flex; gap: 12px; margin-bottom: 16px; flex-wrap: wrap; }
  .bttg-badge {
    display: flex; align-items: center; gap: 10px; flex: 1; min-width: 140px;
    padding: 12px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.08);
    background: rgba(255,255,255,0.03);
  }
  .bttg-badge-label { display: block; font-size: 12px; color: rgba(255,255,255,0.4); letter-spacing: 0.5px; }
  .bttg-badge-value { display: block; font-size: 14px; font-weight: 700; color: #fff; margin-top: 2px; }

  /* === Mini Day Bar Chart === */
  .bttg-day-chart {
    margin-bottom: 16px; padding: 14px; border-radius: 12px;
    background: rgba(0,0,0,0.2); border: 1px solid rgba(255,255,255,0.06);
  }
  .bttg-day-chart-title {
    display: block; font-size: 12px; color: rgba(255,255,255,0.4); letter-spacing: 0.5px; margin-bottom: 10px; font-weight: 600;
  }
  .bttg-day-bars {
    display: flex; gap: 6px; align-items: flex-end; height: 60px;
  }
  .bttg-day-bar-col {
    flex: 1; display: flex; flex-direction: column; align-items: center; gap: 4px;
  }
  .bttg-day-bar-track {
    width: 100%; height: 48px; border-radius: 4px;
    background: rgba(255,255,255,0.04); display: flex; align-items: flex-end;
    overflow: hidden; position: relative;
  }
  .bttg-day-bar-fill {
    width: 100%; border-radius: 4px 4px 0 0; transition: height 0.6s ease-out;
    min-height: 2px;
  }
  .bttg-day-bar-label {
    font-size: 12px; color: rgba(255,255,255,0.4); font-weight: 500;
  }

  /* === Game-Specific ETA === */
  .bttg-game-eta-section {
    margin-bottom: 16px; padding: 14px; border-radius: 12px;
    background: rgba(0,0,0,0.2); border: 1px solid rgba(255,255,255,0.06);
  }
  .bttg-game-eta-title {
    display: block; font-size: 12px; color: rgba(255,255,255,0.4); letter-spacing: 0.5px; margin-bottom: 10px; font-weight: 600;
  }
  .bttg-game-eta-row {
    display: flex; align-items: center; gap: 8px; margin-bottom: 8px;
    padding: 8px 10px; border-radius: 8px; background: rgba(255,255,255,0.03);
    border: 1px solid rgba(255,255,255,0.05);
  }
  .bttg-game-eta-row:last-child { margin-bottom: 0; }
  .bttg-game-eta-chip {
    padding: 3px 8px; border-radius: 5px; font-size: 12px; font-weight: 700;
    background: rgba(79,156,255,0.15); color: #9fd3ff; border: 1px solid rgba(79,156,255,0.25);
    white-space: nowrap; flex-shrink: 0;
  }
  .bttg-game-eta-label {
    font-size: 13px; color: rgba(255,255,255,0.7); flex: 1; min-width: 0;
  }
  .bttg-confidence-bar-wrap {
    display: flex; align-items: center; gap: 6px; flex-shrink: 0;
  }
  .bttg-confidence-bar-track {
    width: 40px; height: 4px; border-radius: 2px; background: rgba(255,255,255,0.08);
    overflow: hidden;
  }
  .bttg-confidence-bar-fill {
    height: 100%; border-radius: 2px; transition: width 0.5s ease;
  }
  .bttg-confidence-pct {
    font-size: 12px; font-weight: 700; min-width: 30px; text-align: right;
  }

  .bttg-game-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; padding-bottom: 4px; }
  .bttg-game-tab {
    min-height: 44px; padding: 6px 14px; border-radius: 8px; font-size: 12px; font-weight: 600; touch-action: manipulation;
    background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1);
    color: rgba(255,255,255,0.6); cursor: pointer; white-space: nowrap;
    transition: all 0.2s;
  }
  .bttg-game-tab.active {
    background: rgba(0,212,255,0.12); border-color: rgba(0,212,255,0.3); color: #00D4FF;
  }

  .bttg-prediction {
    background: rgba(0,0,0,0.2); border: 1px solid rgba(255,255,255,0.06);
    border-radius: 12px; padding: 14px; margin-bottom: 12px;
  }
  .bttg-prediction-text {
    display: flex; gap: 8px; margin: 0 0 10px;
    font-size: 14px; color: rgba(255,255,255,0.8); line-height: 1.5;
  }
  .bttg-pred-meta { display: flex; gap: 6px; flex-wrap: wrap; }
  .bttg-pred-tag {
    padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 500;
    background: rgba(255,255,255,0.06); color: rgba(255,255,255,0.5);
    border: 1px solid rgba(255,255,255,0.08);
  }
  .bttg-pred-confidence { background: rgba(255,255,255,0.1); border-color: rgba(255,255,255,0.25); color: #ffffff; }

  .bttg-heatmap-toggle {
    display: flex; align-items: center; gap: 8px; width: 100%;
    padding: 10px 14px; border-radius: 10px; font-size: 13px; font-weight: 500;
    background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08);
    color: rgba(255,255,255,0.6); cursor: pointer; transition: all 0.2s;
  }
  .bttg-heatmap-toggle:hover, .bttg-heatmap-toggle:active { background: rgba(255,255,255,0.08); }

  .bttg-heatmap { margin-top: 12px; }
  .bttg-hm-row { display: flex; align-items: flex-start; gap: 6px; margin-bottom: 8px; }
  .bttg-hm-day { width: 32px; font-size: 12px; color: rgba(255,255,255,0.55); text-align: right; padding-right: 2px; flex-shrink: 0; padding-top: 4px; }
  .bttg-hm-cells { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); flex: 1; gap: 2px; min-width: 0; }
  .bttg-hm-cell { min-height: 22px; border-radius: 3px; font-size: 12px; line-height: 22px; text-align: center; color: rgba(255,255,255,0.75); min-width: 0; overflow: hidden; }
  @media (min-width: 769px) {
    .bttg-hm-cells { grid-template-columns: repeat(12, minmax(0, 1fr)); }
  }

  .bttg-hm-legend {
    display: flex; align-items: center; gap: 4px; justify-content: center; margin-top: 8px;
    font-size: 12px; color: rgba(255,255,255,0.4);
  }
  .bttg-hm-legend-box { width: 14px; height: 14px; border-radius: 2px; }
`;
