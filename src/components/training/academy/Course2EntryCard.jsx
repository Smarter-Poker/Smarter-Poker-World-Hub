/**
 * Course2EntryCard.jsx
 * ===========================================================================
 * The Academy home's entry to Course 2: From First Session To Winning Player
 * (Days 31-60). Graduates of Course 1 see their Course 2 progress and the next
 * step; everyone else sees what Course 2 teaches and that it opens with the
 * Day 30 graduation. Progress comes from the server snapshot
 * (progress.course2, built by src/lib/academy/course2.server.mjs).
 * ===========================================================================
 */

import React from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, GraduationCap, Lock } from 'lucide-react';
import {
  COURSE2,
  COURSE2_UNITS,
  course2DiamondRewardTotal,
} from '../../../content/academy/course2/course2Curriculum.mjs';
import { course2EntryAction } from '../../../lib/academy/course2Display.mjs';
import { countLabel } from '../../../lib/format/countLabel.mjs';

export default function Course2EntryCard({ graduated = false, summary = null, compact = false }) {
  const action = course2EntryAction({ graduated, summary });
  const total = summary?.totalLessons || COURSE2_UNITS.reduce((sum, unit) => sum + unit.lessons.length, 0);
  const done = Number(summary?.completedLessonsCount || 0);
  const headingId = compact ? 'academy-course2-roadmap-h' : 'academy-course2-entry-h';
  return (
    <section
      aria-labelledby={headingId}
      data-academy-course2-entry=""
      data-course2-unlocked={graduated ? 'true' : 'false'}
      style={{
        padding: compact ? 14 : 18,
        borderRadius: 8,
        background: 'rgba(11, 18, 32, 0.92)',
        border: graduated ? '1px solid rgba(125, 211, 252, 0.42)' : '1px solid rgba(56, 189, 248, 0.3)',
        display: 'grid',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
        <GraduationCap size={14} aria-hidden="true" />
        <span>{COURSE2.daysLabel}</span>
      </div>
      <h2 id={headingId} style={{ margin: 0, fontSize: compact ? 16 : 19, fontWeight: 800, color: '#F8FAFC' }}>
        {COURSE2.title}
      </h2>
      {!compact && (
        <p style={{ margin: 0, fontSize: 13, color: '#CBD5E1', lineHeight: 1.5 }}>
          Your First Session Was The Start. Course 2 Covers Bankroll, Hand Reading, Tournaments, A First Look At Pot-Limit Omaha, And The Habits That Keep You Improving.
        </p>
      )}
      {!compact && (
        <ol style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4, fontSize: 13, color: '#E2E8F0' }}>
          {COURSE2_UNITS.map((unit) => (
            <li key={unit.id}>
              <strong>{`Unit ${unit.letter}: `}</strong>{unit.title}
            </li>
          ))}
        </ol>
      )}
      <p style={{ margin: 0, fontSize: 12.5, color: '#BAE6FD', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        {graduated ? <CheckCircle2 size={14} aria-hidden="true" /> : <Lock size={14} aria-hidden="true" />}
        <span>
          {graduated
            ? `${done} Of ${countLabel(total, 'Lesson')} Complete · Up To ${countLabel(course2DiamondRewardTotal().total, 'Diamond')}`
            : 'Opens When You Pass The Day 30 Capstone'}
        </span>
      </p>
      <Link
        href={action.href}
        data-course2-entry-action=""
        style={{
          minHeight: 44,
          padding: '0 16px',
          borderRadius: 8,
          background: graduated ? '#00D4FF' : 'rgba(56, 189, 248, 0.14)',
          color: graduated ? '#06101F' : '#E0F2FE',
          border: graduated ? 'none' : '1px solid rgba(56, 189, 248, 0.4)',
          fontWeight: 800,
          textDecoration: 'none',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          justifySelf: 'start',
        }}
      >
        <span>{action.label}</span>
        <ArrowRight size={15} aria-hidden="true" />
      </Link>
    </section>
  );
}
