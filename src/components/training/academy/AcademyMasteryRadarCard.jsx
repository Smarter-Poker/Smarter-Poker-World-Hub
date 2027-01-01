/**
 * AcademyMasteryRadarCard.jsx
 * ===========================================================================
 * Command Center Mastery Intelligence widget for /hub/training/academy:
 *   1. Mastery Freshness & Decay Radar across all 5 Academy pillars
 *      with 1-click "90-Sec Refresher ->" links for decayed/due pillars.
 *   2. Plain-English Leak Pattern Diagnosis synthesized from real attempts,
 *      Mistake Vault cards, Beginner Leak Radar, and lab runs.
 *   3. Club Arena First-Table Handoff Card showing the player's synced
 *      Club Arena felt/control theme badge and 1-click launch to /hub/club-arena.
 * ===========================================================================
 */

import React, { useMemo } from 'react';
import { assessmentScoreLabel } from '../../../lib/academy/assessmentSummary.mjs';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  computePillarFreshness,
  diagnoseBehavioralLeaks,
} from '../../../lib/academy/masteryIntelligence';
import { useClubArenaTableTheme } from '../../../lib/academy/useClubArenaTableTheme';
import { countLabel } from '../../../lib/format/countLabel.mjs';

function humanizeThemeToken(raw, fallback) {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return fallback;
  return cleaned
    .split(/[_\-\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

function getSeverityStyle(severity) {
  if (severity === 'high') {
    return {
      label: 'High Priority',
      bg: 'rgba(248, 113, 113, 0.14)',
      border: 'rgba(248, 113, 113, 0.42)',
      text: '#FCA5A5',
    };
  }
  if (severity === 'medium') {
    return {
      label: 'Medium Priority',
      bg: 'rgba(56, 189, 248, 0.14)',
      border: 'rgba(56, 189, 248, 0.42)',
      text: '#BAE6FD',
    };
  }
  return {
    label: 'Watch Area',
    bg: 'rgba(56, 189, 248, 0.14)',
    border: 'rgba(56, 189, 248, 0.38)',
    text: '#BAE6FD',
  };
}

const RADAR_AXES = Object.freeze([
  { id: 'rules', label: 'Rules', shortLabel: 'Rules' },
  { id: 'etiquette', label: 'Lingo & Etiquette', shortLabel: 'Lingo & Etiquette' },
  { id: 'preflop_math', label: 'Preflop & Math', shortLabel: 'Preflop & Math' },
  { id: 'postflop', label: 'Postflop Tactics', shortLabel: 'Postflop Tactics' },
  { id: 'winning_mindset', label: 'Exploits & Mindset', shortLabel: 'Exploits & Mindset' },
]);

const RADAR_CX = 180;
const RADAR_CY = 152;
const RADAR_MAX_R = 96;
const RADAR_RINGS = Object.freeze([25, 50, 85, 100]);

function radarVertex(axisIndex, pct, radiusScale = RADAR_MAX_R) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const angleRad = ((-90 + axisIndex * 72) * Math.PI) / 180;
  const r = (clamped / 100) * radiusScale;
  return {
    x: Number((RADAR_CX + r * Math.cos(angleRad)).toFixed(2)),
    y: Number((RADAR_CY + r * Math.sin(angleRad)).toFixed(2)),
  };
}

function buildPentagonPoints(pct) {
  return RADAR_AXES.map((_, idx) => {
    const pt = radarVertex(idx, pct);
    return `${pt.x},${pt.y}`;
  }).join(' ');
}

export default function AcademyMasteryRadarCard({ progress = null }) {
  const arenaTheme = useClubArenaTableTheme();

  const pillarFreshness = useMemo(
    () => computePillarFreshness(progress),
    [progress]
  );

  const radarData = useMemo(() => {
    const byId = new Map();
    for (const p of pillarFreshness) {
      const key = String(p.pillarId || p.id || '').toLowerCase();
      byId.set(key, p);
    }
    return RADAR_AXES.map((axis, idx) => {
      const match = byId.get(axis.id) || pillarFreshness[idx] || null;
      const scorePct = Math.max(0, Math.min(100, Math.round(Number(match?.scorePct) || 0)));
      const vertex = radarVertex(idx, scorePct);
      const outer = radarVertex(idx, 100);
      const labelPos = radarVertex(idx, 124);
      return {
        ...axis,
        scorePct,
        vertex,
        outer,
        labelPos,
      };
    });
  }, [pillarFreshness]);

  const livePolygonPoints = useMemo(
    () => radarData.map((d) => `${d.vertex.x},${d.vertex.y}`).join(' '),
    [radarData]
  );

  const behavioralLeaks = useMemo(
    () => diagnoseBehavioralLeaks(progress),
    [progress]
  );

  const refresherCount = useMemo(
    () =>
      pillarFreshness.filter(
        (p) => p.needsRefresher || (p.scorePct > 0 && p.freshnessPct < 80)
      ).length,
    [pillarFreshness]
  );

  const feltLabTiersClearedCount = useMemo(() => {
    const fromSummary = Number(progress?.summary?.feltLabTiersClearedCount);
    if (Number.isFinite(fromSummary) && fromSummary >= 0) return fromSummary;
    const arr = progress?.labSummary?.feltLabTiersCleared;
    return Array.isArray(arr) ? arr.length : 0;
  }, [progress]);

  const isClubArenaUnlocked = feltLabTiersClearedCount >= 2;
  const feltName = humanizeThemeToken(
    arenaTheme?.tableId || arenaTheme?.themeId,
    'Classic Green'
  );
  const controlThemeName = humanizeThemeToken(
    arenaTheme?.actionControls?.themeKey || arenaTheme?.buttonId,
    'Classic White'
  );

  return (
    <section
      id="pillars-h"
      aria-labelledby="mastery-radar-heading"
      style={{
        padding: 20,
        borderRadius: 8,
        background:
          'linear-gradient(135deg, rgba(11, 18, 32, 0.94) 0%, rgba(15, 23, 42, 0.88) 100%)',
        border: '1px solid rgba(0, 212, 255, 0.28)',
        display: 'grid',
        gap: 18,
      }}
    >
      {/* Header Row */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <div style={{ display: 'grid', gap: 3 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              fontSize: 12,
              fontWeight: 800,
              color: '#00D4FF',
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
            }}
          >
            <Activity size={14} aria-hidden="true" />
            <span>Mastery Intelligence · Spaced Retention &amp; Leak Diagnosis</span>
          </div>
          <h2
            id="mastery-radar-heading"
            style={{ margin: 0, fontSize: 18, fontWeight: 900, color: '#F8FAFC' }}
          >
            Mastery Freshness &amp; Decay Radar
          </h2>
        </div>

        <span
          style={{
            padding: '5px 10px',
            borderRadius: 6,
            background:
              refresherCount > 0
                ? 'rgba(56, 189, 248, 0.14)'
                : 'rgba(244, 248, 255, 0.14)',
            border:
              refresherCount > 0
                ? '1px solid rgba(56, 189, 248, 0.42)'
                : '1px solid rgba(244, 248, 255, 0.4)',
            color: refresherCount > 0 ? '#BAE6FD' : '#F4F8FF',
            fontSize: 12,
            fontWeight: 800,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          {refresherCount > 0 ? (
            <RefreshCw size={13} aria-hidden="true" />
          ) : (
            <CheckCircle2 size={13} aria-hidden="true" />
          )}
          <span>
            {refresherCount > 0
              ? `${countLabel(refresherCount, 'Pillar')} Ready For Refresher`
              : 'All Active Pillars Fresh'}
          </span>
        </span>
      </div>

      <section aria-label="Reading And Assessment Results">
        <p>Reading Completion · {progress?.summary?.overallCompletionPct || 0}%</p>
        <p>First Official Submissions · {assessmentScoreLabel(progress?.assessedMastery?.first)}</p>
        <p>Best Official Submissions · {assessmentScoreLabel(progress?.assessedMastery?.best)}</p>
      </section>
      {/* 5-Axis SVG Pentagon Radar + 5-Pillar Freshness & Decay Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
          gap: 16,
          alignItems: 'stretch',
        }}
      >
        <div
          style={{
            padding: 14,
            borderRadius: 8,
            background: 'rgba(6, 12, 24, 0.84)',
            border: '1px solid rgba(0, 212, 255, 0.26)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <svg
            viewBox="0 0 360 304"
            role="img"
            aria-label="5-Axis Mastery Pentagon Radar Across Rules, Lingo And Etiquette, Preflop And Math, Postflop Tactics, And Exploits And Mindset"
            style={{ width: '100%', maxWidth: 360, height: 'auto', display: 'block', overflow: 'visible' }}
          >
            {/* Concentric Grid Pentagons at 25%, 50%, 85% (Graduation Target), 100% */}
            {RADAR_RINGS.map((ringPct) => {
              const isGradRing = ringPct === 85;
              return (
                <polygon
                  key={`ring-${ringPct}`}
                  points={buildPentagonPoints(ringPct)}
                  fill={ringPct === 100 ? 'rgba(15, 23, 42, 0.45)' : 'none'}
                  stroke={isGradRing ? '#F4F8FF' : 'rgba(148, 163, 184, 0.26)'}
                  strokeWidth={isGradRing ? '1.6' : '1'}
                  strokeDasharray={isGradRing ? '5 4' : undefined}
                />
              );
            })}

            {/* Axis Spokes */}
            {radarData.map((axis) => (
              <line
                key={`spoke-${axis.id}`}
                x1={RADAR_CX}
                y1={RADAR_CY}
                x2={axis.outer.x}
                y2={axis.outer.y}
                stroke="rgba(148, 163, 184, 0.28)"
                strokeWidth="1"
              />
            ))}

            {/* Ring Scale Labels */}
            <text x={RADAR_CX + 4} y={RADAR_CY - RADAR_MAX_R * 0.5 + 3} fill="#94A3B8" fontSize="9" fontWeight="700">
              50%
            </text>
            <text x={RADAR_CX + 4} y={RADAR_CY - RADAR_MAX_R * 0.85 - 3} fill="#F4F8FF" fontSize="9.5" fontWeight="800">
              85% Pass
            </text>

            {/* Live Mastery Filled Polygon */}
            <polygon
              points={livePolygonPoints}
              fill="rgba(0, 212, 255, 0.22)"
              stroke="#00D4FF"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />

            {/* Vertex Nodes & Axis Labels */}
            {radarData.map((axis, idx) => {
              const anchor =
                idx === 0
                  ? 'middle'
                  : idx === 1 || idx === 2
                    ? 'start'
                    : 'end';
              const dx = idx === 1 || idx === 2 ? 4 : idx === 3 || idx === 4 ? -4 : 0;
              const dy = idx === 0 ? -6 : idx === 2 || idx === 3 ? 10 : 2;
              return (
                <g key={`node-${axis.id}`}>
                  <circle
                    cx={axis.vertex.x}
                    cy={axis.vertex.y}
                    r="4.5"
                    fill="#00D4FF"
                    stroke="#06101F"
                    strokeWidth="1.8"
                  />
                  <text
                    x={axis.labelPos.x + dx}
                    y={axis.labelPos.y + dy}
                    textAnchor={anchor}
                    fill="#F8FAFC"
                    fontSize="10.5"
                    fontWeight="800"
                  >
                    {axis.shortLabel}
                  </text>
                  <text
                    x={axis.labelPos.x + dx}
                    y={axis.labelPos.y + dy + 13}
                    textAnchor={anchor}
                    fill={axis.scorePct >= 85 ? '#F4F8FF' : '#00D4FF'}
                    fontSize="10"
                    fontWeight="800"
                  >
                    {axis.scorePct}%
                  </text>
                </g>
              );
            })}
          </svg>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
              gap: 12,
              fontSize: 12,
              color: '#CBD5E1',
              fontWeight: 700,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span
                aria-hidden="true"
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 3,
                  background: 'rgba(0, 212, 255, 0.35)',
                  border: '1.5px solid #00D4FF',
                }}
              />
              <span>Combined Readiness</span>
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span
                aria-hidden="true"
                style={{
                  width: 14,
                  height: 0,
                  borderTop: '2px dashed #F4F8FF',
                }}
              />
              <span style={{ color: '#F4F8FF' }}>85% Graduation Ring</span>
            </span>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
            gap: 10,
          }}
        >
        {pillarFreshness.map((pillar) => {
          const hasStarted = pillar.scorePct > 0 || pillar.daysSinceActivity !== null;
          const isDecayed =
            pillar.needsRefresher || (hasStarted && pillar.freshnessPct < 80);
          const barColor = !hasStarted
            ? 'rgba(148, 163, 184, 0.35)'
            : isDecayed
              ? '#38BDF8'
              : '#F4F8FF';

          return (
            <div
              key={pillar.pillarId}
              style={{
                padding: 12,
                borderRadius: 8,
                background: isDecayed
                  ? 'rgba(56, 189, 248, 0.07)'
                  : 'rgba(6, 12, 24, 0.78)',
                border: isDecayed
                  ? '1px solid rgba(56, 189, 248, 0.45)'
                  : '1px solid rgba(148, 163, 184, 0.18)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div style={{ display: 'grid', gap: 6 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12.5,
                  }}
                >
                  <strong style={{ color: '#F8FAFC' }}>{pillar.name}</strong>
                  <span
                    style={{
                      fontWeight: 800,
                      color: !hasStarted
                        ? '#94A3B8'
                        : isDecayed
                          ? '#BAE6FD'
                          : '#F4F8FF',
                    }}
                  >
                    {hasStarted ? `${pillar.freshnessPct}%` : 'New'}
                  </span>
                </div>

                <div
                  role="progressbar"
                  aria-label={`${pillar.name} Freshness`}
                  aria-valuenow={pillar.freshnessPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  style={{
                    height: 6,
                    borderRadius: 4,
                    background: 'rgba(148, 163, 184, 0.2)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${hasStarted ? pillar.freshnessPct : 0}%`,
                      height: '100%',
                      background: barColor,
                      transition: 'width 0.25s ease',
                    }}
                  />
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    color: '#94A3B8',
                  }}
                >
                  <span>Combined Readiness: {pillar.scorePct}%</span>
                  {pillar.daysSinceActivity !== null && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <Clock size={11} aria-hidden="true" />
                      {pillar.daysSinceActivity === 0
                        ? 'Active Today'
                        : `${countLabel(pillar.daysSinceActivity, 'Day')} Ago`}
                    </span>
                  )}
                  {pillar.dueReviewCount > 0 && (
                    <span style={{ color: '#BAE6FD', fontWeight: 700 }}>
                      · {countLabel(pillar.dueReviewCount, 'Due Card')}
                    </span>
                  )}
                </div>
              </div>

              {isDecayed ? (
                <Link
                  href={pillar.refresherHref}
                  style={{
                    minHeight: 44,
                    padding: '0 10px',
                    borderRadius: 6,
                    background: 'rgba(56, 189, 248, 0.16)',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    color: '#BAE6FD',
                    fontSize: 12,
                    fontWeight: 800,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                  }}
                >
                  <Zap size={12} aria-hidden="true" />
                  <span>90-Sec Refresher</span>
                  <ArrowRight size={12} aria-hidden="true" />
                </Link>
              ) : (
                <Link
                  href={pillar.refresherHref}
                  style={{
                    minHeight: 44,
                    padding: '0 10px',
                    borderRadius: 6,
                    background: 'rgba(255, 255, 255, 0.04)',
                    border: '1px solid rgba(148, 163, 184, 0.2)',
                    color: '#CBD5E1',
                    fontSize: 12,
                    fontWeight: 700,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                  }}
                >
                  <span>{hasStarted ? 'Review Pillar' : 'Start Pillar'}</span>
                  <ArrowRight size={12} aria-hidden="true" />
                </Link>
              )}
            </div>
          );
        })}
        </div>
      </div>

      {/* Plain-English Leak Pattern Diagnosis */}
      <div
        style={{
          padding: 14,
          borderRadius: 8,
          background: 'rgba(6, 12, 24, 0.78)',
          border: '1px solid rgba(56, 189, 248, 0.24)',
          display: 'grid',
          gap: 10,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <AlertTriangle size={15} color="#38BDF8" aria-hidden="true" />
            <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 800, color: '#F8FAFC' }}>
              Plain-English Leak Pattern Diagnosis
            </h3>
          </div>
          <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
            {behavioralLeaks.length > 0
              ? `${countLabel(behavioralLeaks.length, 'Priority Leak')} Detected`
              : 'Evidence-Based Habit Scanner'}
          </span>
        </div>

        {behavioralLeaks.length === 0 ? (
          <p style={{ margin: 0, fontSize: 12.5, color: '#94A3B8', lineHeight: 1.5 }}>
            No Behavioral Leaks Flagged Yet. Complete Quizzes, Mistake Vault Warm-Ups, Or Interactive Lab Runs To Unlock Personalized Habit Fixes.
          </p>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: 10,
            }}
          >
            {behavioralLeaks.map((leak) => {
              const sev = getSeverityStyle(leak.severity);
              return (
                <div
                  key={leak.id}
                  style={{
                    padding: 12,
                    borderRadius: 6,
                    background: '#0B1220',
                    border: `1px solid ${sev.border}`,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'grid', gap: 6 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: 4,
                          background: sev.bg,
                          border: `1px solid ${sev.border}`,
                          color: sev.text,
                          fontSize: 12,
                          fontWeight: 800,
                        }}
                      >
                        {sev.label}
                      </span>
                      <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
                        {leak.source === 'lab'
                          ? 'Lab Drill'
                          : leak.source === 'assessment'
                            ? 'Quiz Signal'
                            : leak.source === 'mistake_vault'
                              ? 'Mistake Vault'
                              : 'Leak Radar'}
                      </span>
                    </div>
                    <strong style={{ fontSize: 13.5, color: '#F8FAFC' }}>{leak.title}</strong>
                    <p style={{ margin: 0, fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.45 }}>
                      {leak.habitDescription}
                    </p>
                  </div>

                  <Link
                    href={leak.reviewHref}
                    style={{
                      minHeight: 44,
                      padding: '0 10px',
                      borderRadius: 6,
                      background: 'rgba(0, 212, 255, 0.12)',
                      border: '1px solid rgba(0, 212, 255, 0.36)',
                      color: '#BAE6FD',
                      fontSize: 12,
                      fontWeight: 800,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                    }}
                  >
                    <span>Fix This Habit Now</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Club Arena First-Table Handoff Card */}
      <div
        style={{
          padding: 16,
          borderRadius: 8,
          background: isClubArenaUnlocked
            ? 'linear-gradient(135deg, rgba(244, 248, 255, 0.14) 0%, rgba(6, 16, 31, 0.94) 60%, rgba(0, 212, 255, 0.12) 100%)'
            : 'linear-gradient(135deg, rgba(0, 212, 255, 0.1) 0%, rgba(6, 16, 31, 0.94) 65%)',
          border: isClubArenaUnlocked
            ? '1px solid rgba(244, 248, 255, 0.45)'
            : '1px solid rgba(0, 212, 255, 0.3)',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 14,
        }}
      >
        <div style={{ display: 'grid', gap: 6, flex: '1 1 320px' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              fontWeight: 800,
              color: isClubArenaUnlocked ? '#F4F8FF' : '#38BDF8',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
            }}
          >
            {isClubArenaUnlocked ? (
              <ShieldCheck size={14} aria-hidden="true" />
            ) : (
              <Sparkles size={14} aria-hidden="true" />
            )}
            <span>
              {isClubArenaUnlocked
                ? `First-Table Ready · ${countLabel(feltLabTiersClearedCount, 'Felt Lab Tier')} Cleared`
                : `Club Arena Graduation Handoff · ${feltLabTiersClearedCount}/2 Felt Lab Tiers`}
            </span>
          </div>

          <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 900, color: '#F8FAFC' }}>
            Take Your Table Look To Club Arena
          </h3>

          <p style={{ margin: 0, fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.5 }}>
            {isClubArenaUnlocked
              ? 'Your Felt Lab Decisions And Synced Table Theme Are Ready For Play-Credit Tables Inside Smarter.Poker Club Arena.'
              : 'Your Exact Felt Skin, Card Backs, And Action Controls Stay Synced 1:1 Between The Academy Felt Lab And Club Arena.'}
          </p>

          {/* Synced Club Arena Felt & Control Theme Badge */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 2 }}>
            <span
              style={{
                padding: '4px 10px',
                borderRadius: 6,
                background: '#06101F',
                border: '1px solid rgba(0, 212, 255, 0.35)',
                color: '#E0F2FE',
                fontSize: 12,
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: 4,
                  background:
                    arenaTheme?.feltGradient ||
                    'linear-gradient(135deg, #075985 0%, #0c4a6e 100%)',
                  border: '1px solid rgba(255, 255, 255, 0.45)',
                  flexShrink: 0,
                }}
              />
              <Palette size={12} color="#00D4FF" aria-hidden="true" />
              <span>
                Synced Theme: {feltName} · {controlThemeName}
              </span>
            </span>
          </div>
        </div>

        <a
          href="/hub/club-arena"
          style={{
            minHeight: 46,
            padding: '0 18px',
            borderRadius: 8,
            background: isClubArenaUnlocked ? '#F4F8FF' : '#00D4FF',
            color: '#06101F',
            fontWeight: 900,
            fontSize: 13.5,
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
            whiteSpace: 'nowrap',
          }}
        >
          <span>Launch Club Arena</span>
          <ArrowRight size={15} aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}
