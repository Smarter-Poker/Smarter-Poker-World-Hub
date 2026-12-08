/**
 * AcademyAttemptHistoryCard.jsx
 * ===========================================================================
 * Sleek #SMARTERDESIGN card showing recent server-graded Academy quiz & exam
 * attempts with visual score progression, Passed/Review status pills, and
 * 1-tap Shareable Milestone Cards (/api/og/academy-certificate?milestone=...)
 * for passed Phase Boss Exams (phase-1..phase-5) and Felt Lab Champion.
 * ===========================================================================
 */

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Award,
  BarChart3,
  Check,
  CheckCircle2,
  ExternalLink,
  Share2,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  ACADEMY_PHASES,
  CAPSTONE_EXAM,
  getCourseById,
  getPhaseById,
} from '../../../content/academy/curriculum';
import { countLabel } from '../../../lib/format/countLabel.mjs';
import { shareOrCopy } from '../../../lib/academy/shareUtils';

const SHAREABLE_PHASE_SLUGS = new Set([
  'phase-1',
  'phase-2',
  'phase-3',
  'phase-4',
  'phase-5',
]);

function formatAttemptLabel(attempt) {
  const type = attempt?.assessmentType || '';
  const targetId = attempt?.targetId || '';

  if (type === 'capstone' || targetId === 'capstone') {
    return CAPSTONE_EXAM.title;
  }
  if (type === 'placement' || targetId === 'placement') {
    return '60-Second Placement Diagnostic';
  }
  if (type === 'warmup' || targetId === 'warmup') {
    return 'Mistake Vault Warm-Up';
  }
  if (type === 'phase_exam' || SHAREABLE_PHASE_SLUGS.has(targetId)) {
    const phase = getPhaseById(targetId);
    return phase ? `Phase ${phase.number} Boss Exam: ${phase.examTitle}` : `Boss Exam (${targetId})`;
  }
  const course = getCourseById(targetId);
  if (course) {
    const suffix = type === 'course_testout' ? 'Rapid Test-Out' : 'Course Quiz';
    return `Course ${course.number} ${suffix}: ${course.title}`;
  }
  return targetId || 'Academy Assessment';
}

function formatShortDate(iso) {
  if (!iso) return 'Recent';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Recent';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function resolveMilestoneSlug(row) {
  const key = String(row?.milestone_key || '').trim().toLowerCase();
  const badge = String(row?.badge_slug || '').trim().toLowerCase();

  if (key === 'academy_felt_lab_champion' || badge === 'felt-lab-champion') {
    return {
      slug: 'felt-lab-champion',
      title: 'Felt Lab Champion',
      subtitle: 'Tier 5 Training-Wheels-Off Mastery',
    };
  }

  for (const phase of ACADEMY_PHASES) {
    if (key === phase.rewardActionKey || badge === phase.badgeSlug || key === phase.id) {
      return {
        slug: phase.id,
        title: `Phase ${phase.number} Boss Cleared`,
        subtitle: phase.badgeName,
      };
    }
  }
  return null;
}

function buildMilestoneSharePath(slug, playerName, scorePct) {
  const safeName = encodeURIComponent(String(playerName || 'Academy Player').trim() || 'Academy Player');
  const params = [`milestone=${encodeURIComponent(slug)}`, `name=${safeName}`];
  if (typeof scorePct === 'number' && Number.isFinite(scorePct) && scorePct > 0) {
    params.push(`score=${Math.round(scorePct)}`);
  }
  return `/api/og/academy-certificate?${params.join('&')}`;
}

