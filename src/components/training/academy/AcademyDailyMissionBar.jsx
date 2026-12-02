/**
 * AcademyDailyMissionBar.jsx
 * ===========================================================================
 * Adaptive 3-Step Daily Habit Loop on /hub/training/academy:
 *   Step 1 (2 Min): Mistake Vault Review
 *   Step 2 (8 Min): Next Micro-Lesson
 *   Step 3 (5 Min): Hands-On Lab / Felt Lab
 * Identifies the learner's weakest unlocked pillar and tracks loop completion.
 * ===========================================================================
 */

import React, { useMemo } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Brain,
  CheckCircle2,
  Flame,
  Gamepad2,
  Target,
} from 'lucide-react';
import { ACADEMY_PHASES } from '../../../content/academy/curriculum';
import { countLabel } from '../../../lib/format/countLabel.mjs';

export default function AcademyDailyMissionBar({
  pillars = [],
  nextLesson = null,
  dueWarmupCount = 0,
  highestUnlockedPhase = 1,
  labSummary = null,
  completedLessonsCount = 0,
}) {
  const weakestUnlockedPillar = useMemo(() => {
    const unlocked = (pillars || []).filter((p) => {
      const phase = ACADEMY_PHASES.find((ph) => ph.id === p.phaseId);
      return phase && phase.number <= highestUnlockedPhase;
    });
    if (unlocked.length === 0) return null;
    return [...unlocked].sort((a, b) => (a.scorePct || 0) - (b.scorePct || 0))[0];
  }, [pillars, highestUnlockedPhase]);

  const targetPhase = useMemo(() => {
    if (!weakestUnlockedPillar) return ACADEMY_PHASES[0];
    return ACADEMY_PHASES.find((p) => p.id === weakestUnlockedPillar.phaseId) || ACADEMY_PHASES[0];
  }, [weakestUnlockedPillar]);

  const firstCourse = targetPhase?.courses?.[0] || ACADEMY_PHASES[0].courses[0];
  const totalLabRuns = Math.max(0, Number(labSummary?.totalLabRuns) || 0);
  const safeDueCount = Math.max(0, Number(dueWarmupCount) || 0);
  const safeCompletedLessons = Math.max(0, Number(completedLessonsCount) || 0);

  const step1Done = safeDueCount === 0 && safeCompletedLessons > 0;
  const step2Done = safeCompletedLessons >= 100;
  const step3Done = totalLabRuns > 0;
  const completedStepsCount = (step1Done ? 1 : 0) + (step2Done ? 1 : 0) + (step3Done ? 1 : 0);

  const resolvedNextLesson = nextLesson || {
    phaseId: 'phase-1',
    courseId: 'course-1-1',
    id: 'lesson-1-1-1',
    title: 'The 52-Card Deck & Why All 4 Suits Are Equal',
  };

  return (
    <section
      aria-label="Today's 15-Minute Daily Habit Loop"
      style={{
        padding: '16px 18px',
        borderRadius: 8,
        background:
          'linear-gradient(135deg, rgba(0, 212, 255, 0.1) 0%, rgba(11, 18, 32, 0.94) 100%)',
        border: '1px solid rgba(0, 212, 255, 0.28)',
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
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <Target size={18} color="#00D4FF" aria-hidden="true" />
          <strong style={{ fontSize: 15, color: '#F8FAFC' }}>
            Today&apos;S 3-Step Daily Habit Loop (15 Min)
          </strong>
          <span
            style={{
              padding: '3px 9px',
              borderRadius: 6,
              background:
                completedStepsCount >= 2
                  ? 'rgba(74, 222, 128, 0.14)'
                  : 'rgba(0, 212, 255, 0.14)',
              border:
                completedStepsCount >= 2
                  ? '1px solid rgba(74, 222, 128, 0.4)'
                  : '1px solid rgba(0, 212, 255, 0.36)',
              color: completedStepsCount >= 2 ? '#86EFAC' : '#BAE6FD',
              fontSize: 12,
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            {completedStepsCount >= 2 && <CheckCircle2 size={12} color="#4ADE80" aria-hidden="true" />}
            <span>Daily Loop Progress: {completedStepsCount}/3 Complete</span>
          </span>
        </div>

        {weakestUnlockedPillar && (
          <span
            style={{
              fontSize: 12,
              color: '#BAE6FD',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <Flame size={13} color="#38BDF8" aria-hidden="true" />
            <span>
              Priority Pillar: {weakestUnlockedPillar.name} ({weakestUnlockedPillar.scorePct || 0}%)
            </span>
          </span>
        )}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: 10,
        }}
      >
        {/* Step 1 (2 Min): Mistake Vault Review */}
        {step1Done ? (
          <a
            href="#mistake-vault"
            style={{
              minHeight: 62,
              padding: '10px 14px',
              borderRadius: 6,
              background: '#06101F',
              border: '1px solid rgba(74, 222, 128, 0.42)',
              color: '#F8FAFC',
              textDecoration: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <div>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  color: '#4ADE80',
                  textTransform: 'uppercase',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <CheckCircle2 size={13} color="#4ADE80" aria-hidden="true" />
                <span>Step 1 (2 Min) · Mistake Vault</span>
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: '#86EFAC', marginTop: 3 }}>
                Vault Clear!
              </div>
            </div>
            <CheckCircle2 size={16} color="#4ADE80" style={{ flexShrink: 0 }} aria-hidden="true" />
          </a>
        ) : (
          <a
            href="#mistake-vault"
            style={{
              minHeight: 62,
              padding: '10px 14px',
              borderRadius: 6,
              background: '#06101F',
              border:
                safeDueCount > 0
                  ? '1px solid rgba(248, 113, 113, 0.4)'
                  : '1px solid rgba(56, 189, 248, 0.34)',
              color: '#F8FAFC',
              textDecoration: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <div>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  color: safeDueCount > 0 ? '#FCA5A5' : '#38BDF8',
                  textTransform: 'uppercase',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Brain size={13} aria-hidden="true" />
                <span>Step 1 (2 Min) · Mistake Vault</span>
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 3 }}>
                {countLabel(safeDueCount, 'Card')} Due
              </div>
            </div>
            <ArrowRight
              size={15}
              color={safeDueCount > 0 ? '#FCA5A5' : '#38BDF8'}
              style={{ flexShrink: 0 }}
              aria-hidden="true"
            />
          </a>
        )}

        {/* Step 2 (8 Min): Next Micro-Lesson */}
        <Link
          href={`/hub/training/academy/${resolvedNextLesson.phaseId}/${resolvedNextLesson.courseId}?lesson=${resolvedNextLesson.id}`}
          style={{
            minHeight: 62,
            padding: '10px 14px',
            borderRadius: 6,
            background: '#06101F',
            border: step2Done
              ? '1px solid rgba(74, 222, 128, 0.42)'
              : '1px solid rgba(0, 212, 255, 0.36)',
            color: '#F8FAFC',
            textDecoration: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <div>
            <div
              style={{
                fontSize: 12,
                fontWeight: 800,
                color: step2Done ? '#4ADE80' : '#00D4FF',
                textTransform: 'uppercase',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              {step2Done ? (
                <CheckCircle2 size={13} color="#4ADE80" aria-hidden="true" />
              ) : (
                <BookOpen size={13} aria-hidden="true" />
              )}
              <span>Step 2 (8 Min) · Next Micro-Lesson</span>
            </div>
            <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 3 }}>
              {resolvedNextLesson.title}
            </div>
          </div>
          <ArrowRight
            size={15}
            color={step2Done ? '#4ADE80' : '#00D4FF'}
            style={{ flexShrink: 0 }}
            aria-hidden="true"
          />
        </Link>

        {/* Step 3 (5 Min): Hands-On Lab / Felt Lab */}
        <Link
          href={`/hub/training/academy/${targetPhase.id}/${firstCourse.id}?tab=lab`}
          style={{
            minHeight: 62,
            padding: '10px 14px',
            borderRadius: 6,
            background: '#06101F',
            border: step3Done
              ? '1px solid rgba(74, 222, 128, 0.42)'
              : '1px solid rgba(56, 189, 248, 0.34)',
            color: '#F8FAFC',
            textDecoration: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <div>
            <div
              style={{
                fontSize: 12,
                fontWeight: 800,
                color: step3Done ? '#4ADE80' : '#38BDF8',
                textTransform: 'uppercase',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              {step3Done ? (
                <CheckCircle2 size={13} color="#4ADE80" aria-hidden="true" />
              ) : (
                <Gamepad2 size={13} aria-hidden="true" />
              )}
              <span>Step 3 (5 Min) · Hands-On Lab / Felt Lab</span>
            </div>
            <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 3 }}>
              {firstCourse.labTitle}
              {step3Done
                ? ` · ${countLabel(totalLabRuns, 'Run')} Logged`
                : ` · Felt Lab Tier ${targetPhase.feltLabTier}`}
            </div>
          </div>
          <ArrowRight
            size={15}
            color={step3Done ? '#4ADE80' : '#38BDF8'}
            style={{ flexShrink: 0 }}
            aria-hidden="true"
          />
        </Link>
      </div>
    </section>
  );
}
