import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { heroPositionOf, streetOf } from '../../../lib/training/handHistoryEntry';
import { CLASSIFICATION_CONFIG, MOVE_CLASSIFICATIONS } from '../../../hooks/useGTOWScore';
import { getArenaScoreColor } from '../../../engines/GTOScoreEngine';

export function AccuracyByPositionChart({ handHistory }) {
  if (!handHistory || handHistory.length < 3) return null;
  const posStats = {};
  handHistory.forEach((h) => {
    const pos = heroPositionOf(h);
    if (!posStats[pos]) posStats[pos] = { correct: 0, total: 0 };
    posStats[pos].total++;
    if (h.classification === 'best' || h.classification === 'correct') posStats[pos].correct++;
  });
  const positions = Object.keys(posStats || {});
  if (positions.length === 0) return null;
  return (
    <div
      style={{
        marginBottom: 16,
        padding: '12px 14px',
        background: 'rgba(0,0,0,0.2)',
        borderRadius: 10,
      }}
    >
      <div
        style={{
          fontSize: 12,
          fontWeight: 'bold',
          color: '#94a3b8',
          textTransform: 'uppercase',
          letterSpacing: 1,
          marginBottom: 8,
        }}
      >
        Accuracy By Position
      </div>
      {positions.map((pos) => {
        const pct =
          posStats[pos].total > 0
            ? Math.round((posStats[pos].correct / posStats[pos].total) * 100)
            : 0;
        return (
          <div key={pos} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <span style={{ width: 40, fontSize: 12, fontWeight: 600, color: '#00d4ff' }}>
              {pos}
            </span>
            <div
              style={{
                flex: 1,
                height: 6,
                background: '#1e293b',
                borderRadius: 3,
                overflow: 'hidden',
              }}
            >
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{ duration: 0.6, delay: 0.1 }}
                style={{
                  height: '100%',
                  borderRadius: 3,
                  background: pct >= 70 ? '#22c55e' : pct >= 50 ? '#86daff' : '#ef4444',
                }}
              />
            </div>
            <span
              style={{
                width: 35,
                fontSize: 12,
                fontWeight: 'bold',
                color: pct >= 70 ? '#22c55e' : pct >= 50 ? '#86daff' : '#ef4444',
                textAlign: 'right',
              }}
            >
              {pct}%
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function WeaknessHeatmap({ handHistory }) {
  if (!handHistory || handHistory.length < 5) return null;
  const grid = {};
  const positions = new Set();
  const streets = ['preflop', 'flop', 'turn', 'river'];
  handHistory.forEach((h) => {
    const pos = heroPositionOf(h);
    const st = streetOf(h) || 'preflop';
    positions.add(pos);
    if (!grid[pos]) grid[pos] = {};
    if (!grid[pos][st]) grid[pos][st] = { correct: 0, total: 0 };
    grid[pos][st].total++;
    if (h.classification === 'best' || h.classification === 'correct') grid[pos][st].correct++;
  });
  const posArr = [...positions];
  if (posArr.length === 0) return null;
  const getColor = (pct) =>
    pct >= 80 ? '#22c55e' : pct >= 60 ? '#56d8ff' : pct >= 40 ? '#1d8fe0' : '#ef4444';
  return (
    <div
      style={{
        marginBottom: 16,
        padding: '12px 14px',
        background: 'rgba(0,0,0,0.2)',
        borderRadius: 10,
      }}
    >
      <div
        style={{
          fontSize: 12,
          fontWeight: 'bold',
          color: '#94a3b8',
          textTransform: 'uppercase',
          letterSpacing: 1,
          marginBottom: 10,
        }}
      >
        Weakness Heatmap
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `60px repeat(${streets.length}, 1fr)`,
          gap: 3,
          fontSize: 12,
        }}
      >
        <div style={{ color: '#64748b', fontWeight: 700 }} />
        {streets.map((s) => (
          <div
            key={s}
            style={{
              color: '#94a3b8',
              fontWeight: 700,
              textTransform: 'uppercase',
              textAlign: 'center',
              fontSize: 12,
            }}
          >
            {s.slice(0, 3)}
          </div>
        ))}
        {posArr.map((pos) => (
          <React.Fragment key={pos}>
            <div
              style={{ color: '#00d4ff', fontWeight: 700, display: 'flex', alignItems: 'center' }}
            >
              {pos}
            </div>
            {streets.map((st) => {
              const cell = grid[pos]?.[st];
              if (!cell || cell.total === 0)
                return (
                  <div
                    key={st}
                    style={{
                      background: 'rgba(255,255,255,0.03)',
                      borderRadius: 4,
                      padding: 4,
                      textAlign: 'center',
                      color: '#475569',
                    }}
                  >
                    -
                  </div>
                );
              const pct = Math.round((cell.correct / cell.total) * 100);
              return (
                <motion.div
                  key={st}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.1 }}
                  style={{
                    background: `${getColor(pct)}22`,
                    border: `1px solid ${getColor(pct)}44`,
                    borderRadius: 4,
                    padding: '4px 0',
                    textAlign: 'center',
                    color: getColor(pct),
                    fontWeight: 700,
                  }}
                >
                  {pct}%
                </motion.div>
              );
            })}
          </React.Fragment>
        ))}
      </div>
      <div style={{ fontSize: 12, color: '#64748b', marginTop: 6, textAlign: 'center' }}>
        Green = 80%+ | Cyan = 60-79% | Blue = 40-59% | Red = Under 40%
      </div>
    </div>
  );
}

export function AccuracyOverTimeChart({ handHistory }) {
  if (!handHistory || handHistory.length < 3) return null;
  const points = [];
  for (let i = 0; i < handHistory.length; i++) {
    const windowStart = Math.max(0, i - 4);
    let correct = 0;
    for (let j = windowStart; j <= i; j++) {
      if (handHistory[j].classification === 'best' || handHistory[j].classification === 'correct')
        correct++;
    }
    points.push(Math.round((correct / (i - windowStart + 1)) * 100));
  }
  const maxH = 60;
  const pathD = points
    .map((p, i) => {
      const x = (i / Math.max(1, points.length - 1)) * 100;
      const y = maxH - (p / 100) * maxH;
      return `${i === 0 ? 'M' : 'L'}${x},${y}`;
    })
    .join(' ');
  return (
    <div
      style={{
        marginBottom: 16,
        padding: '12px 14px',
        background: 'rgba(0,0,0,0.2)',
        borderRadius: 10,
      }}
    >
      <div
        style={{
          fontSize: 12,
          fontWeight: 'bold',
          color: '#94a3b8',
          textTransform: 'uppercase',
          letterSpacing: 1,
          marginBottom: 8,
        }}
      >
        Accuracy Over Time
      </div>
      <svg
        viewBox={`0 0 100 ${maxH}`}
        style={{ width: '100%', height: 60 }}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="accGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00d4ff" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#00d4ff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${pathD} L100,${maxH} L0,${maxH} Z`} fill="url(#accGrad)" />
        <path d={pathD} fill="none" stroke="#00d4ff" strokeWidth="1.5" />
      </svg>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 12,
          color: '#64748b',
          marginTop: 2,
        }}
      >
        <span>Hand 1</span>
        <span>Hand {handHistory.length}</span>
      </div>
    </div>
  );
}

