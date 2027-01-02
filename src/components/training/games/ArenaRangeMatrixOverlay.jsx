import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { countLabel } from '../../../lib/format/countLabel.mjs';

const RANKS_DESC = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];

function cellLabel(rIdx, cIdx) {
  const r1 = RANKS_DESC[rIdx];
  const r2 = RANKS_DESC[cIdx];
  if (rIdx === cIdx) return `${r1}${r2}`;
  if (rIdx < cIdx) return `${r1}${r2}s`;
  return `${r2}${r1}o`;
}

function formatEvBb(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '--';
  return n >= 0 ? `+${n.toFixed(2)}` : n.toFixed(2);
}

const EQUITY_BUCKET_LABELS = ['Nuts', 'Strong', 'Medium', 'Weak', 'Air'];
const EQUITY_BUCKET_KEYS = ['nuts', 'strong', 'medium', 'weak', 'air'];

function normalizeEquityBuckets(rawBuckets) {
  if (!rawBuckets) return [];
  if (Array.isArray(rawBuckets)) {
    return rawBuckets.slice(0, 5).map((entry, idx) => ({
      label: entry?.label || EQUITY_BUCKET_LABELS[idx] || `Bucket ${idx + 1}`,
      heroPct: Number.isFinite(Number(entry?.heroPct)) ? Number(entry.heroPct) : 0,
      villainPct: Number.isFinite(Number(entry?.villainPct)) ? Number(entry.villainPct) : 0,
    }));
  }
  if (typeof rawBuckets === 'object' && (rawBuckets.hero || rawBuckets.villain)) {
    const heroSrc = rawBuckets.hero || {};
    const villainSrc = rawBuckets.villain || {};
    return EQUITY_BUCKET_LABELS.map((label, idx) => {
      const key = EQUITY_BUCKET_KEYS[idx];
      const hVal = Array.isArray(heroSrc) ? heroSrc[idx] : heroSrc[key];
      const vVal = Array.isArray(villainSrc) ? villainSrc[idx] : villainSrc[key];
      return {
        label,
        heroPct: Number.isFinite(Number(hVal)) ? Number(hVal) : 0,
        villainPct: Number.isFinite(Number(vVal)) ? Number(vVal) : 0,
      };
    });
  }
  return [];
}

/**
 * Code-split 13x13 Solver Range Matrix Overlay (portaled to document.body so
 * ancestor transform / overflow:hidden never clips the full-screen modal):
 *   - View toggle: Strategy Matrix vs Hero vs. Villain Equity 5-Bucket Histogram
 *   - Hand-Category Breakdown Filter Pills (Sets/Two Pair+, Top Pair, Middle/Weak Pair, Draws, Air/Bluffs)
 *   - Clickable Suit-Combo Drill-Down with human action labels
 *   - Range Equity & Nut Advantage Bars + Highlighted Hand Class pulse
 */
