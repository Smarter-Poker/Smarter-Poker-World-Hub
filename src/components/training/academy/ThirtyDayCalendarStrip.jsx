/**
 * ThirtyDayCalendarStrip.jsx
 * ═══════════════════════════════════════════════════════════════════════════
 * Interactive Day 1-30 visual roadmap strip inside /hub/training/academy.
 * Lets absolute beginners tap any day (1..30) to inspect that day's lessons
 * and open their current lesson or an assessment they have earned.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Award, Calendar, CheckCircle2, Lock, Play } from 'lucide-react';
import { academyCourseOrder } from '../../../lib/academy/courseOrder.mjs';
import { assessmentComplete, studyDays, studyDayComplete } from './studyCalendar.mjs';

function CalendarRow({ href, style, children }) {
  return href ? <Link href={href} style={style}>{children}</Link>
    : <div aria-disabled="true" style={style}>{children}</div>;
}

export default function ThirtyDayCalendarStrip({
  currentDay = 1,
  completedLessonIds = [],
  bestScores = {},
  courseOrder,
}) {
  const [selectedDay, setSelectedDay] = useState(Math.min(30, Math.max(1, Math.trunc(Number(currentDay)) || 1)));
  const userPickedRef = useRef(false);
  const order = useMemo(() => courseOrder || academyCourseOrder(completedLessonIds, bestScores), [courseOrder, completedLessonIds, bestScores]);
  const completedSet = useMemo(() => new Set(completedLessonIds), [completedLessonIds]);

  // Sync to learner's real server-loaded currentDay unless they manually selected another day
  useEffect(() => {
    if (!userPickedRef.current) {
      setSelectedDay(Math.min(30, Math.max(1, Math.trunc(Number(currentDay)) || 1)));
    }
  }, [currentDay]);

  const { lessons: selectedLessons, exams: selectedExams, phase: selectedPhase } = studyDays[selectedDay - 1];

  return (
    <section
      aria-labelledby="thirty-day-calendar-h"
      style={{
        padding: 18,
        borderRadius: 8,
        background: 'rgba(15, 23, 42, 0.72)',
        border: '1px solid rgba(148, 163, 184, 0.16)',
        display: 'grid',
        gap: 14,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Calendar size={18} color="#00D4FF" aria-hidden="true" />
          <h2 id="thirty-day-calendar-h" style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
            Interactive 30-Day Zero-To-Hero Calendar
          </h2>
        </div>
        <span style={{ fontSize: 12, color: '#94A3B8' }}>
          Choose A Day To View Its Lessons And Exams
        </span>
      </div>

      {/* 30-Day Interactive Grid */}
      <div
        role="tablist"
        aria-label="30-Day Curriculum Calendar"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(56px, 1fr))',
          gap: 6,
        }}
      >
        {studyDays.map(plan => {
          const { day, exams } = plan;
          const exam = exams.length > 0;
          const isComplete = studyDayComplete(plan, completedSet, bestScores);
          const isToday = day === currentDay;
          const isSelected = day === selectedDay;

          let bg = 'rgba(255,255,255,0.03)';
          let border = '1px solid rgba(148,163,184,0.18)';
          let color = '#CBD5E1';
          if (isComplete) {
            bg = 'rgba(189, 208, 226, 0.16)';
            border = '1px solid rgba(189, 208, 226, 0.45)';
            color = '#5B9DFF';
          } else if (isToday) {
            bg = 'rgba(0, 212, 255, 0.18)';
            border = '1px solid #00D4FF';
            color = '#E0F2FE';
          } else if (exam) {
            bg = 'rgba(56, 189, 248, 0.1)';
            border = '1px solid rgba(56, 189, 248, 0.32)';
            color = '#BAE6FD';
          }
          if (isSelected) {
            border = '2px solid #00D4FF';
          }

          return (
            <button
              key={day}
              id={`calendar-day-tab-${day}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-label={[`Day ${day}`, ...exams.map(item => item.title), isComplete && 'Complete'].filter(Boolean).join(', ')}
              aria-current={isToday ? 'date' : undefined}
              aria-controls="thirty-day-agenda-panel"
              onClick={() => {
                userPickedRef.current = true;
                setSelectedDay(day);
              }}
              style={{
                minHeight: 46,
                padding: '6px 4px',
                borderRadius: 6,
                border,
                background: bg,
                color,
                fontSize: 12,
                fontWeight: isSelected || isToday ? 800 : 700,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2,
              }}
            >
              <span>D{day}</span>
              {isComplete ? (
                <CheckCircle2 size={12} color="#BDD0E2" aria-hidden="true" />
              ) : exam ? (
                <Award size={12} color="#38BDF8" aria-hidden="true" />
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Selected Day Agenda Card */}
      <div
        id="thirty-day-agenda-panel"
        role="tabpanel"
        aria-labelledby={`calendar-day-tab-${selectedDay}`}
        style={{
          padding: 14,
          borderRadius: 6,
          background: '#06101F',
          border: '1px solid rgba(0, 212, 255, 0.22)',
          display: 'grid',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <strong style={{ fontSize: 14, color: '#F8FAFC' }}>
            Day {selectedDay} Mission · {selectedPhase.title}
          </strong>

        </div>

        <div style={{ display: 'grid', gap: 6 }}>
          {selectedLessons.map((lesson) => {
            const done = completedSet.has(lesson.id);
            const available = order.canReadLesson(lesson.id);
            return (
              <CalendarRow
                key={lesson.id}
                href={available ? `/hub/training/academy/${lesson.phaseId}/${lesson.courseId}?lesson=${lesson.id}` : null}
                style={{
                  minHeight: 44,
                  padding: '8px 12px',
                  borderRadius: 6,
                  border: done ? '1px solid rgba(189, 208, 226, 0.32)' : '1px solid rgba(148,163,184,0.18)',
                  background: done ? 'rgba(189, 208, 226, 0.08)' : 'rgba(255,255,255,0.03)',
                  color: '#F1F5F9',
                  textDecoration: 'none',
                  fontSize: 13,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  {done ? (
                    <CheckCircle2 size={15} color="#BDD0E2" aria-hidden="true" />
                  ) : !available ? <Lock size={14} aria-hidden="true" /> : (
                    <Play size={14} color="#00D4FF" aria-hidden="true" />
                  )}
                  <span>
                    Course {lesson.courseNumber}: {lesson.title}
                  </span>
                </span>
                <span style={{ fontSize: 12, color: '#00D4FF', fontWeight: 700, flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <span>{done ? 'Review' : available ? 'Start' : 'Locked'}</span>
                  {available && <ArrowRight size={12} aria-hidden="true" />}
                </span>
              </CalendarRow>
            );
          })}

          {selectedExams.map(selectedExam => (
            <CalendarRow key={selectedExam.id}
              href={order.canTakeAssessment(selectedExam.id) ? `/hub/training/academy/exam/${selectedExam.id}` : null}
              style={{
                minHeight: 44,
                padding: '8px 12px',
                borderRadius: 6,
                border: '1px solid rgba(56, 189, 248, 0.4)',
                background: 'rgba(56, 189, 248, 0.12)',
                color: '#BAE6FD',
                textDecoration: 'none',
                fontSize: 13,
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Award size={15} aria-hidden="true" />
                <span>{selectedExam.title}</span>
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span>{assessmentComplete(bestScores[selectedExam.id]) ? 'Review Exam' : order.canTakeAssessment(selectedExam.id) ? 'Open Exam' : 'Locked'}</span>
                {order.canTakeAssessment(selectedExam.id) ? <ArrowRight size={13} aria-hidden="true" /> : <Lock size={13} aria-hidden="true" />}
              </span>
            </CalendarRow>
          ))}
        </div>
      </div>
    </section>
  );
}
