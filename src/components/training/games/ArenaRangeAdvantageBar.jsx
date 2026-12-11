import React, { useMemo } from 'react';
import { computeRangeAdvantageAndEQR } from '../../../lib/training/wave16Core.mjs';

function clampPct(value, fallback = 50) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function formatSignedDelta(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0.0%';
  const rounded = Math.round(num * 10) / 10;
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}%`;
}

export default function ArenaRangeAdvantageBar({
  oopEquityPct = 47,
  ipEquityPct = 53,
  oopNutSharePct = 45,
  ipNutSharePct = 55,
  heroPosition = 'BTN',
  street = 'flop',
  isInPosition = true,
}) {
  const metrics = useMemo(() => {
    const raw = computeRangeAdvantageAndEQR({
      oopEquityPct,
      ipEquityPct,
      oopNutSharePct,
      ipNutSharePct,
      heroPosition,
      street,
      isInPosition,
    }) || {};

    const ipEq = clampPct(ipEquityPct, 53);
    const oopEq = clampPct(oopEquityPct ?? (100 - ipEq), 100 - ipEq);
    const rangeLeaderCode = String(raw.rangeAdvantageLeader || (ipEq > oopEq ? 'IP' : ipEq < oopEq ? 'OOP' : 'EVEN')).toUpperCase();
    const rangeDeltaAbs = Number.isFinite(Number(raw.rangeAdvantageDeltaPct))
      ? Number(raw.rangeAdvantageDeltaPct)
      : Math.abs(ipEq - oopEq);
    const rangeDelta = rangeLeaderCode === 'OOP' ? -rangeDeltaAbs : rangeDeltaAbs;

    const ipNuts = clampPct(ipNutSharePct, 55);
    const oopNuts = clampPct(oopNutSharePct ?? (100 - ipNuts), 100 - ipNuts);
    const nutLeaderCode = String(raw.nutAdvantageLeader || (ipNuts > oopNuts ? 'IP' : ipNuts < oopNuts ? 'OOP' : 'EVEN')).toUpperCase();
    const nutDeltaAbs = Number.isFinite(Number(raw.nutAdvantageDeltaPct))
      ? Number(raw.nutAdvantageDeltaPct)
      : Math.abs(ipNuts - oopNuts);
    const nutDelta = nutLeaderCode === 'OOP' ? -nutDeltaAbs : nutDeltaAbs;

    const eqrRaw = raw.heroEqrPct ?? raw.eqrPct ?? raw.heroEQR ?? raw.eqr ?? (isInPosition ? 108 : 88);
    const eqrPct = Number.isFinite(Number(eqrRaw)) ? Math.round(Number(eqrRaw) * 10) / 10 : (isInPosition ? 108 : 88);
    const eqrBarFill = Math.max(0, Math.min(100, Math.round((eqrPct / 145) * 100)));

    const rangeLeader = rangeLeaderCode === 'IP'
      ? 'IP Advantage'
      : rangeLeaderCode === 'OOP'
        ? 'OOP Advantage'
        : 'Balanced';
    const nutLeader = nutLeaderCode === 'IP'
      ? 'IP Nut Lead'
      : nutLeaderCode === 'OOP'
        ? 'OOP Nut Lead'
        : 'Balanced';
    const eqrTier = eqrPct >= 105 ? 'Over-Realizing' : eqrPct >= 95 ? 'Neutral EQR' : 'Under-Realizing';

    return {
      ipEq,
      oopEq,
      rangeDelta,
      rangeLeader,
      ipNuts,
      oopNuts,
      nutDelta,
      nutLeader,
      eqrPct,
      eqrBarFill,
      eqrTier,
    };
  }, [oopEquityPct, ipEquityPct, oopNutSharePct, ipNutSharePct, heroPosition, street, isInPosition]);

  return (
    <div
      data-arena-range-advantage="true"
      data-hero-eqr-pct={String(metrics.eqrPct)}
      style={{
        padding: '10px 12px',
        borderRadius: 8,
        background: 'rgba(6, 20, 36, 0.88)',
        border: '1px solid rgba(56, 189, 248, 0.3)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <span
          style={{
            color: '#00D4FF',
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
          }}
        >
          Range Advantage And EQR
        </span>
        <span
          style={{
            color: '#94A3B8',
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          {`${String(heroPosition || 'Hero').toUpperCase()} | ${isInPosition ? 'IP' : 'OOP'} | ${String(street || 'flop').toUpperCase()}`}
        </span>
      </div>

      {/* Range Advantage Bar (IP vs OOP) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
          <span style={{ color: '#E4E6EB', fontWeight: 700 }}>Range Advantage (IP Vs OOP)</span>
          <span style={{ color: '#00D4FF', fontWeight: 800 }}>
            {`${metrics.rangeLeader} (${formatSignedDelta(metrics.rangeDelta)})`}
          </span>
        </div>
        <div
          style={{
            display: 'flex',
            height: 8,
            borderRadius: 6,
            overflow: 'hidden',
            background: 'rgba(148, 163, 184, 0.2)',
          }}
        >
          <div
            style={{
              width: `${metrics.ipEq}%`,
              background: '#00D4FF',
              height: '100%',
            }}
          />
          <div
            style={{
              width: `${Math.max(0, 100 - metrics.ipEq)}%`,
              background: 'rgba(148, 163, 184, 0.45)',
              height: '100%',
            }}
          />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#94A3B8' }}>
          <span>{`IP Equity: ${metrics.ipEq}%`}</span>
          <span>{`OOP Equity: ${metrics.oopEq}%`}</span>
        </div>
      </div>

      {/* Nut Advantage Bar */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
          <span style={{ color: '#E4E6EB', fontWeight: 700 }}>Nut Advantage</span>
          <span style={{ color: '#38BDF8', fontWeight: 800 }}>
            {`${metrics.nutLeader} (${formatSignedDelta(metrics.nutDelta)})`}
          </span>
        </div>
        <div
          style={{
            display: 'flex',
            height: 8,
            borderRadius: 6,
            overflow: 'hidden',
            background: 'rgba(148, 163, 184, 0.2)',
          }}
        >
          <div
            style={{
              width: `${metrics.ipNuts}%`,
              background: '#38BDF8',
              height: '100%',
            }}
          />
          <div
            style={{
              width: `${Math.max(0, 100 - metrics.ipNuts)}%`,
              background: 'rgba(148, 163, 184, 0.45)',
              height: '100%',
            }}
          />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#94A3B8' }}>
          <span>{`IP Nuts: ${metrics.ipNuts}%`}</span>
          <span>{`OOP Nuts: ${metrics.oopNuts}%`}</span>
        </div>
      </div>

      {/* Hero Equity Realization (EQR %) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
          <span style={{ color: '#E4E6EB', fontWeight: 700 }}>Hero Equity Realization (EQR)</span>
          <span
            style={{
              color: metrics.eqrPct >= 100 ? '#22C55E' : '#38BDF8',
              fontWeight: 800,
            }}
          >
            {`${metrics.eqrPct}% (${metrics.eqrTier})`}
          </span>
        </div>
        <div
          style={{
            height: 8,
            borderRadius: 6,
            overflow: 'hidden',
            background: 'rgba(148, 163, 184, 0.2)',
          }}
        >
          <div
            style={{
              width: `${metrics.eqrBarFill}%`,
              background: metrics.eqrPct >= 100 ? '#22C55E' : '#38BDF8',
              height: '100%',
              borderRadius: 6,
            }}
          />
        </div>
      </div>
    </div>
  );
}
