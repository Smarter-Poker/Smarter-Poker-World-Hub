/**
 * AcademyDailyMissionBar.jsx
 * ═══════════════════════════════════════════════════════════════════════════
 * Adaptive Daily 15-Minute Focus Strip on /hub/training/academy.
 * Identifies the learner's weakest of the 5 Readiness Pillars, pairs it with
 * their next uncompleted lesson and Mistake Vault due count, and gives 1-tap
 * deep links into today's highest-EV study actions.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useMemo } from 'react';
import Link from 'next/link';
import { ArrowRight, Compass, Flame, Gamepad2, Target } from 'lucide-react';
import { ACADEMY_PHASES } from '../../../content/academy/curriculum';

export default function AcademyDailyMissionBar({
  pillars = [],
  nextLesson = null,
  dueWarmupCount = 0,
  highestUnlockedPhase = 1,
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

  return (
    <section
      aria-label="Today's 15-Minute Study Mission"
      style={{
        padding: '16px 18px',
        borderRadius: 8,
        background: 'linear-gradient(135deg, rgba(0, 212, 255, 0.1) 0%, rgba(15, 23, 42, 0.9) 100%)',
        border: '1px solid rgba(0, 212, 255, 0.28)',
        display: 'grid',
        gap: 12,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Target size={18} color="#00D4FF" aria-hidden="true" />
          <strong style={{ fontSize: 15, color: '#F8FAFC' }}>
            Today&apos;S Adaptive 15-Minute Mission
          </strong>
        </div>
        {weakestUnlockedPillar && (
          <span style={{ fontSize: 12, color: '#BAE6FD', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Flame size={13} color="#38BDF8" aria-hidden="true" />
            Priority Pillar: {weakestUnlockedPillar.name} ({weakestUnlockedPillar.scorePct || 0}%)
          </span>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
        {nextLesson && (
          <Link
            href={`/hub/training/academy/${nextLesson.phaseId}/${nextLesson.courseId}?lesson=${nextLesson.id}`}
            style={{
              minHeight: 54,
              padding: '10px 14px',
              borderRadius: 6,
              background: '#06101F',
              border: '1px solid rgba(0, 212, 255, 0.34)',
              color: '#F8FAFC',
              textDecoration: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
                Step 1 · Next Micro-Lesson
              </div>
              <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>{nextLesson.title}</div>
            </div>
            <ArrowRight size={15} color="#00D4FF" style={{ flexShrink: 0 }} aria-hidden="true" />
          </Link>
        )}

        <Link
          href={`/hub/training/academy/${targetPhase.id}/${firstCourse.id}?tab=lab`}
          style={{
            minHeight: 54,
            padding: '10px 14px',
            borderRadius: 6,
            background: '#06101F',
            border: '1px solid rgba(74, 222, 128, 0.32)',
            color: '#F8FAFC',
            textDecoration: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <div>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#4ADE80', textTransform: 'uppercase', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Gamepad2 size={12} aria-hidden="true" /> Step 2 · Hands-On Lab
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>{firstCourse.labTitle}</div>
          </div>
          <ArrowRight size={15} color="#4ADE80" style={{ flexShrink: 0 }} aria-hidden="true" />
        </Link>

        <Link
          href={`/hub/training/academy/felt-lab?tier=${targetPhase.feltLabTier}`}
          style={{
            minHeight: 54,
            padding: '10px 14px',
            borderRadius: 6,
            background: '#06101F',
            border: '1px solid rgba(56, 189, 248, 0.32)',
            color: '#F8FAFC',
            textDecoration: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <div>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Compass size={12} aria-hidden="true" /> Step 3 · Guided Felt Practice
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>
              Felt Lab Tier {targetPhase.feltLabTier}
              {dueWarmupCount > 0 ? ` · ${dueWarmupCount} Review Due` : ' · 5 Guided Hands'}
            </div>
          </div>
          <ArrowRight size={15} color="#38BDF8" style={{ flexShrink: 0 }} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
