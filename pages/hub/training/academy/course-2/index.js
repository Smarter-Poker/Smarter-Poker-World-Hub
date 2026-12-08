/**
 * POKER ACADEMY COURSE 2 - OVERVIEW
 * ═══════════════════════════════════════════════════════════════════════════
 * Route: /hub/training/academy/course-2
 *
 * Course 2: From First Session To Winning Player (Days 31-60), for Course 1
 * graduates. Four units of five lessons, a graded quiz per unit and a final
 * exam. Lesson progress, scores and Diamonds come from
 * /api/training/academy/course2; the page only shows them.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Circle, Gem, Lock } from 'lucide-react';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../../src/components/ui/HubPageShell';
import AcademyShellHeader from '../../../../../src/components/training/academy/AcademyShellHeader';
import useCourse2State from '../../../../../src/components/training/academy/useCourse2State';
import { countLabel } from '../../../../../src/lib/format/countLabel.mjs';
import {
  COURSE2,
  COURSE2_FINAL_EXAM,
  COURSE2_REWARDS,
  COURSE2_UNITS,
  course2DiamondRewardTotal,
  course2LessonHref,
} from '../../../../../src/content/academy/course2/course2Curriculum.mjs';

const card = {
  padding: 16,
  borderRadius: 8,
  background: 'rgba(11, 18, 32, 0.9)',
  border: '1px solid rgba(56, 189, 248, 0.26)',
  display: 'grid',
  gap: 10,
};
const rowLink = { minHeight: 44, display: 'flex', alignItems: 'center', gap: 8, color: '#E2E8F0', textDecoration: 'none' };

function StepIcon({ done, open }) {
  if (done) return <CheckCircle2 size={16} color="#4ADE80" aria-hidden="true" />;
  if (open) return <Circle size={16} color="#38BDF8" aria-hidden="true" />;
  return <Lock size={15} color="#64748B" aria-hidden="true" />;
}

export default function Course2OverviewPage() {
  const { loading, data, error, signedIn, authLoading } = useCourse2State();
  const completed = new Set(data?.completedLessonIds || []);
  const passed = new Set(data?.passedTargets || []);
  const nextId = data?.next?.id;
  const unlocked = Boolean(data && !data.locked);
  const isOpen = (id) => unlocked && (completed.has(id) || passed.has(id) || id === nextId);

  return (
    <>
      <SEOHead
        title="Course 2: From First Session To Winning Player | Poker Academy"
        description="Days 31 To 60 Of The Smarter.Poker Poker Academy: Bankroll, Hand Reading, Tournaments, Pot-Limit Omaha Basics And A Study Routine, For Course 1 Graduates."
        canonical="/hub/training/academy/course-2"
      />
      <HubPageShell className="training" maxWidth={920} header={<UniversalHeader />}>
        <main id="main" className="smarterdesign" data-academy-course2=""
          style={{ display: 'grid', gap: 14, padding: '12px 12px max(80px, env(safe-area-inset-bottom))' }}>
          <AcademyShellHeader activeTab="chapters" pageTitle={COURSE2.title} />

          <section style={card} aria-labelledby="course2-intro-h">
            <p style={{ margin: 0, fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>{COURSE2.daysLabel}</p>
            <h1 id="course2-intro-h" style={{ margin: 0, fontSize: 22, color: '#F8FAFC' }}>{COURSE2.title}</h1>
            <p style={{ margin: 0, color: '#CBD5E1', lineHeight: 1.5 }}>
              Twenty Lessons In Four Units, A Graded Quiz After Each Unit And A Final Exam. Each Unit Quiz Pays {countLabel(COURSE2_REWARDS.unitQuiz.diamonds, 'Diamond')}
              The First Time You Pass It, And The Final Exam Pays {COURSE2_REWARDS.finalExam.diamonds}: Up To {countLabel(course2DiamondRewardTotal().total, 'Diamond')}, Paid By The Server.
            </p>
            {!authLoading && !signedIn && (
              <Link href={`/auth/login?redirect=${encodeURIComponent('/hub/training/academy/course-2')}`} className="sd-button sd-primary" style={{ minHeight: 44, justifySelf: 'start' }}>
                Sign In To Start Course 2
              </Link>
            )}
            {signedIn && data?.locked && (
              <p role="status" style={{ margin: 0, color: '#BAE6FD', display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                <Lock size={14} aria-hidden="true" />
                <span>Course 2 Opens When You Graduate From Course 1 By Passing The Day 30 Capstone.</span>
              </p>
            )}
            {signedIn && data?.locked && (
              <Link href="/hub/training/academy/exam/capstone" className="sd-button sd-primary" style={{ minHeight: 44, justifySelf: 'start' }}>
                Go To The Day 30 Capstone
              </Link>
            )}
            {unlocked && data?.next?.href && data.next.kind !== 'complete' && (
              <Link href={data.next.href} className="sd-button sd-primary" data-course2-continue=""
                style={{ minHeight: 44, justifySelf: 'start', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span>{completed.size ? 'Continue' : 'Start'}: {data.next.title}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            )}
            {unlocked && data?.finalPassed && (
              <p role="status" style={{ margin: 0, color: '#86EFAC' }}>You Passed The Course 2 Final Exam. Every Lesson Stays Open For Review.</p>
            )}
            {unlocked && (
              <p style={{ margin: 0, fontSize: 13, color: '#BAE6FD', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Gem size={14} aria-hidden="true" />
                <span>{data.diamondsEarned} Of {data.diamondsAvailable} Course 2 Diamonds Earned</span>
              </p>
            )}
            {loading && signedIn && <p role="status" style={{ margin: 0, color: '#94A3B8' }}>Loading Your Course 2 Progress</p>}
            {error && <p role="alert" style={{ margin: 0, color: '#FCA5A5' }}>{error}</p>}
          </section>

          {COURSE2_UNITS.map((unit) => {
            const score = data?.scores?.[unit.quizId];
            return (
              <section key={unit.id} style={card} aria-labelledby={`course2-${unit.id}-h`} data-course2-unit={unit.id}>
                <p style={{ margin: 0, fontSize: 12, color: '#94A3B8' }}>Days {unit.days[0]}-{unit.days[1]}</p>
                <h2 id={`course2-${unit.id}-h`} style={{ margin: 0, fontSize: 18, color: '#F8FAFC' }}>
                  {`Unit ${unit.letter}: ${unit.title}`}
                </h2>
                <p style={{ margin: 0, fontSize: 13, color: '#CBD5E1', lineHeight: 1.5 }}>{unit.summary}</p>
                <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid' }}>
                  {unit.lessons.map((lesson, index) => {
                    const open = isOpen(lesson.id);
                    const label = `${unit.letter}.${index + 1} ${lesson.title}`;
                    return (
                      <li key={lesson.id}>
                        {open ? (
                          <Link href={course2LessonHref(lesson.id)} style={rowLink}>
                            <StepIcon done={completed.has(lesson.id)} open />
                            <span>{label}</span>
                          </Link>
                        ) : (
                          <span style={{ ...rowLink, color: '#94A3B8' }}>
                            <StepIcon done={false} open={false} />
                            <span>{label}</span>
                          </span>
                        )}
                      </li>
                    );
                  })}
                  <li>
                    {isOpen(unit.quizId) ? (
                      <Link href={unit.quizHref} style={{ ...rowLink, fontWeight: 800 }}>
                        <StepIcon done={passed.has(unit.quizId)} open />
                        <span>{unit.quizTitle}{score ? ` · Best ${score.scorePct}%` : ''}</span>
                      </Link>
                    ) : (
                      <span style={{ ...rowLink, color: '#94A3B8', fontWeight: 800 }}>
                        <StepIcon done={false} open={false} />
                        <span>{unit.quizTitle}</span>
                      </span>
                    )}
                  </li>
                </ol>
              </section>
            );
          })}

          <section style={card} aria-labelledby="course2-final-h" data-course2-final="">
            <h2 id="course2-final-h" style={{ margin: 0, fontSize: 18, color: '#F8FAFC' }}>{COURSE2_FINAL_EXAM.title}</h2>
            <p style={{ margin: 0, fontSize: 13, color: '#CBD5E1' }}>
              {countLabel(COURSE2_FINAL_EXAM.questionCount, 'Question')} From All Four Units. Pass With {COURSE2_FINAL_EXAM.passPct}% Or Better.
            </p>
            {isOpen(COURSE2_FINAL_EXAM.id) ? (
              <Link href={COURSE2_FINAL_EXAM.href} className="sd-button sd-primary" style={{ minHeight: 44, justifySelf: 'start' }}>
                {passed.has(COURSE2_FINAL_EXAM.id) ? 'Retake The Final Exam' : 'Take The Final Exam'}
              </Link>
            ) : (
              <p style={{ margin: 0, color: '#94A3B8', display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                <Lock size={14} aria-hidden="true" />
                <span>Opens After The Unit D Quiz</span>
              </p>
            )}
          </section>
        </main>
      </HubPageShell>
    </>
  );
}
