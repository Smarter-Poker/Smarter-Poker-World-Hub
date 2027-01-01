/**
 * AcademyLiveReadinessCard.jsx
 * ===========================================================================
 * Live Table Readiness Score (0-100%) + Play-Credit Educational Bankroll &
 * Stop-Loss Planner rendered on /hub/training/academy.
 * ===========================================================================
 */

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BookMarked,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Gauge,
  Lock,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import { countLabel } from '../../../lib/format/countLabel.mjs';
import { courseHrefForTopic, lessonIdForTopic } from '../../../content/academy/lessonRegistry.mjs';

const BANKROLL_FORMATS = Object.freeze([
  {
    id: 'home-025-050',
    label: 'Home Game 0.25/0.50',
    singleBuyIn: '50 Credits (100BB)',
    stopLossCap: '150 Credits (3 Buy-Ins)',
    cushionTarget: '1,500 Credits (30 Buy-Ins)',
    guidance: 'Ideal Friendly Low-Stakes Environment For Practicing First Live Sessions.',
  },
  {
    id: 'cash-1-2',
    label: 'Live Cash 1/2',
    singleBuyIn: '200 Credits (100BB)',
    stopLossCap: '600 Credits (3 Buy-Ins)',
    cushionTarget: '6,000 Credits (30 Buy-Ins)',
    guidance: 'This example uses three buy-ins. Set a personal loss limit before play and stop when you reach it.',
  },
  {
    id: 'cash-1-3',
    label: 'Live Cash 1/3',
    singleBuyIn: '300 Credits (100BB)',
    stopLossCap: '900 Credits (3 Buy-Ins)',
    cushionTarget: '9,000 Credits (30 Buy-Ins)',
    guidance: 'The blinds are higher here. Stop if you feel tired or upset, even if you are still within your limit.',
  },
  {
    id: 'daily-mtt',
    label: 'Tournament Example',
    singleBuyIn: '100 Credits Per Entry',
    stopLossCap: '300 Credits (3 Entries Max)',
    cushionTarget: '3,000 Credits (30 Buy-Ins)',
    guidance: 'Higher-Variance Multi-Table Play - Set Your Re-Entry Limit Before Level 1 Starts.',
  },
]);

function resolveVerdictTier(scorePct, isGraduated) {
  if (isGraduated || scorePct >= 90) {
    return {
      title: 'Zero-To-Hero Graduate Ready',
      subtitle: 'Use Your Practice Results To Choose What To Review',
      accent: '#F4F8FF',
      badgeBg: 'rgba(244, 248, 255, 0.14)',
      badgeBorder: 'rgba(244, 248, 255, 0.42)',
      badgeText: '#F5F9FF',
    };
  }
  if (scorePct >= 65) {
    return {
      title: 'Live Table Practice',
      subtitle: 'Rehearse The First-Session Checklist With Play Credits',
      accent: '#00D4FF',
      badgeBg: 'rgba(0, 212, 255, 0.14)',
      badgeBorder: 'rgba(0, 212, 255, 0.42)',
      badgeText: '#BAE6FD',
    };
  }
  if (scorePct >= 35) {
    return {
      title: 'Home Game Ready',
      subtitle: 'Try Hosting A Play-Credit Practice Game',
      accent: '#38BDF8',
      badgeBg: 'rgba(56, 189, 248, 0.14)',
      badgeBorder: 'rgba(56, 189, 248, 0.4)',
      badgeText: '#BAE6FD',
    };
  }
  return {
    title: 'Building Basics',
    subtitle: 'Keep Drilling Phase 1-2 Fundamentals',
    accent: '#60A5FA',
    badgeBg: 'rgba(96, 165, 250, 0.14)',
    badgeBorder: 'rgba(96, 165, 250, 0.38)',
    badgeText: '#BAE6FD',
  };
}

