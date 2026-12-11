/**
 * POKER ACADEMY COURSE 2 - SERVER-GRADED UNIT QUIZ AND FINAL EXAM
 * ═══════════════════════════════════════════════════════════════════════════
 * Route: /hub/training/academy/course-2/exam/[examId]
 *   c2-unit-a .. c2-unit-d   10-question unit quizzes, pass at 80%
 *   c2-final                 20-question final exam, pass at 85%
 *
 * BLIND GRADING CONTRACT (same as Course 1): questions arrive from
 * GET /api/training/academy/course2?assessment=<id> without keys or coaching,
 * in an order fixed per learner, with a signed attempt for this learner and
 * these question revisions. Grading, saved attempts and Diamonds happen
 * only on POST /api/training/academy/course2 { action: 'grade' }.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, CheckCircle2, Gem, Lock, XCircle } from 'lucide-react';
import SEOHead from '../../../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../../../src/components/ui/HubPageShell';
import styles from '../../../../../../src/components/training/academy/AcademyActivities.module.css';
import useCourse2State, { COURSE2_ENDPOINT } from '../../../../../../src/components/training/academy/useCourse2State';
import { authedFetch, getAuthUser } from '../../../../../../src/lib/authUtils';
import { course2RewardText } from '../../../../../../src/lib/academy/course2Display.mjs';
import {
  COURSE2_BASE_HREF,
  COURSE2_FINAL_EXAM,
  course2LessonHref,
  getCourse2LessonMeta,
  getCourse2UnitByQuizId,
  isCourse2AssessmentTarget,
} from '../../../../../../src/content/academy/course2/course2Curriculum.mjs';

const panel = {
  padding: 16,
  borderRadius: 8,
  background: 'rgba(11, 18, 32, 0.92)',
  border: '1px solid rgba(56, 189, 248, 0.26)',
  display: 'grid',
  gap: 12,
};

export default function Course2ExamPage({ examId }) {
  const unit = getCourse2UnitByQuizId(examId);
  const title = unit ? `${unit.quizTitle}: ${unit.title}` : COURSE2_FINAL_EXAM.title;
  const backHref = unit ? unit.href : COURSE2_BASE_HREF;
  const { loading, data, error, code, nextHref, signedIn, authLoading, user } = useCourse2State(`assessment=${examId}`);
  const questions = useMemo(() => data?.assessment?.questions || [], [data]);
  const [answers, setAnswers] = useState({});
  const [current, setCurrent] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [result, setResult] = useState(null);

  const question = questions[current] || null;
  const answeredAll = questions.length > 0 && questions.every((q) => answers[q.id]);

  async function submit() {
    if (!answeredAll || submitting) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const response = await authedFetch(COURSE2_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // The server-issued attempt is the submission identity: a retry after a
          // lost response replays the same graded receipt.
          action: 'grade', expectedUserId: user?.id, targetId: examId, attempt: data.assessment.attempt?.token,
          bankVersion: data.assessment.bankVersion,
          answers: questions.map((q) => ({ questionId: q.id, versionId: q.versionId, selectedOptionId: answers[q.id] })),
        }),
      });
      const body = await response.json().catch(() => null);
      if (getAuthUser()?.id !== user?.id) return;
      if (!response.ok || !body?.success) {
        setSubmitError(body?.error || 'Your Answers Could Not Be Graded. Please Try Again.');
        return;
      }
      setResult(body);
      if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'instant' });
    } catch {
      setSubmitError('Check Your Connection And Submit Again. Your Answers Are Kept.');
    } finally {
      setSubmitting(false);
    }
  }

  const graded = result?.graded || null;

  return (
    <>
      <SEOHead title={`${title} | Course 2 | Poker Academy`} description="A Server-Graded Poker Academy Course 2 Quiz For Graduates." canonical={`${COURSE2_BASE_HREF}/exam/${examId}`} />
      <HubPageShell className="training" maxWidth={760} header={<UniversalHeader />}>
        <main id="main" className="smarterdesign" data-academy-course2-exam={examId}
          style={{ display: 'grid', gap: 12, padding: '8px 12px max(80px, env(safe-area-inset-bottom))' }}>
          <Link href={backHref} style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <ArrowLeft size={16} aria-hidden="true" /> Back To {unit ? `Unit ${unit.letter}` : 'Course 2'}
          </Link>
          <h1 style={{ margin: 0, fontSize: 21 }}>{title}</h1>

          {!authLoading && !signedIn && (
            <Link href={`/auth/login?redirect=${encodeURIComponent(`${COURSE2_BASE_HREF}/exam/${examId}`)}`} className="sd-button sd-primary" style={{ minHeight: 44, justifySelf: 'start' }}>
              Sign In To Take This Quiz
            </Link>
          )}
          {signedIn && loading && <p role="status">Loading Your Questions</p>}
          {code === 'ACADEMY_COURSE2_LOCKED' && (
            <p role="status" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              <Lock size={15} aria-hidden="true" /> Course 2 Opens When You Pass The Day 30 Capstone.
            </p>
          )}
          {code === 'ACADEMY_SEQUENCE_LOCKED' && (
            <section style={panel}>
              <p style={{ margin: 0 }}>Finish The Lessons Before This Quiz. They Open In Order.</p>
              <Link href={nextHref || backHref} className="sd-button sd-primary" style={{ minHeight: 44, justifySelf: 'start' }}>Go To Your Next Step</Link>
            </section>
          )}
          {error && !['ACADEMY_COURSE2_LOCKED', 'ACADEMY_SEQUENCE_LOCKED'].includes(code) && <p role="alert" style={{ color: '#FCA5A5' }}>{error}</p>}

          {!graded && question && (
            <section style={panel} aria-labelledby="course2-question-h" data-course2-question={question.id}>
              <p style={{ margin: 0, fontSize: 13, color: '#94A3B8' }}>
                Question {current + 1} Of {questions.length} · Pass With {data.assessment.passPct}%
              </p>
              <h2 id="course2-question-h" style={{ margin: 0, fontSize: 17, lineHeight: 1.45 }}>{question.prompt}</h2>
              <div role="group" aria-labelledby="course2-question-h" style={{ display: 'grid', gap: 8 }}>
                {question.options.map((opt) => (
                  <button key={opt.id} type="button" className={styles.examAnswer} aria-pressed={answers[question.id] === opt.id}
                    data-training-raw-control="true" style={{ minHeight: 48, textAlign: 'left' }}
                    onClick={() => setAnswers((prev) => ({ ...prev, [question.id]: opt.id }))}>
                    {opt.label}
                  </button>
                ))}
              </div>
              <nav aria-label="Quiz Questions" style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <button type="button" className="sd-button" disabled={current === 0} style={{ minHeight: 44 }}
                  onClick={() => setCurrent((n) => Math.max(0, n - 1))}>
                  <ArrowLeft size={15} aria-hidden="true" /> Previous
                </button>
                {current < questions.length - 1 ? (
                  <button type="button" className="sd-button sd-primary" disabled={!answers[question.id]} style={{ minHeight: 44 }}
                    onClick={() => setCurrent((n) => Math.min(questions.length - 1, n + 1))}>
                    Next <ArrowRight size={15} aria-hidden="true" />
                  </button>
                ) : (
                  <button type="button" className="sd-button sd-primary" disabled={!answeredAll || submitting} aria-busy={submitting || undefined}
                    style={{ minHeight: 44 }} onClick={submit}>
                    {submitting ? 'Grading' : 'Submit For Grading'}
                  </button>
                )}
              </nav>
              {submitError && <p role="alert" style={{ margin: 0, color: '#FCA5A5' }}>{submitError}</p>}
            </section>
          )}

          {graded && (
            <section style={panel} aria-labelledby="course2-result-h" data-course2-result={graded.passed ? 'passed' : 'not-passed'}>
              <h2 id="course2-result-h" role="status" aria-live="polite" style={{ margin: 0, fontSize: 19, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                {graded.passed ? <CheckCircle2 size={20} color="#4ADE80" aria-hidden="true" /> : <XCircle size={20} color="#FCA5A5" aria-hidden="true" />}
                <span>{graded.passed ? 'Passed' : 'Not Yet Passed'}: {graded.correctCount} Of {graded.totalCount} ({graded.scorePct}%)</span>
              </h2>
              {(result.rewardsAwarded || []).map((receipt) => (
                <p key={receipt.milestoneKey} data-course2-reward={receipt.awardReason} style={{ margin: 0, color: '#BAE6FD', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Gem size={14} aria-hidden="true" /> <span>{course2RewardText(receipt)}</span>
                </p>
              ))}
              {!graded.passed && <p style={{ margin: 0 }}>Review The Lessons Linked Below, Then Retake The Quiz. Retakes Are Free.</p>}
              <ol style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 12 }}>
                {graded.results.map((item) => {
                  const chosen = item.options.find((opt) => opt.id === item.selectedOptionId);
                  const right = item.options.find((opt) => opt.id === item.correctOptionId);
                  const review = getCourse2LessonMeta(item.reviewLessonId);
                  return (
                    <li key={item.questionId} data-course2-graded={item.isCorrect ? 'correct' : 'missed'}>
                      <p style={{ margin: '0 0 4px', fontWeight: 700 }}>{item.prompt}</p>
                      <p style={{ margin: 0 }}>{item.isCorrect ? 'Correct' : 'Missed'}: {chosen?.label}</p>
                      {!item.isCorrect && <p style={{ margin: 0 }}>Answer: {right?.label}</p>}
                      <p style={{ margin: '4px 0 0', color: '#CBD5E1' }}>{item.explanation}</p>
                      {!item.isCorrect && review && (
                        <Link href={course2LessonHref(review.id)} style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>
                          Review: {review.title}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ol>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {graded.passed && result.next?.href && result.next.kind !== 'complete' && (
                  <Link href={result.next.href} className="sd-button sd-primary" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span>Next: {result.next.title}</span> <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                )}
                <Link href={COURSE2_BASE_HREF} className="sd-button" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>
                  Course 2 Overview
                </Link>
              </div>
            </section>
          )}
        </main>
      </HubPageShell>
    </>
  );
}

export async function getServerSideProps({ params }) {
  const examId = typeof params?.examId === 'string' ? params.examId : '';
  if (!isCourse2AssessmentTarget(examId)) return { notFound: true };
  return { props: { examId } };
}