export default function AcademyAttemptHistoryCard({
  courseOrder,
  recentAttempts = [],
  milestones = [],
  bestScoresByTarget = {},
  playerName = 'Academy Player',
}) {
  const [copiedSlug, setCopiedSlug] = useState('');
  const [shareMethod, setShareMethod] = useState('clipboard');

  const safeAttempts = useMemo(
    () => (Array.isArray(recentAttempts) ? recentAttempts : []),
    [recentAttempts]
  );

  const visibleAttempts = useMemo(() => safeAttempts.slice(0, 8), [safeAttempts]);

  // Build chronological score history per targetId so repeated tries display e.g. "60% -> 80% -> 100%"
  const trajectoryByTarget = useMemo(() => {
    const grouped = {};
    for (let i = safeAttempts.length - 1; i >= 0; i -= 1) {
      const a = safeAttempts[i];
      if (!a?.targetId || typeof a.scorePct !== 'number') continue;
      if (!grouped[a.targetId]) grouped[a.targetId] = [];
      grouped[a.targetId].push(Math.round(a.scorePct));
    }
    return grouped;
  }, [safeAttempts]);

  // Collect all shareable Phase Boss Exam (phase-1..phase-5) & Felt Lab Champion milestones
  const shareableMilestones = useMemo(() => {
    const bySlug = new Map();

    // Seed best passed score per phase from authoritative bestScoresByTarget (survives >12 attempts)
    const bestPhaseScores = {};
    if (bestScoresByTarget && typeof bestScoresByTarget === 'object') {
      for (const slug of SHAREABLE_PHASE_SLUGS) {
        const record = bestScoresByTarget[slug];
        if (record?.passed && typeof record.scorePct === 'number' && Number.isFinite(record.scorePct)) {
          bestPhaseScores[slug] = Math.round(Number(record.scorePct));
        }
      }
    }

    // Also merge any passed score from recentAttempts (taking the higher value)
    for (const a of safeAttempts) {
      if (a?.passed && SHAREABLE_PHASE_SLUGS.has(a.targetId)) {
        const prev = bestPhaseScores[a.targetId];
        const score = Math.round(Number(a.scorePct) || 0);
        if (score > 0 && (prev == null || score > prev)) {
          bestPhaseScores[a.targetId] = score;
        }
      }
    }

    for (const m of Array.isArray(milestones) ? milestones : []) {
      const resolved = resolveMilestoneSlug(m);
      if (!resolved) continue;
      bySlug.set(resolved.slug, {
        ...resolved,
        scorePct: bestPhaseScores[resolved.slug] ?? null,
        awardedAt: m.awarded_at || null,
      });
    }

    for (const [slug, scorePct] of Object.entries(bestPhaseScores)) {
      if (!bySlug.has(slug)) {
        const phase = getPhaseById(slug);
        bySlug.set(slug, {
          slug,
          title: phase ? `Phase ${phase.number} Boss Cleared` : slug,
          subtitle: phase ? phase.badgeName : 'Phase Boss Passed',
          scorePct,
          awardedAt: null,
        });
      }
    }

    return [...bySlug.values()];
  }, [milestones, safeAttempts, bestScoresByTarget]);

  async function handleCopyShareLink(slug, scorePct, milestoneTitle = '') {
    if (typeof window === 'undefined') return;
    const sharePath = buildMilestoneSharePath(slug, playerName, scorePct);
    const fullUrl = `${window.location.origin}${sharePath}`;
    const scorePart =
      typeof scorePct === 'number' && Number.isFinite(scorePct) && scorePct > 0
        ? ` (${Math.round(scorePct)}%)`
        : '';
    const title = milestoneTitle
      ? `Smarter.Poker Academy Milestone: ${milestoneTitle}`
      : 'Smarter.Poker Zero-To-Hero Academy Milestone';
    const text = `I unlocked ${milestoneTitle || 'a Zero-To-Hero Poker Academy milestone'}${scorePart} on Smarter.Poker!`;
    const result = await shareOrCopy({ title, text, url: fullUrl });
    if (result?.cancelled) {
      return;
    }
    if (result?.ok) {
      setShareMethod(result.method || 'clipboard');
      setCopiedSlug(slug);
      setTimeout(() => {
        setCopiedSlug((prev) => (prev === slug ? '' : prev));
      }, 2200);
    } else {
      window.open(sharePath, '_blank', 'noopener,noreferrer');
    }
  }

  return (
    <section
      aria-labelledby="attempt-history-h"
      style={{
        padding: 20,
        borderRadius: 8,
        background: 'rgba(11, 18, 32, 0.88)',
        border: '1px solid rgba(56, 189, 248, 0.28)',
        display: 'grid',
        gap: 16,
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <BarChart3 size={18} color="#00D4FF" aria-hidden="true" />
          <h2
            id="attempt-history-h"
            style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#F8FAFC' }}
          >
            Assessment Score History &amp; Shareable Milestones
          </h2>
        </div>

        <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
          {visibleAttempts.length > 0
            ? `${countLabel(visibleAttempts.length, 'Recent Attempt')} Recorded · ${countLabel(shareableMilestones.length, 'Shareable Milestone')}`
            : 'Server-Graded Quiz & Boss Exam Ledger'}
        </span>
      </div>

      {/* Shareable Milestones Strip */}
      {shareableMilestones.length > 0 && (
        <div
          style={{
            padding: 14,
            borderRadius: 6,
            background: '#06101F',
            border: '1px solid rgba(0, 212, 255, 0.28)',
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
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.07em',
                color: '#00D4FF',
              }}
            >
              <Trophy size={14} aria-hidden="true" />
              <span>Earned Milestone Cards Ready To Share</span>
            </span>
            <span style={{ fontSize: 12, color: '#94A3B8' }}>
              1200x630 Verified OpenGraph Social Cards
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
              gap: 10,
            }}
          >
            {shareableMilestones.map((item) => {
              const sharePath = buildMilestoneSharePath(item.slug, playerName, item.scorePct);
              const isCopied = copiedSlug === item.slug;
              return (
                <div
                  key={item.slug}
                  style={{
                    padding: 12,
                    borderRadius: 6,
                    background: '#0B1220',
                    border: '1px solid rgba(74, 222, 128, 0.34)',
                    display: 'grid',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div style={{ display: 'grid', gap: 2 }}>
                      <strong style={{ fontSize: 13.5, color: '#F8FAFC' }}>{item.title}</strong>
                      <span style={{ fontSize: 12, color: '#94A3B8' }}>{item.subtitle}</span>
                    </div>
                    {item.scorePct != null && (
                      <span
                        style={{
                          padding: '3px 8px',
                          borderRadius: 4,
                          background: 'rgba(74, 222, 128, 0.14)',
                          border: '1px solid rgba(74, 222, 128, 0.4)',
                          color: '#86EFAC',
                          fontSize: 12,
                          fontWeight: 800,
                          flexShrink: 0,
                        }}
                      >
                        {item.scorePct}%
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => handleCopyShareLink(item.slug, item.scorePct, item.title)}
                      style={{
                        flex: 1,
                        minHeight: 40,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: isCopied
                          ? '1px solid rgba(74, 222, 128, 0.5)'
                          : '1px solid rgba(0, 212, 255, 0.42)',
                        background: isCopied
                          ? 'rgba(74, 222, 128, 0.16)'
                          : 'rgba(0, 212, 255, 0.14)',
                        color: isCopied ? '#86EFAC' : '#BAE6FD',
                        fontSize: 12,
                        fontWeight: 800,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                      }}
                    >
                      {isCopied ? (
                        <Check size={14} aria-hidden="true" />
                      ) : (
                        <Share2 size={14} aria-hidden="true" />
                      )}
                      <span>
                        {isCopied
                          ? shareMethod === 'native'
                            ? 'Shared!'
                            : 'Link Copied!'
                          : 'Share Milestone Card'}
                      </span>
                    </button>

                    <a
                      href={sharePath}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Preview ${item.title} Milestone Card`}
                      style={{
                        minHeight: 40,
                        padding: '0 10px',
                        borderRadius: 6,
                        border: '1px solid rgba(148, 163, 184, 0.28)',
                        background: '#06101F',
                        color: '#CBD5E1',
                        fontSize: 12,
                        fontWeight: 700,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <ExternalLink size={13} aria-hidden="true" />
                      <span>Preview</span>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Recent Attempts List OR Empty State */}
      {visibleAttempts.length === 0 ? (
        <div
          style={{
            padding: 16,
            borderRadius: 6,
            background: '#06101F',
            border: '1px solid rgba(148, 163, 184, 0.22)',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Award size={18} color="#38BDF8" style={{ flexShrink: 0 }} aria-hidden="true" />
            <span style={{ fontSize: 13.5, color: '#CBD5E1', fontWeight: 600 }}>
              No Graded Quizzes Or Boss Exams Logged Yet - Complete Your First Course Quiz To Track Score Growth And Unlock Shareable Milestone Cards.
            </span>
          </div>

          <Link
            href={courseOrder?.canTakeAssessment('course-1-1') ? '/hub/training/academy/exam/course-1-1' : courseOrder?.next.href || '/hub/poker-academy'}
            style={{
              minHeight: 44,
              padding: '0 14px',
              borderRadius: 6,
              background: 'rgba(0, 212, 255, 0.14)',
              border: '1px solid rgba(0, 212, 255, 0.38)',
              color: '#BAE6FD',
              fontSize: 12.5,
              fontWeight: 800,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
            }}
          >
            {courseOrder?.canTakeAssessment('course-1-1') ? 'Open Course 1.1 Quiz' : 'Continue Course'}
          </Link>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {visibleAttempts.map((attempt, idx) => {
            const pct = Math.max(0, Math.min(100, Math.round(Number(attempt.scorePct) || 0)));
            const passed = Boolean(attempt.passed);
            const label = formatAttemptLabel(attempt);
            const dateText = formatShortDate(attempt.gradedAt);
            const scoresForTarget = trajectoryByTarget[attempt.targetId] || [pct];
            const showTrend = scoresForTarget.length > 1;
            const trendText = scoresForTarget.slice(-3).map((s) => `${s}%`).join(' -> ');
            const isPhaseShareable =
              passed &&
              (attempt.assessmentType === 'phase_exam' || SHAREABLE_PHASE_SLUGS.has(attempt.targetId)) &&
              SHAREABLE_PHASE_SLUGS.has(attempt.targetId);
            const isCopied = copiedSlug === attempt.targetId;

            return (
              <div
                key={`${attempt.targetId || 'attempt'}-${attempt.gradedAt || idx}-${idx}`}
                style={{
                  padding: '12px 14px',
                  borderRadius: 6,
                  background: '#06101F',
                  border: passed
                    ? '1px solid rgba(74, 222, 128, 0.28)'
                    : '1px solid rgba(248, 113, 113, 0.28)',
                  display: 'grid',
                  gap: 8,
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
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                    <strong style={{ fontSize: 13.5, color: '#F8FAFC' }}>{label}</strong>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 4,
                        background: passed
                          ? 'rgba(74, 222, 128, 0.14)'
                          : 'rgba(248, 113, 113, 0.14)',
                        border: passed
                          ? '1px solid rgba(74, 222, 128, 0.42)'
                          : '1px solid rgba(248, 113, 113, 0.42)',
                        color: passed ? '#86EFAC' : '#FCA5A5',
                        fontSize: 12,
                        fontWeight: 800,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      {passed ? (
                        <CheckCircle2 size={12} aria-hidden="true" />
                      ) : (
                        <XCircle size={12} aria-hidden="true" />
                      )}
                      <span>{passed ? 'Passed' : 'Review'}</span>
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, fontSize: 12, color: '#94A3B8' }}>
                    {typeof attempt.correctCount === 'number' && typeof attempt.totalCount === 'number' && (
                      <span style={{ color: '#CBD5E1', fontWeight: 700 }}>
                        {attempt.correctCount}/{attempt.totalCount} Correct
                      </span>
                    )}
                    <strong style={{ color: passed ? '#4ADE80' : '#FCA5A5', fontSize: 13 }}>
                      {pct}%
                    </strong>
                    <span>{dateText}</span>
                  </div>
                </div>

                {/* Score Bar + Optional Multi-Attempt Trend + Inline Share Button */}
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                  <div
                    role="progressbar"
                    aria-label={`${label} Score`}
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    style={{
                      flex: '1 1 180px',
                      height: 8,
                      borderRadius: 4,
                      background: 'rgba(148, 163, 184, 0.18)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${pct}%`,
                        height: '100%',
                        background: passed
                          ? 'linear-gradient(90deg, #00D4FF 0%, #4ADE80 100%)'
                          : 'linear-gradient(90deg, #F87171 0%, #FCA5A5 100%)',
                      }}
                    />
                  </div>

                  {showTrend && (
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: '#BAE6FD',
                        flexShrink: 0,
                      }}
                    >
                      Trend: {trendText}
                    </span>
                  )}

                  {isPhaseShareable && (
                    <button
                      type="button"
                      onClick={() => handleCopyShareLink(attempt.targetId, pct, label)}
                      style={{
                        minHeight: 36,
                        padding: '0 10px',
                        borderRadius: 6,
                        border: isCopied
                          ? '1px solid rgba(74, 222, 128, 0.45)'
                          : '1px solid rgba(0, 212, 255, 0.38)',
                        background: isCopied
                          ? 'rgba(74, 222, 128, 0.14)'
                          : 'rgba(0, 212, 255, 0.12)',
                        color: isCopied ? '#86EFAC' : '#BAE6FD',
                        fontSize: 12,
                        fontWeight: 800,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        flexShrink: 0,
                      }}
                    >
                      {isCopied ? <Check size={13} aria-hidden="true" /> : <Share2 size={13} aria-hidden="true" />}
                      <span>
                        {isCopied
                          ? shareMethod === 'native'
                            ? 'Shared!'
                            : 'Link Copied!'
                          : 'Share Milestone Card'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
