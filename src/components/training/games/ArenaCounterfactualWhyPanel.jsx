import React, { memo, useEffect, useMemo, useState } from 'react';
import {
  buildCounterfactualWhyNot,
  computeEquityDistributionCDF,
} from '../../../lib/training/wave13Engines.mjs';

const BLOCKER_CATEGORY_STYLES = {
  value: {
    label: 'Value',
    bg: 'rgba(244, 248, 255, 0.16)',
    border: 'rgba(245, 249, 255, 0.5)',
    color: '#f5f9ff',
  },
  draw: {
    label: 'Draw',
    bg: 'rgba(14, 165, 233, 0.16)',
    border: 'rgba(56, 189, 248, 0.5)',
    color: '#38bdf8',
  },
  bluff: {
    label: 'Bluff',
    bg: 'rgba(239, 68, 68, 0.16)',
    border: 'rgba(248, 113, 113, 0.5)',
    color: '#f87171',
  },
};

function deriveActionInputs(props) {
  const {
    options,
    gtoFrequencies,
    actionEVs,
    bestActionId,
    matrixPayload,
  } = props;

  const summaryList = Array.isArray(matrixPayload?.why?.actionEvSummary)
    ? matrixPayload.why.actionEvSummary
    : [];

  let resolvedOptions = Array.isArray(options) && options.length > 0
    ? options.map((opt) => (
      typeof opt === 'string'
        ? { id: opt, label: opt }
        : {
          id: String(opt.id || opt.code || opt.label || opt.text || ''),
          label: String(opt.label || opt.text || opt.id || opt.code || ''),
        }
    )).filter((o) => o.id)
    : [];

  if (resolvedOptions.length === 0 && summaryList.length > 0) {
    resolvedOptions = summaryList.map((item) => ({
      id: String(item.id || item.label || ''),
      label: String(item.label || item.id || ''),
    })).filter((o) => o.id);
  }

  const resolvedFreqs = (gtoFrequencies && Object.keys(gtoFrequencies).length > 0)
    ? gtoFrequencies
    : summaryList.reduce((acc, item) => {
      if (item?.id && Number.isFinite(Number(item.frequencyPct))) {
        acc[item.id] = Number(item.frequencyPct);
      }
      return acc;
    }, {});

  const resolvedEvs = (actionEVs && Object.keys(actionEVs).length > 0)
    ? actionEVs
    : summaryList.reduce((acc, item) => {
      if (item?.id && Number.isFinite(Number(item.evBb))) {
        acc[item.id] = Number(item.evBb);
      }
      return acc;
    }, {});

  if (resolvedOptions.length === 0) {
    const keys = Array.from(new Set([
      ...Object.keys(resolvedFreqs || {}),
      ...Object.keys(resolvedEvs || {}),
    ]));
    if (keys.length > 0) {
      resolvedOptions = keys.map((k) => ({ id: k, label: k }));
    }
  }

  let resolvedBest = String(bestActionId || '').trim();
  if (!resolvedBest && summaryList.length > 0) {
    const bestRow = summaryList.find((item) => item?.isBest) || summaryList[0];
    if (bestRow?.id) resolvedBest = String(bestRow.id);
  }
  if (!resolvedBest && Object.keys(resolvedFreqs).length > 0) {
    resolvedBest = Object.keys(resolvedFreqs).sort(
      (a, b) => Number(resolvedFreqs[b] || 0) - Number(resolvedFreqs[a] || 0),
    )[0];
  }
  if (!resolvedBest && resolvedOptions[0]?.id) {
    resolvedBest = resolvedOptions[0].id;
  }

  return {
    resolvedOptions,
    resolvedFreqs,
    resolvedEvs,
    resolvedBest,
  };
}

