/**
 * BeginnerLeakRadarCard.jsx
 * ===========================================================================
 * Compact #SMARTERDESIGN metallic card displaying the learner's Top 3 weak
 * beginner concepts from server-verified Mistake Vault and assessment data,
 * paired with direct remedial Lesson and Interactive Lab links.
 * ===========================================================================
 */

import React from 'react';
import Link from 'next/link';
import { AlertCircle, BookOpen, CheckCircle2, Gamepad2, Radar } from 'lucide-react';
import { countLabel } from '../../../lib/format/countLabel.mjs';

export default function BeginnerLeakRadarCard({ leaks = [], courseOrder }) {
  const topLeaks = Array.isArray(leaks) ? leaks.slice(0, 3) : [];

  return (
    <section
      aria-labelledby="beginner-leak-radar-h"
      style={{
        padding: 20,
        borderRadius: 8,
        background: 'rgba(11, 18, 32, 0.88)',
        border: '1px solid rgba(56, 189, 248, 0.28)',
        display: 'grid',
        gap: 14,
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Radar size={18} color="#00D4FF" aria-hidden="true" />
          <h2
            id="beginner-leak-radar-h"
            style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#F8FAFC' }}
          >
            Beginner Leak Radar (Top 3 Focus Areas)
          </h2>
        </div>
        <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
          {topLeaks.length > 0
            ? `${countLabel(topLeaks.length, 'Priority Leak')} Ranked By Mistake Vault Misses`
            : 'Live Mistake Vault Diagnostics'}
        </span>
      </div>

      {topLeaks.length === 0 ? (
        <div
          style={{
            padding: 16,
            borderRadius: 6,
            background: '#06101F',
            border: '1px solid rgba(125, 211, 252, 0.3)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <CheckCircle2 size={18} color="#7DD3FC" style={{ flexShrink: 0 }} aria-hidden="true" />
            <span style={{ fontSize: 13.5, color: '#E2E8F0', fontWeight: 600 }}>
              No Active Beginner Leaks Detected - Take A Course Quiz Or Boss Exam To Populate Your Radar
            </span>
          </div>
          <Link
            href={courseOrder?.canTakeAssessment('course-1-1') ? '/hub/training/academy/exam/course-1-1' : courseOrder?.next.href || '/hub/poker-academy'}
            style={{
              minHeight: 44,
              padding: '0 14px',
              borderRadius: 6,
              background: 'rgba(0, 212, 255, 0.14)',
              border: '1px solid rgba(0, 212, 255, 0.36)',
              color: '#BAE6FD',
              fontSize: 12.5,
              fontWeight: 700,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
            }}
          >
            {courseOrder?.canTakeAssessment('course-1-1') ? 'Open Course 1 Quiz' : 'Continue Course'}
          </Link>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: 12,
          }}
        >
          {topLeaks.map((leak, idx) => {
            const rankNum = leak.rank || idx + 1;
            const available = leak.reviewLessonId && courseOrder?.canReadLesson(leak.reviewLessonId);
            const courseHref = available && leak.courseHref ? leak.courseHref : courseOrder?.next.href || '/hub/poker-academy';
            const labAvailable = courseOrder?.hasCompletedLesson?.(leak.reviewLessonId);
            const labHref = labAvailable
              ? leak.labHref || leak.practiceHref || '/hub/poker-academy?tab=practice' : '/hub/poker-academy?tab=practice';
            return (
              <div
                key={leak.conceptTag || `leak-${rankNum}`}
                style={{
                  padding: 14,
                  borderRadius: 6,
                  background: '#06101F',
                  border: '1px solid rgba(248, 113, 113, 0.3)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ display: 'grid', gap: 6 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        color: '#38BDF8',
                        textTransform: 'uppercase',
                      }}
                    >
                      Focus #{rankNum}
                    </span>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 4,
                        background: 'rgba(248, 113, 113, 0.14)',
                        border: '1px solid rgba(248, 113, 113, 0.36)',
                        color: '#FCA5A5',
                        fontSize: 12,
                        fontWeight: 800,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <AlertCircle size={12} aria-hidden="true" />
                      {countLabel(leak.missCount || 1, 'Miss', 'Misses')}
                    </span>
                  </div>

                  <strong style={{ fontSize: 15, color: '#F8FAFC', lineHeight: 1.3 }}>
                    {leak.label}
                  </strong>

                  <div style={{ fontSize: 12.5, color: '#94A3B8', lineHeight: 1.4 }}>
                    {leak.reviewLessonTitle || 'Review Core Concept'}
                    {leak.courseNumber ? ` · Course ${leak.courseNumber}` : ''}
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <Link
                    href={courseHref}
                    style={{
                      flex: '1 1 110px',
                      minHeight: 44,
                      padding: '0 10px',
                      borderRadius: 6,
                      background: 'rgba(0, 212, 255, 0.14)',
                      border: '1px solid rgba(0, 212, 255, 0.35)',
                      color: '#BAE6FD',
                      fontSize: 12.5,
                      fontWeight: 700,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                    }}
                  >
                    <BookOpen size={14} aria-hidden="true" />
                    <span>{available ? 'Review Lesson' : 'Continue Course'}</span>
                  </Link>

                  <Link
                    href={labHref}
                    style={{
                      flex: '1 1 100px',
                      minHeight: 44,
                      padding: '0 10px',
                      borderRadius: 6,
                      background: 'rgba(125, 211, 252, 0.12)',
                      border: '1px solid rgba(125, 211, 252, 0.34)',
                      color: '#BAE6FD',
                      fontSize: 12.5,
                      fontWeight: 700,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                    }}
                  >
                    <Gamepad2 size={14} aria-hidden="true" />
                    <span>{labAvailable ? 'Drill Lab' : 'Open Practice'}</span>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