export function ClassificationDonut({ handHistory, gtowScore, labels }) {
  const segments = useMemo(() => {
    if (!handHistory || handHistory.length === 0) return [];
    const counts = {};
    Object.values(MOVE_CLASSIFICATIONS || {}).forEach((c) => {
      counts[c] = 0;
    });
    handHistory.forEach((h) => {
      if (h.classification) counts[h.classification]++;
    });
    const total = handHistory.length;
    const colorMap = {};
    Object.entries(CLASSIFICATION_CONFIG || {}).forEach(([key, cfg]) => {
      colorMap[key] = cfg.color;
    });

    let cumAngle = 0;
    return Object.entries(counts || {})
      .filter(([, count]) => count > 0)
      .map(([key, count]) => {
        const pct = count / total;
        const startAngle = cumAngle;
        cumAngle += pct * 360;
        return { key, count, pct, startAngle, endAngle: cumAngle, color: colorMap[key] || '#64748b' };
      });
  }, [handHistory]);

  if (segments.length === 0) return null;

  const cx = 55;
  const cy = 55;
  const r = 40;
  const strokeWidth = 12;
  const circumference = 2 * Math.PI * r;
  const scoreColor = getArenaScoreColor(gtowScore);

  let dashOffset = 0;

  return (
    <div style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 16 }}>
      <svg width={110} height={110} viewBox="0 0 110 110">
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.05)"
          strokeWidth={strokeWidth}
        />
        {segments.map((seg) => {
          const segLen = seg.pct * circumference;
          const offset = dashOffset;
          dashOffset += segLen;
          return (
            <circle
              key={seg.key}
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={seg.color}
              strokeWidth={strokeWidth}
              strokeDasharray={`${segLen} ${circumference - segLen}`}
              strokeDashoffset={-offset}
              transform={`rotate(-90 ${cx} ${cy})`}
              strokeLinecap="butt"
            />
          );
        })}
        <text
          x={cx}
          y={cy - 4}
          textAnchor="middle"
          fill={scoreColor}
          fontSize="18"
          fontWeight="bold"
          style={{ fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)" }}
        >
          {gtowScore}
        </text>
        <text
          x={cx}
          y={cy + 10}
          textAnchor="middle"
          fill="#64748b"
          fontSize="12px"
          fontWeight="600"
          letterSpacing="1"
        >
          GTOW
        </text>
      </svg>
      <div style={{ flex: 1 }}>
        {segments.map((seg) => (
          <div
            key={seg.key}
            style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}
          >
            <div
              style={{ width: 8, height: 8, borderRadius: 2, background: seg.color, flexShrink: 0 }}
            />
            <div style={{ fontSize: 12, color: '#e2e8f0', fontWeight: 600, flex: 1 }}>
              {labels?.[seg.key] || CLASSIFICATION_CONFIG[seg.key]?.label || seg.key}
            </div>
            <div style={{ fontSize: 12, fontWeight: 'bold', color: seg.color }}>
              {seg.count} ({Math.round(seg.pct * 100)}%)
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DrillFilters({
  show,
  onClose,
  onApply,
  difficulty,
  setDifficulty,
  timerMode,
  setTimerMode,
}) {
  const [positions, setPositions] = useState(['all']);
  const [streets, setStreets] = useState(['all']);
  const previousFocusRef = useRef(null);

  useEffect(() => {
    if (!show || typeof window === 'undefined') return undefined;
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
  }, [show, onClose]);

  if (!show) return null;

  const posOpts = ['all', 'BTN', 'CO', 'HJ', 'MP', 'UTG', 'SB', 'BB'];
  const streetOpts = ['all', 'preflop', 'flop', 'turn', 'river'];

  const toggleFilter = (arr, setter, val) => {
    if (val === 'all') {
      setter(['all']);
      return;
    }
    const without = arr.filter((x) => x !== 'all');
    if (without.includes(val)) {
      const next = without.filter((x) => x !== val);
      setter(next.length === 0 ? ['all'] : next);
    } else {
      setter([...without, val]);
    }
  };

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Drill Filters"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && typeof onClose === 'function') {
          onClose();
        }
      }}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.8)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 100,
      }}
    >
      <motion.div
        initial={{ scale: 0.9 }}
        animate={{ scale: 1 }}
        style={{
          background: 'linear-gradient(180deg, #1e293b, #0f172a)',
          border: '1px solid rgba(0,212,255,0.3)',
          borderRadius: 0,
          padding: 20,
          width: '90%',
          maxWidth: 360,
        }}
      >
        <div
          style={{
            fontSize: 16,
            fontWeight: 'bold',
            color: '#e2e8f0',
            marginBottom: 16,
            textAlign: 'center',
          }}
        >
          Drill Filters
        </div>

        <div style={{ marginBottom: 12 }}>
          <div
            style={{
              fontSize: 12,
              color: '#94a3b8',
              fontWeight: 'bold',
              marginBottom: 6,
              textTransform: 'uppercase',
              letterSpacing: 1,
            }}
          >
            Position
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {posOpts.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => toggleFilter(positions, setPositions, p)}
                style={{
                  padding: '8px 14px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 'bold',
                  minHeight: 44,
                  background: positions.includes(p)
                    ? 'rgba(0,212,255,0.2)'
                    : 'rgba(255,255,255,0.05)',
                  color: positions.includes(p) ? '#00d4ff' : '#94a3b8',
                  border: `1px solid ${positions.includes(p) ? 'rgba(0,212,255,0.4)' : 'rgba(255,255,255,0.1)'}`,
                  cursor: 'pointer',
                }}
              >
                {p.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <div
            style={{
              fontSize: 12,
              color: '#94a3b8',
              fontWeight: 'bold',
              marginBottom: 6,
              textTransform: 'uppercase',
              letterSpacing: 1,
            }}
          >
            Street
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {streetOpts.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => toggleFilter(streets, setStreets, s)}
                style={{
                  padding: '8px 14px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 'bold',
                  minHeight: 44,
                  background: streets.includes(s)
                    ? 'rgba(86, 216, 255,0.2)'
                    : 'rgba(255,255,255,0.05)',
                  color: streets.includes(s) ? '#86daff' : '#94a3b8',
                  border: `1px solid ${streets.includes(s) ? 'rgba(86, 216, 255,0.4)' : 'rgba(255,255,255,0.1)'}`,
                  cursor: 'pointer',
                  textTransform: 'capitalize',
                }}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: 12 }}>
          <div
            style={{
              fontSize: 12,
              color: '#94a3b8',
              fontWeight: 'bold',
              marginBottom: 6,
              textTransform: 'uppercase',
              letterSpacing: 1,
            }}
          >
            Difficulty
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {['beginner', 'standard', 'expert'].map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={difficulty === d}
                onClick={() => setDifficulty(d)}
                style={{
                  flex: 1,
                  padding: '8px 4px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 'bold',
                  background: difficulty === d ? 'rgba(0,212,255,0.2)' : 'rgba(255,255,255,0.05)',
                  color: difficulty === d ? '#00d4ff' : '#94a3b8',
                  border: `1px solid ${difficulty === d ? 'rgba(0,212,255,0.4)' : 'rgba(255,255,255,0.1)'}`,
                  cursor: 'pointer',
                  textTransform: 'capitalize',
                }}
              >
                {d}
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <div
            style={{
              fontSize: 12,
              color: '#94a3b8',
              fontWeight: 'bold',
              marginBottom: 6,
              textTransform: 'uppercase',
              letterSpacing: 1,
            }}
          >
            Timer Mode
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {[
              { id: 'relaxed', label: 'Relaxed (Off)' },
              { id: 'standard', label: 'Standard (25s)' },
              { id: 'quick', label: 'Quick (15s)' },
              { id: 'blitz', label: 'Blitz (7s)' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={timerMode === t.id}
                onClick={() => setTimerMode(t.id)}
                style={{
                  flex: 1,
                  padding: '8px 4px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 'bold',
                  background: timerMode === t.id ? 'rgba(239,68,68,0.2)' : 'rgba(255,255,255,0.05)',
                  color: timerMode === t.id ? '#ef4444' : '#94a3b8',
                  border: `1px solid ${timerMode === t.id ? 'rgba(239,68,68,0.4)' : 'rgba(255,255,255,0.1)'}`,
                  cursor: 'pointer',
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              flex: 1,
              padding: '12px',
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 'bold',
              minHeight: 48,
              background: 'transparent',
              color: '#94a3b8',
              border: '1px solid rgba(255,255,255,0.1)',
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onApply({ positions, streets });
              onClose();
            }}
            style={{
              flex: 1,
              padding: '12px',
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 'bold',
              minHeight: 48,
              background: 'linear-gradient(135deg, #3b82f6, #2298ff)',
              color: '#fff',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            Apply &amp; Start
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

/**
 * Code-split Post-Session Review container module dynamically loaded by GodModeArena.
 * Houses the heavy SVG analytics charts and drill filter controls so the active
 * gameplay bundle parses and executes faster on initial mount.
 */
export default function PostSessionReviewScreen({ children }) {
  return <>{children}</>;
}

PostSessionReviewScreen.AccuracyByPositionChart = AccuracyByPositionChart;
PostSessionReviewScreen.WeaknessHeatmap = WeaknessHeatmap;
PostSessionReviewScreen.AccuracyOverTimeChart = AccuracyOverTimeChart;
PostSessionReviewScreen.ClassificationDonut = ClassificationDonut;
PostSessionReviewScreen.DrillFilters = DrillFilters;