function ArenaCounterfactualWhyPanelComponent({
  heroHand = '',
  heroCards = null,
  boardCards = null,
  options = null,
  gtoFrequencies = null,
  actionEVs = null,
  chosenActionId = '',
  bestActionId = '',
  rangeMatrix = null,
  oopRangeWeights = null,
  ipRangeWeights = null,
  oopEquityByHand = null,
  ipEquityByHand = null,
  matrixPayload = null,
}) {
  const effectiveHeroHand = heroHand || matrixPayload?.why?.handClass || '';
  const effectiveHeroCards = heroCards || matrixPayload?.why?.holding || matrixPayload?.spot?.heroCards || [];
  const effectiveBoardCards = boardCards || matrixPayload?.spot?.board || matrixPayload?.provenance?.board || [];
  const effectiveRangeMatrix = rangeMatrix || matrixPayload?.matrix?.grid || null;

  const {
    resolvedOptions,
    resolvedFreqs,
    resolvedEvs,
    resolvedBest,
  } = useMemo(
    () => deriveActionInputs({ options, gtoFrequencies, actionEVs, bestActionId, matrixPayload }),
    [options, gtoFrequencies, actionEVs, bestActionId, matrixPayload],
  );

  const nonOptimalOptions = useMemo(
    () => resolvedOptions.filter((opt) => opt.id.toLowerCase() !== resolvedBest.toLowerCase()),
    [resolvedOptions, resolvedBest],
  );

  const defaultSelectedId = useMemo(() => {
    const chosenNorm = String(chosenActionId || '').trim();
    if (
      chosenNorm
      && chosenNorm.toLowerCase() !== resolvedBest.toLowerCase()
      && nonOptimalOptions.some((o) => o.id.toLowerCase() === chosenNorm.toLowerCase())
    ) {
      return chosenNorm;
    }
    if (nonOptimalOptions.length > 0) return nonOptimalOptions[0].id;
    return resolvedBest || resolvedOptions[0]?.id || '';
  }, [chosenActionId, resolvedBest, nonOptimalOptions, resolvedOptions]);

  const [selectedActionId, setSelectedActionId] = useState(defaultSelectedId);

  useEffect(() => {
    setSelectedActionId(defaultSelectedId);
  }, [defaultSelectedId]);

  const hasRealCounterfactualData = resolvedOptions.length > 0 && (
    Object.keys(resolvedFreqs || {}).length > 0
    || Object.keys(resolvedEvs || {}).length > 0
    || (Array.isArray(matrixPayload?.why?.actionEvSummary) && matrixPayload.why.actionEvSummary.length > 0)
  );

  const counterfactual = useMemo(
    () => (hasRealCounterfactualData ? buildCounterfactualWhyNot({
      heroHand: effectiveHeroHand,
      heroCards: effectiveHeroCards,
      boardCards: effectiveBoardCards,
      options: resolvedOptions,
      gtoFrequencies: resolvedFreqs,
      actionEVs: resolvedEvs,
      chosenActionId: selectedActionId || defaultSelectedId,
      bestActionId: resolvedBest,
      rangeMatrix: effectiveRangeMatrix,
    }) : null),
    [
      hasRealCounterfactualData,
      effectiveHeroHand,
      effectiveHeroCards,
      effectiveBoardCards,
      resolvedOptions,
      resolvedFreqs,
      resolvedEvs,
      selectedActionId,
      defaultSelectedId,
      resolvedBest,
      effectiveRangeMatrix,
    ],
  );

  const cdf = useMemo(
    () => computeEquityDistributionCDF({
      oopRangeWeights,
      ipRangeWeights,
      boardCards: effectiveBoardCards,
      oopEquityByHand,
      ipEquityByHand,
    }),
    [oopRangeWeights, ipRangeWeights, effectiveBoardCards, oopEquityByHand, ipEquityByHand],
  );

  const freqDeltaPct = counterfactual
    ? Number((counterfactual.chosenFreqPct - counterfactual.bestFreqPct).toFixed(1))
    : 0;
  const rangeTotal = Math.max(1, cdf.oopAvgEquityPct + cdf.ipAvgEquityPct);
  const oopRangeWidth = Math.round((cdf.oopAvgEquityPct / rangeTotal) * 100);
  const ipRangeWidth = Math.max(0, 100 - oopRangeWidth);
  const nutTotal = Math.max(1, cdf.oopNutSharePct + cdf.ipNutSharePct);
  const oopNutWidth = Math.round((cdf.oopNutSharePct / nutTotal) * 100);
  const ipNutWidth = Math.max(0, 100 - oopNutWidth);

  // SVG layout coordinates for 10-point Equity CDF curve
  const svgW = 360;
  const svgH = 152;
  const padL = 38;
  const padR = 14;
  const padT = 14;
  const padB = 28;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const toX = (idx, len) => padL + (len > 1 ? (idx / (len - 1)) * plotW : 0);
  const toY = (pct) => padT + plotH - (Math.max(0, Math.min(100, Number(pct) || 0)) / 100) * plotH;

  const ipPoints = cdf.buckets
    .map((b, i) => `${toX(i, cdf.buckets.length).toFixed(1)},${toY(b.ipCumulativePct).toFixed(1)}`)
    .join(' ');
  const oopPoints = cdf.buckets
    .map((b, i) => `${toX(i, cdf.buckets.length).toFixed(1)},${toY(b.oopCumulativePct).toFixed(1)}`)
    .join(' ');

  return (
    <div
      data-counterfactual-why-panel="true"
      style={{
        marginTop: 10,
        padding: 12,
        borderRadius: 8,
        background: 'rgba(15, 23, 42, 0.9)',
        border: '1px solid rgba(56, 189, 248, 0.35)',
        color: '#f8fafc',
        display: 'grid',
        gap: 12,
      }}
    >
      {/* Counterfactual "Why Not X?" Interactive Section */}
      <div style={{ display: 'grid', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
          <strong style={{ fontSize: 13, color: '#38bdf8' }}>
            Why Not Alternative Action Inspector
          </strong>
          {counterfactual && (
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: '#e2e8f0',
                background: 'rgba(30, 41, 59, 0.9)',
                border: '1px solid rgba(148, 163, 184, 0.3)',
                borderRadius: 6,
                padding: '2px 8px',
              }}
            >
              Blocker Score: {counterfactual.blockerScore}/100
            </span>
          )}
        </div>

        {!counterfactual ? (
          <div
            data-counterfactual-empty="true"
            style={{
              background: 'rgba(30, 41, 59, 0.72)',
              border: '1px solid rgba(148, 163, 184, 0.25)',
              borderRadius: 8,
              padding: 12,
              fontSize: 12,
              color: '#cbd5e1',
              lineHeight: 1.5,
            }}
          >
            Counterfactual EV And Frequency Breakdown Loads Automatically When Verified Solver Action Frequencies Are Available For This Spot.
          </div>
        ) : (
          <>
        {/* Interactive Non-Optimal Action Pills */}
        {nonOptimalOptions.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} role="group" aria-label="Alternative Action Options">
            {nonOptimalOptions.map((opt) => {
              const isSelected = String(selectedActionId).toLowerCase() === opt.id.toLowerCase();
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={isSelected}
                  data-why-not-action={opt.id}
                  onClick={() => setSelectedActionId(opt.id)}
                  style={{
                    padding: '5px 10px',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    background: isSelected
                      ? 'rgba(14, 165, 233, 0.28)'
                      : 'rgba(30, 41, 59, 0.85)',
                    border: `1px solid ${isSelected ? '#38bdf8' : 'rgba(148, 163, 184, 0.35)'}`,
                    color: isSelected ? '#f8fafc' : '#cbd5e1',
                  }}
                >
                  Why Not {opt.label}?
                </button>
              );
            })}
          </div>
        )}

        {/* Headline + EV Delta + Frequency Delta */}
        <div
          style={{
            background: 'rgba(30, 41, 59, 0.72)',
            border: '1px solid rgba(56, 189, 248, 0.25)',
            borderRadius: 8,
            padding: 10,
            display: 'grid',
            gap: 8,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc' }}>
            {counterfactual.headline}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <div
              style={{
                flex: '1 1 120px',
                background: 'rgba(15, 23, 42, 0.85)',
                border: '1px solid rgba(248, 113, 113, 0.4)',
                borderRadius: 6,
                padding: '6px 8px',
                fontSize: 12,
              }}
            >
              <div style={{ color: '#94a3b8', fontWeight: 600 }}>EV Delta</div>
              <div style={{ color: counterfactual.evDeltaBb > 0 ? '#f87171' : '#f4f8ff', fontWeight: 700 }}>
                {counterfactual.evDeltaBb > 0 ? `-${counterfactual.evDeltaBb.toFixed(2)} BB` : '0.00 BB'}
              </div>
            </div>

            <div
              style={{
                flex: '1 1 140px',
                background: 'rgba(15, 23, 42, 0.85)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                borderRadius: 6,
                padding: '6px 8px',
                fontSize: 12,
              }}
            >
              <div style={{ color: '#94a3b8', fontWeight: 600 }}>Frequency Delta</div>
              <div style={{ color: '#38bdf8', fontWeight: 700 }}>
                {freqDeltaPct > 0 ? `+${freqDeltaPct.toFixed(1)}%` : `${freqDeltaPct.toFixed(1)}%`} ({counterfactual.chosenFreqPct.toFixed(1)}% Vs. {counterfactual.bestFreqPct.toFixed(1)}%)
              </div>
            </div>
          </div>

          {/* Suit Blocker & Unblocker Badges */}
          {counterfactual.blockers.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {counterfactual.blockers.map((blk, idx) => {
                const styleMeta = BLOCKER_CATEGORY_STYLES[blk.category] || BLOCKER_CATEGORY_STYLES.draw;
                return (
                  <span
                    key={`${blk.label}-${idx}`}
                    data-blocker-category={blk.category}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '4px 8px',
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 600,
                      background: styleMeta.bg,
                      border: `1px solid ${styleMeta.border}`,
                      color: styleMeta.color,
                    }}
                  >
                    <span>[{styleMeta.label}]</span>
                    <span style={{ color: '#f8fafc' }}>{blk.label}</span>
                    <span>({blk.impact >= 0 ? `+${blk.impact}` : blk.impact})</span>
                  </span>
                );
              })}
            </div>
          )}

          <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: '#cbd5e1' }}>
            {counterfactual.whyNotSummary}
          </p>
        </div>
          </>
        )}
      </div>

      {/* OOP Vs. IP Range Advantage, Nut Advantage & Equity-CDF Curve */}
      <div
        style={{
          background: 'rgba(30, 41, 59, 0.72)',
          border: '1px solid rgba(244, 248, 255, 0.3)',
          borderRadius: 8,
          padding: 10,
          display: 'grid',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
          <strong style={{ fontSize: 13, color: '#f4f8ff' }}>
            OOP Vs. IP Range Advantage &amp; Equity CDF
          </strong>
          <span style={{ fontSize: 12, color: '#cbd5e1' }}>
            Polarization Index: <strong style={{ color: '#38bdf8' }}>{cdf.polarizationIndex.toFixed(1)}</strong>
          </span>
        </div>

        {/* Dual Progress Bar: Range Advantage */}
        <div style={{ display: 'grid', gap: 4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#e2e8f0' }}>
            <span>
              OOP Avg Equity: <strong style={{ color: '#f4f8ff' }}>{cdf.oopAvgEquityPct.toFixed(1)}%</strong>
            </span>
            <span style={{ color: '#94a3b8', fontWeight: 600 }}>
              Range Edge: {cdf.rangeAdvantageLeader}
            </span>
            <span>
              IP Avg Equity: <strong style={{ color: '#38bdf8' }}>{cdf.ipAvgEquityPct.toFixed(1)}%</strong>
            </span>
          </div>
          <div
            style={{
              display: 'flex',
              height: 10,
              borderRadius: 6,
              overflow: 'hidden',
              background: '#0f172a',
              border: '1px solid rgba(148, 163, 184, 0.25)',
            }}
          >
            <div style={{ width: `${oopRangeWidth}%`, background: '#f4f8ff' }} />
            <div style={{ width: `${ipRangeWidth}%`, background: '#38bdf8' }} />
          </div>
        </div>

        {/* Dual Progress Bar: Nut Advantage */}
        <div style={{ display: 'grid', gap: 4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#e2e8f0' }}>
            <span>
              OOP Nut Share: <strong style={{ color: '#f4f8ff' }}>{cdf.oopNutSharePct.toFixed(1)}%</strong>
            </span>
            <span style={{ color: '#94a3b8', fontWeight: 600 }}>
              Nut Edge: {cdf.nutAdvantageLeader}
            </span>
            <span>
              IP Nut Share: <strong style={{ color: '#38bdf8' }}>{cdf.ipNutSharePct.toFixed(1)}%</strong>
            </span>
          </div>
          <div
            style={{
              display: 'flex',
              height: 10,
              borderRadius: 6,
              overflow: 'hidden',
              background: '#0f172a',
              border: '1px solid rgba(148, 163, 184, 0.25)',
            }}
          >
            <div style={{ width: `${oopNutWidth}%`, background: '#f4f8ff' }} />
            <div style={{ width: `${ipNutWidth}%`, background: '#0ea5e9' }} />
          </div>
        </div>

        {/* 10-Point Equity Distribution CDF Curve SVG */}
        <div style={{ display: 'grid', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontSize: 12 }}>
            <span style={{ color: '#cbd5e1', fontWeight: 600 }}>10-Point Equity Distribution CDF</span>
            <div style={{ display: 'flex', gap: 12 }}>
              <span style={{ color: '#38bdf8', fontWeight: 700 }}>● Hero / IP</span>
              <span style={{ color: '#f4f8ff', fontWeight: 700 }}>● OOP</span>
            </div>
          </div>

          <svg
            data-equity-cdf-svg="true"
            viewBox={`0 0 ${svgW} ${svgH}`}
            width="100%"
            role="img"
            aria-label="OOP Versus IP 10-Point Equity Distribution CDF Curve"
            style={{
              display: 'block',
              maxHeight: 165,
              background: 'rgba(15, 23, 42, 0.88)',
              borderRadius: 6,
              border: '1px solid rgba(148, 163, 184, 0.25)',
            }}
          >
            {[0, 25, 50, 75, 100].map((tick) => {
              const y = toY(tick);
              return (
                <g key={tick}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={svgW - padR}
                    y2={y}
                    stroke="rgba(148, 163, 184, 0.22)"
                    strokeWidth="1"
                  />
                  {tick % 50 === 0 && (
                    <text
                      x={padL - 5}
                      y={y + 4}
                      textAnchor="end"
                      fill="#94a3b8"
                      fontSize="12"
                    >
                      {tick}
                    </text>
                  )}
                </g>
              );
            })}

            {/* OOP Curve (Emerald) */}
            <polyline
              fill="none"
              stroke="#f4f8ff"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={oopPoints}
            />

            {/* Hero / IP Curve (Cyan) */}
            <polyline
              fill="none"
              stroke="#38bdf8"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={ipPoints}
            />

            {/* Data Points */}
            {cdf.buckets.map((b, i) => {
              const x = toX(i, cdf.buckets.length);
              return (
                <g key={b.equityThreshold}>
                  <circle cx={x} cy={toY(b.oopCumulativePct)} r="3" fill="#f4f8ff" />
                  <circle cx={x} cy={toY(b.ipCumulativePct)} r="3" fill="#38bdf8" />
                  {(i === 0 || i === 4 || i === 9) && (
                    <text
                      x={x}
                      y={svgH - 8}
                      textAnchor="middle"
                      fill="#94a3b8"
                      fontSize="12"
                    >
                      {b.equityThreshold}%
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
}

const ArenaCounterfactualWhyPanel = memo(ArenaCounterfactualWhyPanelComponent);
export default ArenaCounterfactualWhyPanel;
