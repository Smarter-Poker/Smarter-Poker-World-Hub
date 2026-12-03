import React, { useState, useMemo, useEffect } from 'react';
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

/**
 * Code-split 13x13 Solver Range Matrix Overlay (portaled to document.body so
 * ancestor transform / overflow:hidden never clips the full-screen modal):
 *   - Hand-Category Breakdown Filter Pills (Sets/Two Pair+, Top Pair, Middle/Weak Pair, Draws, Air/Bluffs)
 *   - Clickable Suit-Combo Drill-Down with human action labels
 *   - Range Equity & Nut Advantage Bars
 */
export default function ArenaRangeMatrixOverlay({
  open,
  loading,
  matrixPayload,
  heroHandClass,
  onClose,
}) {
  const [activeCategory, setActiveCategory] = useState('all');
  const [selectedClass, setSelectedClass] = useState(null);

  useEffect(() => {
    setActiveCategory('all');
    setSelectedClass(null);
  }, [matrixPayload?.artifactId]);

  const matrix = matrixPayload?.matrix || null;
  const why = matrixPayload?.why || null;
  const categories = Array.isArray(matrix?.categoryBreakdown) ? matrix.categoryBreakdown : [];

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
                    <strong style={{ color: '#6ee7b7' }}>
                      Hero {why.rangeAdvantage.heroNutSharePct}% Vs Villain {why.rangeAdvantage.villainNutSharePct}%
                    </strong>
                  </div>
                )}
              </div>
            )}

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
                      background: activeCategory === cat.id ? 'rgba(34, 197, 94, 0.24)' : '#1e293b',
                      border: `1px solid ${activeCategory === cat.id ? '#22c55e' : 'rgba(148, 163, 184, 0.3)'}`,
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
                        ? 'rgba(34, 197, 94, 0.55)'
                        : 'rgba(51, 65, 85, 0.85)';
                  return (
                    <button
                      key={cls}
                      type="button"
                      data-allow-small="true"
                      data-training-raw-control="true"
                      onClick={() => cell && setSelectedClass(cls)}
                      style={{
                        background: bg,
                        opacity: dimmed ? 0.22 : (cell ? 1 : 0.35),
                        border: isHero
                          ? '2px solid #ffffff'
                          : isSelected
                            ? '2px solid #38bdf8'
                            : '1px solid rgba(148, 163, 184, 0.18)',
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
                  <span style={{ color: '#6ee7b7' }}>Avg EV: {formatEvBb(activeCell.evBb)} BB</span>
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
