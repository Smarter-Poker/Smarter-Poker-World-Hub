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
      bg: 'rgba(251, 191, 36, 0.14)',
      border: 'rgba(251, 191, 36, 0.42)',
      text: '#FDE68A',
    };
  }
  return {
    label: 'Watch Area',
    bg: 'rgba(56, 189, 248, 0.14)',
    border: 'rgba(56, 189, 248, 0.38)',
    text: '#BAE6FD',
  };
}

export default function AcademyMasteryRadarCard({ progress = null }) {
  const arenaTheme = useClubArenaTableTheme();

  const pillarFreshness = useMemo(
    () => computePillarFreshness(progress),
    [progress]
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
                ? 'rgba(251, 191, 36, 0.14)'
                : 'rgba(74, 222, 128, 0.14)',
            border:
              refresherCount > 0
                ? '1px solid rgba(251, 191, 36, 0.42)'
                : '1px solid rgba(74, 222, 128, 0.4)',
            color: refresherCount > 0 ? '#FDE68A' : '#86EFAC',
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

      {/* 5-Pillar Freshness & Decay Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(205px, 1fr))',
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
              ? '#FBBF24'
              : '#4ADE80';

          return (
            <div
              key={pillar.pillarId}
              style={{
                padding: 12,
                borderRadius: 8,
                background: isDecayed
                  ? 'rgba(251, 191, 36, 0.07)'
                  : 'rgba(6, 12, 24, 0.78)',
                border: isDecayed
                  ? '1px solid rgba(251, 191, 36, 0.45)'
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
                          ? '#FDE68A'
                          : '#86EFAC',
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
                  <span>Mastery: {pillar.scorePct}%</span>
                  {pillar.daysSinceActivity !== null && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <Clock size={11} aria-hidden="true" />
                      {pillar.daysSinceActivity === 0
                        ? 'Active Today'
                        : `${countLabel(pillar.daysSinceActivity, 'Day')} Ago`}
                    </span>
                  )}
                  {pillar.dueReviewCount > 0 && (
                    <span style={{ color: '#FDE68A', fontWeight: 700 }}>
                      · {countLabel(pillar.dueReviewCount, 'Due Card')}
                    </span>
                  )}
                </div>
              </div>

              {isDecayed ? (
                <Link
                  href={pillar.refresherHref}
                  style={{
                    minHeight: 36,
                    padding: '0 10px',
                    borderRadius: 6,
                    background: 'rgba(251, 191, 36, 0.16)',
                    border: '1px solid rgba(251, 191, 36, 0.45)',
                    color: '#FDE68A',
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
                  <span>90-Sec Refresher →</span>
                </Link>
              ) : (
                <Link
                  href={pillar.refresherHref}
                  style={{
                    minHeight: 34,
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
                          fontSize: 11.5,
                          fontWeight: 800,
                        }}
                      >
                        {sev.label}
                      </span>
                      <span style={{ fontSize: 11.5, color: '#94A3B8', fontWeight: 700 }}>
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
                      minHeight: 36,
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
            ? 'linear-gradient(135deg, rgba(74, 222, 128, 0.14) 0%, rgba(6, 16, 31, 0.94) 60%, rgba(0, 212, 255, 0.12) 100%)'
            : 'linear-gradient(135deg, rgba(0, 212, 255, 0.1) 0%, rgba(6, 16, 31, 0.94) 65%)',
          border: isClubArenaUnlocked
            ? '1px solid rgba(74, 222, 128, 0.45)'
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
              color: isClubArenaUnlocked ? '#86EFAC' : '#38BDF8',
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
                  borderRadius: '50%',
                  background:
                    arenaTheme?.feltGradient ||
                    'linear-gradient(135deg, #166534 0%, #14532d 100%)',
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

        <Link
          href="/hub/club-arena"
          style={{
            minHeight: 46,
            padding: '0 18px',
            borderRadius: 8,
            background: isClubArenaUnlocked ? '#4ADE80' : '#00D4FF',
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
        </Link>
      </div>
    </section>
  );
}