export default function ArenaRangeMatrixOverlay({
  open,
  loading,
  matrixPayload,
  heroHandClass,
  highlightedHandClass = null,
  onClose,
}) {
  const [activeCategory, setActiveCategory] = useState('all');
  const [selectedClass, setSelectedClass] = useState(null);
  const [activeView, setActiveView] = useState('matrix');
  const previousFocusRef = useRef(null);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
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
  }, [open, onClose]);

  useEffect(() => {
    setActiveCategory('all');
    setSelectedClass(null);
    setActiveView('matrix');
  }, [matrixPayload?.artifactId]);

  useEffect(() => {
    if (highlightedHandClass) {
      setSelectedClass(highlightedHandClass);
      setActiveView('matrix');
    }
  }, [highlightedHandClass]);

  const matrix = matrixPayload?.matrix || null;
  const why = matrixPayload?.why || null;
  const categories = Array.isArray(matrix?.categoryBreakdown) ? matrix.categoryBreakdown : [];
  const normalizedBuckets = useMemo(
    () => normalizeEquityBuckets(why?.equityBuckets || matrix?.equityBuckets),
    [why?.equityBuckets, matrix?.equityBuckets],
  );

  const actionLabelMap = useMemo(() => {
    const map = {};
    for (const a of matrix?.actions || []) {
      if (a?.id) map[a.id] = a.label || a.id;
      if (a?.code) map[a.code] = a.label || a.code;
    }
    return map;
  }, [matrix?.actions]);

  const highlightedSet = useMemo(() => {
    if (activeCategory === 'all') return null;
    const found = categories.find((c) => c.id === activeCategory);
    return found ? new Set(found.handClasses || []) : null;
  }, [activeCategory, categories]);

  if (!open) return null;

  const activeCell = selectedClass && matrix?.grid?.[selectedClass]
    ? { handClass: selectedClass, ...matrix.grid[selectedClass] }
    : (heroHandClass && matrix?.grid?.[heroHandClass] ? { handClass: heroHandClass, ...matrix.grid[heroHandClass] } : null);

  const modal = (
    <div
      data-arena-range-matrix-overlay="true"
      role="dialog"
      aria-modal="true"
      aria-label="13x13 Solver Range Matrix"
      onClick={(e) => {
        if (e.target === e.currentTarget && typeof onClose === 'function') {
          onClose();
        }
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1350,
        background: 'rgba(2, 6, 23, 0.86)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          background: '#0f172a',
          border: '1px solid rgba(56, 189, 248, 0.45)',
          borderRadius: 8,
          width: 'min(920px, 100%)',
          maxHeight: '92vh',
          overflowY: 'auto',
          padding: 16,
          color: '#f8fafc',
          display: 'grid',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 16, color: '#38bdf8' }}>
              13x13 Solver Strategy Matrix
            </h2>
            {matrix && (
              <p style={{ margin: '2px 0 0', fontSize: 12, color: '#cbd5e1' }}>
                {matrix.heroPosition} Vs {matrix.villainPosition} · Board [{(matrix.board || []).join(' ')}] · Pot {matrix.potBb} BB · {countLabel(Math.round(matrix.totalCombosReached || 0), 'Combo')}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: '#1e293b',
              border: '1px solid rgba(148, 163, 184, 0.4)',
              borderRadius: 6,
              color: '#f8fafc',
              fontSize: 12,
              fontWeight: 600,
              padding: '6px 12px',
              cursor: 'pointer',
            }}
          >
            Close (G / Esc)
          </button>
        </div>

        {loading && !matrix ? (
          <p style={{ margin: 0, fontSize: 13, color: '#cbd5e1' }}>Loading Exact 1,326-Combo Solver Range...</p>
        ) : matrix ? (
          <>
            {why?.rangeAdvantage && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
                <div style={{ background: '#1e293b', borderRadius: 6, padding: '8px 10px', fontSize: 12 }}>
                  <div style={{ color: '#94a3b8' }}>Range Equity Edge</div>
                  <strong style={{ color: '#38bdf8' }}>
                    Hero {why.rangeAdvantage.heroRangeEquityPct}% Vs Villain {why.rangeAdvantage.villainRangeEquityPct}%
                  </strong>
                </div>
                {why.rangeAdvantage.heroNutSharePct !== null && why.rangeAdvantage.villainNutSharePct !== null && (
                  <div style={{ background: '#1e293b', borderRadius: 6, padding: '8px 10px', fontSize: 12 }}>
                    <div style={{ color: '#94a3b8' }}>Nut Share (&gt;=80% Equity)</div>
                    <strong style={{ color: '#a5dcfb' }}>
                      Hero {why.rangeAdvantage.heroNutSharePct}% Vs Villain {why.rangeAdvantage.villainNutSharePct}%
                    </strong>
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} role="tablist" aria-label="Range Matrix Views">
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'matrix'}
                onClick={() => setActiveView('matrix')}
                style={{
                  background: activeView === 'matrix' ? 'rgba(14, 165, 233, 0.25)' : '#1e293b',
                  border: `1px solid ${activeView === 'matrix' ? '#38bdf8' : 'rgba(148, 163, 184, 0.35)'}`,
                  borderRadius: 6,
                  color: '#f8fafc',
                  fontSize: 12,
                  fontWeight: 700,
                  padding: '6px 12px',
                  cursor: 'pointer',
                }}
              >
                13x13 Strategy Grid
              </button>
              <button
                type="button"
                role="tab"
                data-oop-ip-compare-tab="true"
                aria-selected={activeView === 'equity'}
                onClick={() => setActiveView('equity')}
                style={{
                  background: activeView === 'equity' ? 'rgba(244, 248, 255, 0.24)' : '#1e293b',
                  border: `1px solid ${activeView === 'equity' ? '#f4f8ff' : 'rgba(148, 163, 184, 0.35)'}`,
                  borderRadius: 6,
                  color: '#f8fafc',
                  fontSize: 12,
                  fontWeight: 700,
                  padding: '6px 12px',
                  cursor: 'pointer',
                }}
              >
                Hero Vs. Villain Equity
              </button>
            </div>

            {activeView === 'equity' ? (
              <div
                data-oop-ip-equity-panel="true"
                style={{
                  background: '#1e293b',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  borderRadius: 8,
                  padding: 12,
                  display: 'grid',
                  gap: 12,
                }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                  <div style={{ background: '#0f172a', border: '1px solid rgba(56, 189, 248, 0.3)', borderRadius: 6, padding: '8px 10px' }}>
                    <div style={{ fontSize: 12, color: '#94a3b8' }}>Hero Range Equity</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#38bdf8' }}>
                      {why?.rangeAdvantage?.heroRangeEquityPct ?? '--'}%
                    </div>
                  </div>
                  <div style={{ background: '#0f172a', border: '1px solid rgba(148, 163, 184, 0.25)', borderRadius: 6, padding: '8px 10px' }}>
                    <div style={{ fontSize: 12, color: '#94a3b8' }}>Villain Range Equity</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#e2e8f0' }}>
                      {why?.rangeAdvantage?.villainRangeEquityPct ?? '--'}%
                    </div>
                  </div>
                  <div style={{ background: '#0f172a', border: '1px solid rgba(244, 248, 255, 0.3)', borderRadius: 6, padding: '8px 10px' }}>
                    <div style={{ fontSize: 12, color: '#94a3b8' }}>Nut Advantage Gap</div>
                    <div
                      style={{
                        fontSize: 18,
                        fontWeight: 800,
                        color: Number(why?.rangeAdvantage?.nutAdvantageGapPct || 0) >= 0 ? '#a5dcfb' : '#f87171',
                      }}
                    >
                      {Number.isFinite(Number(why?.rangeAdvantage?.nutAdvantageGapPct))
                        ? `${Number(why.rangeAdvantage.nutAdvantageGapPct) >= 0 ? '+' : ''}${why.rangeAdvantage.nutAdvantageGapPct}%`
                        : '--'}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'grid', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: '#cbd5e1' }}>
                    <strong style={{ color: '#f8fafc' }}>5-Bucket Equity Distribution (Nuts / Strong / Medium / Weak / Air)</strong>
                    <span>
                      <span style={{ color: '#38bdf8', fontWeight: 700 }}>Hero</span> · <span style={{ color: '#94a3b8', fontWeight: 700 }}>Villain</span>
                    </span>
                  </div>
                  {normalizedBuckets.length > 0 ? (
                    normalizedBuckets.map((bucket) => (
                      <div
                        key={bucket.label}
                        style={{
                          background: '#0f172a',
                          border: '1px solid rgba(148, 163, 184, 0.2)',
                          borderRadius: 6,
                          padding: '8px 10px',
                          display: 'grid',
                          gap: 5,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                          <strong style={{ color: '#e2e8f0' }}>{bucket.label}</strong>
                          <span style={{ color: '#cbd5e1' }}>
                            Hero <strong style={{ color: '#38bdf8' }}>{bucket.heroPct.toFixed(1)}%</strong> · Villain <strong style={{ color: '#94a3b8' }}>{bucket.villainPct.toFixed(1)}%</strong>
                          </span>
                        </div>
                        <div style={{ display: 'grid', gap: 4 }}>
                          <div style={{ height: 7, background: '#1e293b', borderRadius: 4, overflow: 'hidden' }}>
                            <div
                              style={{
                                width: `${Math.max(0, Math.min(100, bucket.heroPct))}%`,
                                height: '100%',
                                background: '#38bdf8',
                              }}
                            />
                          </div>
                          <div style={{ height: 7, background: '#1e293b', borderRadius: 4, overflow: 'hidden' }}>
                            <div
                              style={{
                                width: `${Math.max(0, Math.min(100, bucket.villainPct))}%`,
                                height: '100%',
                                background: '#64748b',
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p style={{ margin: 0, fontSize: 12, color: '#94a3b8' }}>
                      5-Bucket Equity Histogram Is Available On Validated Postflop PioSOLVER Nodes.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <>
            {categories.length > 0 && (
              <div data-hand-category-breakdown="true" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => setActiveCategory('all')}
                  aria-pressed={activeCategory === 'all'}
                  style={{
                    background: activeCategory === 'all' ? 'rgba(56, 189, 248, 0.25)' : '#1e293b',
                    border: `1px solid ${activeCategory === 'all' ? '#38bdf8' : 'rgba(148, 163, 184, 0.3)'}`,
                    borderRadius: 6,
                    color: '#f8fafc',
                    fontSize: 12,
                    padding: '5px 10px',
                    cursor: 'pointer',
                  }}
                >
                  All Hands (100%)
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    aria-pressed={activeCategory === cat.id}
                    style={{
                      background: activeCategory === cat.id ? 'rgba(244, 248, 255, 0.24)' : '#1e293b',
                      border: `1px solid ${activeCategory === cat.id ? '#f4f8ff' : 'rgba(148, 163, 184, 0.3)'}`,
                      borderRadius: 6,
                      color: '#f8fafc',
                      fontSize: 12,
                      padding: '5px 10px',
                      cursor: 'pointer',
                    }}
                  >
                    {cat.label} ({cat.rangeSharePct}%)
                  </button>
                ))}
              </div>
            )}

            <div
              data-range-matrix-grid="true"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(13, minmax(0, 1fr))',
                gap: 2,
              }}
            >
              {RANKS_DESC.map((_, rIdx) => (
                RANKS_DESC.map((__, cIdx) => {
                  const cls = cellLabel(rIdx, cIdx);
                  const cell = matrix.grid?.[cls];
                  const isHero = cls === heroHandClass;
                  const isHighlighted = Boolean(highlightedHandClass && cls === highlightedHandClass);
                  const isSelected = cls === (activeCell?.handClass || '');
                  const dimmed = highlightedSet && !highlightedSet.has(cls);
                  const legacy = matrix.legacyGrid?.[cls];
                  const aggPct = legacy ? Number(legacy.raise || 0) : 0;
                  const callPct = legacy ? Number(legacy.call || legacy.check || 0) : 0;
                  const dominantPct = cell?.dominantAction && cell?.frequencies
                    ? Number(cell.frequencies[cell.dominantAction] ?? 0)
                    : Math.max(aggPct, callPct);
                  const bg = !cell
                    ? 'rgba(15, 23, 42, 0.45)'
                    : aggPct >= 55
                      ? 'rgba(14, 165, 233, 0.65)'
                      : callPct >= 55
                        ? 'rgba(244, 248, 255, 0.55)'
                        : 'rgba(51, 65, 85, 0.85)';
                  return (
                    <button
                      key={cls}
                      type="button"
                      data-allow-small="true"
                      data-training-raw-control="true"
                      data-highlighted-cell={isHighlighted ? 'true' : undefined}
                      onClick={() => cell && setSelectedClass(cls)}
                      style={{
                        background: bg,
                        opacity: dimmed ? 0.22 : (cell ? 1 : 0.35),
                        border: isHighlighted
                          ? '2px solid #bdd0e2'
                          : isHero
                            ? '2px solid #ffffff'
                            : isSelected
                              ? '2px solid #38bdf8'
                              : '1px solid rgba(148, 163, 184, 0.18)',
                        boxShadow: isHighlighted ? '0 0 0 2px rgba(244, 248, 255, 0.45), 0 0 12px rgba(56, 189, 248, 0.65)' : undefined,
                        borderRadius: 4,
                        padding: '4px 2px',
                        color: '#f8fafc',
                        fontSize: 10,
                        fontWeight: 700,
                        cursor: cell ? 'pointer' : 'default',
                        textAlign: 'center',
                      }}
                    >
                      <div>{cls}</div>
                      {cell && <div style={{ fontSize: 9, opacity: 0.9 }}>{Math.round(dominantPct)}%</div>}
                    </button>
                  );
                })
              ))}
            </div>
              </>
            )}

            {activeCell && (
              <div
                data-suit-combo-drilldown="true"
                style={{
                  background: '#1e293b',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  borderRadius: 8,
                  padding: 10,
                  display: 'grid',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                  <strong>{activeCell.handClass} Suit-Combo Breakdown</strong>
                  <span style={{ color: '#a5dcfb' }}>Avg EV: {formatEvBb(activeCell.evBb)} BB</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 6 }}>
                  {(activeCell.suitCombos || []).slice(0, 12).map((sc) => (
                    <div
                      key={sc.cards.join('')}
                      style={{
                        background: '#0f172a',
                        border: '1px solid rgba(148, 163, 184, 0.25)',
                        borderRadius: 6,
                        padding: '6px 8px',
                        fontSize: 12,
                      }}
                    >
                      <div style={{ fontWeight: 700, color: '#38bdf8' }}>
                        {sc.cards.join(' ')} · EV {formatEvBb(sc.evBb)} BB
                      </div>
                      <div style={{ color: '#cbd5e1', fontSize: 12 }}>
                        {Object.entries(sc.frequencies || {})
                          .filter(([, v]) => Number(v) > 0)
                          .map(([k, v]) => `${actionLabelMap[k] || k}: ${v}%`)
                          .join(' · ')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <p style={{ margin: 0, fontSize: 13, color: '#cbd5e1' }}>
            Solver Matrix Unavailable For Non-Pio Questions.
          </p>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