export default function AcademyLiveReadinessCard({
  courseOrder,
  pillars = [],
  labSummary = null,
  summary = null,
  enrollment = null,
  highestUnlockedPhase = null,
  onOpenCheatSheet,
  onOpenWalkthrough = null,
}) {
  const [selectedFormatId, setSelectedFormatId] = useState('cash-1-2');
  const effectiveUnlockedPhase = Math.max(
    1,
    Number(highestUnlockedPhase ?? enrollment?.highestUnlockedPhase) || 1
  );
  const isPhase2Unlocked = effectiveUnlockedPhase >= 2;

  const metrics = useMemo(() => {
    const validPillars = Array.isArray(pillars) ? pillars : [];
    const pillarAvg =
      validPillars.length > 0
        ? validPillars.reduce((acc, p) => acc + Math.min(100, Math.max(0, Number(p?.scorePct) || 0)), 0) /
          validPillars.length
        : 0;

    const rawTiers = Array.isArray(labSummary?.feltLabTiersCleared)
      ? labSummary.feltLabTiersCleared
      : [];
    const clearedTiersCount = new Set(
      rawTiers.map((t) => Number(t)).filter((t) => t >= 1 && t <= 5)
    ).size;
    const feltLabPct = (clearedTiersCount / 5) * 100;

    const completedLessons = Math.max(0, Number(summary?.completedLessonsCount) || 0);
    const totalLessons = Math.max(1, Number(summary?.totalLessonsCount) || 100);
    const lessonsPct =
      typeof summary?.overallCompletionPct === 'number'
        ? Math.min(100, Math.max(0, summary.overallCompletionPct))
        : Math.min(100, Math.round((completedLessons / totalLessons) * 100));

    const scorePct = Math.min(
      100,
      Math.max(0, Math.round(pillarAvg * 0.6 + feltLabPct * 0.25 + lessonsPct * 0.15))
    );

    return {
      pillarAvg: Math.round(pillarAvg),
      clearedTiersCount,
      feltLabPct: Math.round(feltLabPct),
      completedLessons,
      totalLessons,
      lessonsPct: Math.round(lessonsPct),
      scorePct,
      isGraduated: Boolean(enrollment?.graduatedAt),
    };
  }, [pillars, labSummary, summary, enrollment]);

  const verdict = useMemo(
    () => resolveVerdictTier(metrics.scorePct, metrics.isGraduated),
    [metrics.scorePct, metrics.isGraduated]
  );

  const selectedFormat =
    BANKROLL_FORMATS.find((fmt) => fmt.id === selectedFormatId) || BANKROLL_FORMATS[1];

  return (
    <section
      aria-labelledby="live-readiness-heading"
      style={{
        padding: 20,
        borderRadius: 8,
        background:
          'linear-gradient(135deg, rgba(11, 18, 32, 0.96) 0%, rgba(6, 16, 31, 0.94) 100%)',
        border: '1px solid rgba(0, 212, 255, 0.3)',
        display: 'grid',
        gap: 16,
      }}
    >
      {/* Header & Live Readiness Score */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 14,
        }}
      >
        <div style={{ display: 'grid', gap: 6, flex: '1 1 280px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Gauge size={18} color="#00D4FF" aria-hidden="true" />
            <h2
              id="live-readiness-heading"
              style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#F8FAFC' }}
            >
              Live Table Readiness Score
            </h2>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                padding: '4px 10px',
                borderRadius: 6,
                background: verdict.badgeBg,
                border: `1px solid ${verdict.badgeBorder}`,
                color: verdict.badgeText,
                fontSize: 12,
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <CheckCircle2 size={13} color={verdict.accent} aria-hidden="true" />
              <span>{verdict.title}</span>
            </span>
            <span style={{ fontSize: 13, color: '#CBD5E1', fontWeight: 600 }}>
              {verdict.subtitle}
            </span>
          </div>
        </div>

        <div
          style={{
            padding: '10px 14px',
            borderRadius: 6,
            background: '#040D18',
            border: `1px solid ${verdict.badgeBorder}`,
            textAlign: 'right',
            minWidth: 118,
          }}
        >
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700, textTransform: 'uppercase' }}>
            Readiness
          </div>
          <strong style={{ fontSize: 24, fontWeight: 900, color: verdict.accent, lineHeight: 1.1 }}>
            {metrics.scorePct}%
          </strong>
        </div>
      </div>

      {/* Weighted Readiness Bar + 3 Metric Tiles */}
      <div style={{ display: 'grid', gap: 10 }}>
        <div
          role="progressbar"
          aria-label="Live table readiness score"
          aria-valuenow={metrics.scorePct}
          aria-valuemin={0}
          aria-valuemax={100}
          style={{
            height: 8,
            borderRadius: 6,
            background: 'rgba(148, 163, 184, 0.2)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${metrics.scorePct}%`,
              height: '100%',
              background: 'linear-gradient(90deg, #3B82F6 0%, #00D4FF 55%, #38BDF8 100%)',
            }}
          />
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 10,
          }}
        >
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 6,
              background: '#06101F',
              border: '1px solid rgba(148, 163, 184, 0.18)',
            }}
          >
            <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
              5-Pillar Average (60% Weight)
            </div>
            <strong style={{ fontSize: 15, color: '#F8FAFC' }}>{metrics.pillarAvg}%</strong>
          </div>

          <div
            style={{
              padding: '10px 12px',
              borderRadius: 6,
              background: '#06101F',
              border: '1px solid rgba(148, 163, 184, 0.18)',
            }}
          >
            <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
              Felt Lab Tiers (25% Weight)
            </div>
            <strong style={{ fontSize: 15, color: '#F4F8FF' }}>
              {metrics.clearedTiersCount} / 5 Cleared ({metrics.feltLabPct}%)
            </strong>
          </div>

          <div
            style={{
              padding: '10px 12px',
              borderRadius: 6,
              background: '#06101F',
              border: '1px solid rgba(148, 163, 184, 0.18)',
            }}
          >
            <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
              Curriculum Progress (15% Weight)
            </div>
            <strong style={{ fontSize: 15, color: '#38BDF8' }}>
              {countLabel(metrics.completedLessons, 'Lesson')} ({metrics.lessonsPct}%)
            </strong>
          </div>
        </div>
      </div>

      {/* Session Bankroll & Stop-Loss Planner */}
      <div
        style={{
          padding: 16,
          borderRadius: 6,
          background: '#06101F',
          border: '1px solid rgba(56, 189, 248, 0.26)',
          display: 'grid',
          gap: 12,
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Calculator size={16} color="#38BDF8" aria-hidden="true" />
            <strong style={{ fontSize: 14.5, color: '#F8FAFC' }}>
              Session Bankroll &amp; Stop-Loss Planner
            </strong>
          </div>
          <span
            style={{
              padding: '3px 8px',
              borderRadius: 4,
              background: 'rgba(56, 189, 248, 0.12)',
              border: '1px solid rgba(56, 189, 248, 0.3)',
              color: '#BAE6FD',
              fontSize: 12,
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <ShieldCheck size={13} color="#38BDF8" aria-hidden="true" />
            <span>Play-Credit Educational Bankroll Math</span>
          </span>
        </div>

        <div
          role="group"
          aria-label="Choose Game Format For Bankroll Math"
          style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}
        >
          {BANKROLL_FORMATS.map((fmt) => {
            const active = fmt.id === selectedFormat.id;
            return (
              <button
                key={fmt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedFormatId(fmt.id)}
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: active
                    ? '1px solid #00D4FF'
                    : '1px solid rgba(148, 163, 184, 0.28)',
                  background: active ? 'rgba(0, 212, 255, 0.16)' : '#0B1220',
                  color: active ? '#00D4FF' : '#CBD5E1',
                  fontSize: 12.5,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {fmt.label}
              </button>
            );
          })}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
            gap: 10,
          }}
        >
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 6,
              background: '#0B1220',
              border: '1px solid rgba(0, 212, 255, 0.24)',
            }}
          >
            <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
              {selectedFormat.id === 'daily-mtt' ? 'One Tournament Entry' : '100 BB Buy-In'}
            </div>
            <strong style={{ fontSize: 14.5, color: '#00D4FF', display: 'block', marginTop: 2 }}>
              {selectedFormat.singleBuyIn}
            </strong>
          </div>

          <div
            style={{
              padding: '10px 12px',
              borderRadius: 6,
              background: '#0B1220',
              border: '1px solid rgba(248, 113, 113, 0.3)',
            }}
          >
            <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
              {selectedFormat.id === 'daily-mtt' ? 'Example Entry Limit' : 'Example Loss Limit'}
            </div>
            <strong style={{ fontSize: 14.5, color: '#FCA5A5', display: 'block', marginTop: 2 }}>
              {selectedFormat.stopLossCap}
            </strong>
          </div>

          <div
            style={{
              padding: '10px 12px',
              borderRadius: 6,
              background: '#0B1220',
              border: '1px solid rgba(244, 248, 255, 0.3)',
            }}
          >
            <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
              Example Reserve
            </div>
            <strong style={{ fontSize: 14.5, color: '#BAE6FD', display: 'block', marginTop: 2 }}>
              {selectedFormat.cushionTarget}
            </strong>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <span style={{ fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.45 }}>
            {selectedFormat.guidance}
          </span>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Link
              href="/hub/poker-near-me/lobby"
              style={{
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 6,
                border: 'none',
                background: '#00D4FF',
                color: '#06101F',
                fontSize: 12.5,
                fontWeight: 900,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <MapPin size={14} color="#06101F" aria-hidden="true" />
              <span>Find Beginner-Friendly Live Poker Rooms Near You</span>
            </Link>

            {typeof onOpenWalkthrough === 'function' && (
              <button
                type="button"
                onClick={() => onOpenWalkthrough()}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 6,
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: 'rgba(56, 189, 248, 0.16)',
                  color: '#E0F2FE',
                  fontSize: 12.5,
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Compass size={14} color="#38BDF8" aria-hidden="true" />
                <span>Launch 6-Scene First Night Casino Walkthrough</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenCheatSheet?.()}
              style={{
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 6,
                border: '1px solid rgba(0, 212, 255, 0.38)',
                background: 'rgba(0, 212, 255, 0.14)',
                color: '#BAE6FD',
                fontSize: 12.5,
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <BookMarked size={14} color="#00D4FF" aria-hidden="true" />
              <span>Open Live Break Companion</span>
            </button>

            {courseOrder?.canReadLesson(lessonIdForTopic('before-your-first-visit')) ? (
              <Link
                href={courseHrefForTopic('before-your-first-visit')}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 6,
                  border: '1px solid rgba(244, 248, 255, 0.38)',
                  background: 'rgba(244, 248, 255, 0.14)',
                  color: '#BAE6FD',
                  fontSize: 12.5,
                  fontWeight: 800,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <ClipboardCheck size={14} color="#F4F8FF" aria-hidden="true" />
                <span>First Session Checklist</span>
              </Link>
            ) : (
              <span aria-disabled="true"
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 6,
                  border: '1px solid rgba(148, 163, 184, 0.34)',
                  background: 'rgba(148, 163, 184, 0.12)',
                  color: '#CBD5E1',
                  fontSize: 12.5,
                  fontWeight: 800,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Lock size={14} color="#94A3B8" aria-hidden="true" />
                <span>First Session Checklist · Locked</span>
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
