/**
 * ZERO-TO-HERO POKER ACADEMY - SERVER-GRADED EXAM & QUIZ RUNNER
 * ═══════════════════════════════════════════════════════════════════════════
 * Route: /hub/training/academy/exam/[examId]
 *
 * Supports:
 *   - Course Quizzes:  /hub/training/academy/exam/course-1-1 .. course-5-4 (80% pass)
 *   - Phase Boss Exams: /hub/training/academy/exam/phase-1 .. phase-5 (85% pass)
 *   - Day 30 Capstone: /hub/training/academy/exam/capstone (85% pass -> Graduate Certificate)
 *
 * BLIND GRADING CONTRACT:
 *   Questions come strictly from GET /api/training/academy/assessment with
 *   correctOptionId & explanation stripped. Grading, unlocks, Mistake Vault
 *   updates, and Diamond milestone payouts run exclusively on POST
 *   /api/training/academy/grade.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BarChart3,
  Bot,
  CheckCircle2,
  Clock,
  Flag,
  Gem,
  Loader2,
  RotateCcw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import BankrollImageHeader from '../../../../../src/components/bankroll/BankrollImageHeader';
import AcademyCourseNav from '../../../../../src/components/training/academy/AcademyCourseNav';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../../src/components/ui/HubPageShell';
import { countLabel } from '../../../../../src/lib/format/countLabel.mjs';
import PageTransition from '../../../../../src/components/transitions/PageTransition';
import { TableCard } from '../../../../../src/components/sandbox/TableCard';
import {
  resolveAcademyDeckStyle,
  useAcademyPrefs,
} from '../../../../../src/lib/academy/academyPrefs';
import { saveAcademyProgressCache } from '../../../../../src/lib/academy/offlineCache';
import { getAuthUser, getAccessToken, authedFetch } from '../../../../../src/lib/authUtils';
import {
  ACADEMY_PHASES,
  ACADEMY_PROVENANCE,
  ALL_COURSES,
  ALL_LESSONS,
  getLessonMetaById,
} from '../../../../../src/content/academy/curriculum';
import AcademyWidgetErrorBoundary from '../../../../../src/components/training/academy/AcademyWidgetErrorBoundary';
import InlineLingoHighlighter from '../../../../../src/components/training/academy/InlineLingoHighlighter';
import { recordAcademyFunnelEvent } from '../../../../../src/lib/academy/academyTelemetry';
import { trainingSounds } from '../../../../../src/utils/trainingSounds';
import { useHaptics } from '../../../../../src/hooks/useHaptics';

const GraduationCertificateCard = dynamic(
  () => import('../../../../../src/components/training/academy/GraduationCertificateCard'),
  { ssr: false }
);
const AcademySpotReport = dynamic(
  () => import('../../../../../src/components/training/academy/AcademySpotReport'),
  { ssr: false }
);

const AcademyTransferCheck = dynamic(() => import('../../../../../src/components/training/academy/AcademyTransferCheck'));

const JarvisBeginnerTutor = dynamic(
  () => import('../../../../../src/components/training/academy/JarvisBeginnerTutor'),
  { ssr: false }
);

const firstPreview = ALL_LESSONS.find(lesson => lesson.previewFree);

function formatElapsedClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatConceptLabel(tag) {
  return String(tag || 'fundamentals')
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((word) => {
      if (/^(tda|bb|sb|utg|btn|co|hj|ev|spr|icm|plo|mtt|cbet|3bet|gto)$/i.test(word)) {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

function resolveConceptBreakdown(graded) {
  if (Array.isArray(graded?.conceptBreakdown) && graded.conceptBreakdown.length > 0) {
    return graded.conceptBreakdown;
  }
  const byTag = new Map();
  for (const r of graded?.results || []) {
    const tag = String(r.conceptTag || 'fundamentals').trim() || 'fundamentals';
    const prev = byTag.get(tag) || {
      conceptTag: tag,
      label: formatConceptLabel(tag),
      correctCount: 0,
      totalCount: 0,
      reviewLessonId: r.reviewLessonId || null,
    };
    prev.totalCount += 1;
    if (r.isCorrect) prev.correctCount += 1;
    if (!prev.reviewLessonId && r.reviewLessonId) prev.reviewLessonId = r.reviewLessonId;
    byTag.set(tag, prev);
  }
  return Array.from(byTag.values())
    .map((item) => {
      const lessonMeta = item.reviewLessonId ? getLessonMetaById(item.reviewLessonId) : null;
      return {
        ...item,
        accuracyPct: item.totalCount > 0 ? Math.round((item.correctCount / item.totalCount) * 100) : 0,
        courseHref: lessonMeta
          ? `/hub/training/academy/${lessonMeta.phaseId}/${lessonMeta.courseId}?lesson=${lessonMeta.id}`
          : null,
      };
    })
    .sort((a, b) => a.accuracyPct - b.accuracyPct || b.totalCount - a.totalCount);
}

function resolveAssessmentKind(examId, mode = '') {
  if (!examId) return null;
  if (examId === 'capstone') return { type: 'capstone', targetId: 'capstone' };
  if (/^phase-[1-5]$/.test(examId)) return { type: 'phase_exam', targetId: examId };
  if (/^course-[1-5]-[1-4]$/.test(examId)) {
    return { type: mode === 'testout' ? 'course_testout' : 'course_quiz', targetId: examId };
  }
  const testoutMatch = /^testout-(course-[1-5]-[1-4])$/.exec(examId);
  if (testoutMatch) return { type: 'course_testout', targetId: testoutMatch[1] };
  return null;
}

function QuestionVisual({ visual, deckStyle, fourColorDeck }) {
  if (!visual) return null;
  const activeDeckStyle = deckStyle || (fourColorDeck === false ? '2color' : '4color');
  const renderRow = (codes, label) =>
    Array.isArray(codes) && codes.length > 0 ? (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase' }}>{label}</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {codes.map((card, i) => (
            <TableCard key={`${card}-${i}`} card={card} deckStyle={activeDeckStyle} />
          ))}
        </div>
      </div>
    ) : null;

  return (
    <div
      style={{
        marginBottom: 12,
        padding: 12,
        borderRadius: 8,
        background: 'rgba(6, 12, 24, 0.85)',
        border: '1px solid rgba(0, 212, 255, 0.2)',
        display: 'flex',
        flexWrap: 'wrap',
        gap: 16,
        alignItems: 'center',
      }}
    >
      {renderRow(visual.heroCards, 'Hero Hand')}
      {renderRow(visual.board, 'Board')}
      {renderRow(visual.villainCards, 'Opponent Hand')}
      {(visual.pot != null || visual.bet != null || visual.heroPosition || visual.caption) && (
        <div style={{ fontSize: 12.5, color: '#CBD5E1', display: 'grid', gap: 3 }}>
          {visual.heroPosition && <div><strong>Position:</strong> {visual.heroPosition}</div>}
          {visual.pot != null && <div><strong>Pot:</strong> {visual.pot}</div>}
          {visual.bet != null && <div><strong>Facing Bet:</strong> {visual.bet}</div>}
          {visual.caption && <div style={{ color: '#94A3B8' }}>{visual.caption}</div>}
        </div>
      )}
    </div>
  );
}

export default function AcademyExamPage() {
  const router = useRouter();
  const [prefs] = useAcademyPrefs();
  const activeDeckStyle = resolveAcademyDeckStyle(prefs);
  const examId = typeof router.query.examId === 'string' ? router.query.examId : '';
  const queryMode = typeof router.query.mode === 'string' ? router.query.mode.trim().toLowerCase() : '';
  const resolved = resolveAssessmentKind(examId, queryMode);

  const haptic = useHaptics();
  const [authUser, setAuthUser] = useState(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [assessment, setAssessment] = useState(null);
  const [answers, setAnswers] = useState({});
  const [flaggedIds, setFlaggedIds] = useState(() => new Set());
  const [elapsedSec, setElapsedSec] = useState(0);
  const [gradedPayload, setGradedPayload] = useState(null);
  const [certificate, setCertificate] = useState(null);
  const [focusMode, setFocusMode] = useState(true);
  const [focusIdx, setFocusIdx] = useState(0);
  const [reviewFilter, setReviewFilter] = useState('all'); // 'all' | 'missed'
  const [jarvisCoachState, setJarvisCoachState] = useState(null);
  const jarvisPanelRef = useRef(null);
  const submitHandlerRef = useRef(null);

  useEffect(() => {
    setAuthUser(getAuthUser());
  }, []);

  useEffect(() => {
    if (!router.isReady) return undefined;

    // Clear all exam state on every client-side examId/mode transition
    setAssessment(null);
    setGradedPayload(null);
    setCertificate(null);
    setAnswers({});
    setFlaggedIds(new Set());
    setElapsedSec(0);
    setFocusIdx(0);
    setReviewFilter('all');
    setJarvisCoachState(null);
    setError(null);

    if (!resolved) {
      setNeedsSignIn(false);
      setLoading(false);
      setError('This Exam Could Not Be Found. Please Return To The Poker Academy Command Center.');
      return undefined;
    }

    const user = getAuthUser();
    setAuthUser(user);
    if (!user?.id || !getAccessToken()) {
      setNeedsSignIn(true);
      setLoading(false);
      return undefined;
    }

    let active = true;
    setNeedsSignIn(false);
    setLoading(true);

    authedFetch(`/api/training/academy/assessment?type=${resolved.type}&targetId=${resolved.targetId}`)
      .then(async (res) => {
        if (res.status === 401) {
          if (active) setNeedsSignIn(true);
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (!active || !data) return;
        if (data?.success) {
          if (!Array.isArray(data.questions) || data.questions.length === 0) {
            setAssessment(null);
            setError('No Questions Are Currently Available For This Assessment. Please Return To The Poker Academy Command Center.');
          } else {
            setAssessment(data);
          }
        } else {
          setError(data?.error || 'Unable To Load Assessment.');
        }
      })
      .catch(() => {
        if (active) setError('Network Error Loading Assessment.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [router.isReady, examId, queryMode]);

  const questions = assessment?.questions || [];
  useEffect(() => {
    const index = assessment?.questions?.findIndex(q => q.id === router.query.question);
    if (index >= 0) setFocusIdx(index);
  }, [assessment, router.query.question]);
  const answeredCount = questions.filter((q) => Boolean(answers[q.id])).length;
  const allAnswered = questions.length > 0 && answeredCount === questions.length;
  const activeQuestion = questions[focusIdx] || questions[0] || null;
  const conceptBreakdown = useMemo(
    () => (gradedPayload?.graded ? resolveConceptBreakdown(gradedPayload.graded) : []),
    [gradedPayload]
  );

  // Informational Elapsed Pace Clock (counts up while answering, freezes on submit)
  useEffect(() => {
    if (loading || error || gradedPayload || questions.length === 0) return undefined;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [loading, error, gradedPayload, questions.length]);

  function toggleFlag(questionId) {
    haptic('light');
    setFlaggedIds((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  }

  function handleNavigatorJump(idx, questionId) {
    haptic('light');
    setFocusIdx(idx);
    if (!focusMode && typeof document !== 'undefined') {
      const targetEl = document.getElementById(`exam-q-${questionId}`);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }

  // Smart Post-Pass Next Step Resolver
  const nextStepLink = (() => {
    if (!resolved) return null;
    if (resolved.type === 'course_quiz' || resolved.type === 'course_testout') {
      const idx = ALL_COURSES.findIndex((c) => c.id === resolved.targetId);
      const cur = idx >= 0 ? ALL_COURSES[idx] : null;
      const nxt = idx >= 0 ? ALL_COURSES[idx + 1] : null;
      if (cur && nxt && nxt.phaseId === cur.phaseId) {
        return { href: `/hub/training/academy/${nxt.phaseId}/${nxt.id}`, label: `Next Course: ${nxt.number} ${nxt.title}` };
      }
      if (cur) {
        return { href: `/hub/training/academy/exam/${cur.phaseId}`, label: `Take ${cur.phaseId.replace('phase-', 'Phase ')} Boss Exam` };
      }
    }
    if (resolved.type === 'phase_exam') {
      const pIdx = ACADEMY_PHASES.findIndex((p) => p.id === resolved.targetId);
      const nxtPhase = pIdx >= 0 ? ACADEMY_PHASES[pIdx + 1] : null;
      if (nxtPhase && nxtPhase.courses[0]) {
        return { href: `/hub/training/academy/${nxtPhase.id}/${nxtPhase.courses[0].id}`, label: `Start ${nxtPhase.title}` };
      }
      return { href: '/hub/training/academy/exam/capstone', label: 'Launch Day 30 Graduation Capstone' };
    }
    return null;
  })();

  function derivePhaseNumberForQuestion(reviewMeta) {
    if (reviewMeta?.phaseNumber) return Number(reviewMeta.phaseNumber);
    const phaseMatch = /^phase-([1-5])$/.exec(String(reviewMeta?.phaseId || resolved?.targetId || ''));
    if (phaseMatch) return Number(phaseMatch[1]);
    const courseMatch = /^course-([1-5])-/.exec(String(resolved?.targetId || ''));
    if (courseMatch) return Number(courseMatch[1]);
    return resolved?.type === 'capstone' ? 5 : 1;
  }

  function handleAskJarvisMissed(resultItem, questionIdx, chosenOpt, correctOpt, reviewMeta) {
    haptic('light');
    const conceptLabel = formatConceptLabel(resultItem.conceptTag || 'fundamentals');
    const promptSnippet = String(resultItem.prompt || '').trim().slice(0, 140);
    const chosenLabel = String(chosenOpt?.label || 'Unanswered').trim().slice(0, 80);
    const bestLabel = String(correctOpt?.label || '').trim().slice(0, 80);
    const initialPrompt = `Why did I miss this ${conceptLabel} question? "${promptSnippet}" I picked "${chosenLabel}", and the best answer is "${bestLabel}". Explain in plain English.`;

    setJarvisCoachState({
      questionId: resultItem.questionId,
      questionNumber: questionIdx + 1,
      conceptLabel,
      lessonId: resultItem.reviewLessonId || null,
      lessonTitle: reviewMeta?.title || conceptLabel,
      phaseNumber: derivePhaseNumberForQuestion(reviewMeta),
      initialPrompt,
      autoSubmitKey: `${resultItem.questionId}-${Date.now()}`,
    });

    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        jarvisPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }
  }

  useEffect(() => {
    if (!focusMode || gradedPayload || !activeQuestion || submitting) return;
    function onKey(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (
        e.target &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable)
      ) {
        return;
      }
      const map = { '1': 0, '2': 1, '3': 2, '4': 3 };
      const lower = String(e.key || '').toLowerCase();
      if (e.key in map && activeQuestion.options[map[e.key]]) {
        e.preventDefault();
        haptic('light');
        setAnswers((prev) => ({ ...prev, [activeQuestion.id]: activeQuestion.options[map[e.key]].id }));
      } else if (lower === 'f') {
        e.preventDefault();
        toggleFlag(activeQuestion.id);
      } else if (e.key === 'ArrowRight' && focusIdx < questions.length - 1) {
        e.preventDefault();
        setFocusIdx((i) => Math.min(questions.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' && focusIdx > 0) {
        e.preventDefault();
        setFocusIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter') {
        const activeTag =
          (typeof document !== 'undefined' && document.activeElement?.tagName) || '';
        const targetTag = e.target?.tagName || '';
        const interactiveTags = ['BUTTON', 'A', 'INPUT', 'TEXTAREA', 'SELECT'];
        if (interactiveTags.includes(activeTag) || interactiveTags.includes(targetTag)) return;
        e.preventDefault();
        if (focusIdx < questions.length - 1) {
          haptic('light');
          setFocusIdx((i) => Math.min(questions.length - 1, i + 1));
        } else if (allAnswered && !submitting) {
          submitHandlerRef.current?.();
        }
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusMode, gradedPayload, activeQuestion, focusIdx, questions.length, allAnswered, submitting, haptic]);

  async function handleSubmit() {
    if (!allAnswered || submitting || !resolved) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await authedFetch('/api/training/academy/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assessmentType: resolved.type,
          targetId: resolved.targetId,
          answers: questions.map((q) => ({ questionId: q.id, selectedOptionId: answers[q.id] })),
        }),
      });
      const data = await res.json();
      if (data?.success) {
        if (data.progress && authUser?.id) {
          saveAcademyProgressCache(data.progress, authUser.id);
        }
        setGradedPayload(data);
        const passed = Boolean(data.graded?.passed);
        const phaseMatch = /^phase-([1-5])$/.exec(String(resolved?.targetId || ''));
        const courseMatch = /^course-([1-5])-/.exec(String(resolved?.targetId || ''));
        recordAcademyFunnelEvent({
          eventType: 'exam_submit',
          targetId: resolved?.targetId,
          phaseId: phaseMatch
            ? `phase-${phaseMatch[1]}`
            : courseMatch
              ? `phase-${courseMatch[1]}`
              : undefined,
          courseId: courseMatch ? resolved.targetId : undefined,
          questionId: resolved?.targetId,
          result: passed ? 'pass' : 'fail',
          durationSec: elapsedSec,
        });
        if (passed) {
          trainingSounds.play('correct');
          haptic('success');
        } else {
          trainingSounds.play('incorrect');
          haptic('medium');
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (data.graded?.passed && typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          import('canvas-confetti')
            .then((mod) => mod.default?.({ particleCount: 70, spread: 70, origin: { y: 0.65 } }))
            .catch(() => {});
        }
        if (resolved.type === 'capstone' && data.graded?.passed) {
          const certRes = await authedFetch('/api/training/academy/certificate');
          const certData = await certRes.json();
          if (certData?.success && certData.certificate) setCertificate(certData.certificate);
        }
      } else {
        setError(data?.error || 'Could Not Grade Assessment.');
      }
    } catch {
      setError('We Could Not Confirm That This Attempt Was Graded.');
    } finally {
      setSubmitting(false);
    }
  }
  submitHandlerRef.current = handleSubmit;

  return (
    <PageTransition disableInitialAnimation>
      <SEOHead
        title={`${assessment?.title || 'Academy Assessment'} - Zero-To-Hero Poker Academy`}
        description="Server-Graded Poker Academy Quiz & Phase Boss Exam inside Smarter.Poker Training Games."
        canonical={`/hub/training/academy/exam/${examId || 'phase-1'}`}
      />

      <HubPageShell className="training" maxWidth={960} header={<UniversalHeader />}>
        <main
          id="main"
          data-training-authority={ACADEMY_PROVENANCE.authority}
          style={{
            padding: '20px 16px',
            paddingBottom: 'max(80px, env(safe-area-inset-bottom))',
            color: '#F1F5F9',
            display: 'grid',
            gap: 18,
          }}
        >
          <AcademyCourseNav compact />
          {authUser?.id && !needsSignIn && (
            <BankrollImageHeader art="training-quiz-builder" title="Knowledge Check" helpContent={<><p>Choose One Answer Per Question. You Can Change Answers Before Submitting.</p><AcademySpotReport label={activeQuestion?.id || examId} href={`/hub/training/academy/exam/${examId}?question=${activeQuestion?.id || ''}`} excerpt={activeQuestion?.prompt} /></>} />
          )}

          {(!authUser?.id || needsSignIn) && !loading && (
            <section className="sd-panel" aria-labelledby="assessment-first-step" style={{ display: 'grid', gap: 10 }}>
              <p style={{ margin: 0, color: '#86DAFF', fontSize: 12, fontWeight: 800, letterSpacing: '.04em' }}>ACADEMY QUIZ</p>
              <h1 id="assessment-first-step" style={{ margin: 0, fontSize: 24, lineHeight: 1.15 }}>Start With Your First Lesson</h1>
              <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: '#CBD5E1' }}>
                This Quiz Checks What You Have Learned. Start At The Beginning, Then Come Back When You Are Ready.
              </p>
              {firstPreview && (
                <Link className="sd-button sd-primary" href={`/hub/training/academy/${firstPreview.phaseId}/${firstPreview.courseId}?lesson=${firstPreview.id}`}>
                  Start My First Lesson
                </Link>
              )}
              <details>
                <summary style={{ minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer', color: '#86DAFF', fontWeight: 700 }}>
                  Already Have An Account?
                </summary>
                <p style={{ margin: '0 0 8px', color: '#CBD5E1', lineHeight: 1.45 }}>Sign In To Take This Quiz And Save Your Score.</p>
                <Link className="sd-button" href={`/auth/login?redirect=${encodeURIComponent(router.asPath)}`}>
                  Sign In To Take This Quiz
                </Link>
              </details>
            </section>
          )}

          {loading && (
            <div style={{ padding: 36, textAlign: 'center', color: '#94A3B8' }}>
              <Loader2 size={26} aria-hidden="true" />
              <p>Loading Server-Verified Assessment...</p>
            </div>
          )}

          {error && !needsSignIn && (!assessment || gradedPayload) && (
            <div
              role="alert"
              style={{
                padding: 20,
                borderRadius: 8,
                background: 'rgba(248, 113, 113, 0.14)',
                border: '1px solid rgba(248, 113, 113, 0.38)',
                color: '#FCA5A5',
                display: 'grid',
                gap: 12,
              }}
            >
              <div style={{ fontSize: 15, fontWeight: 700 }}>{error}</div>
              <div>
                <Link
                  href="/hub/poker-academy"
                  style={{
                    minHeight: 48,
                    padding: '0 16px',
                    borderRadius: 8,
                    background: '#00D4FF',
                    color: '#06101F',
                    fontWeight: 800,
                    fontSize: 13.5,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Back To Academy</span>
                </Link>
              </div>
            </div>
          )}

          {!loading && !error && !needsSignIn && !gradedPayload && assessment && questions.length === 0 && (
            <div
              role="status"
              style={{
                padding: 20,
                borderRadius: 8,
                background: 'rgba(15, 23, 42, 0.85)',
                border: '1px solid rgba(56, 189, 248, 0.32)',
                color: '#CBD5E1',
                display: 'grid',
                gap: 12,
              }}
            >
              <div style={{ fontSize: 15, fontWeight: 700, color: '#F8FAFC' }}>
                No Questions Available For This Assessment
              </div>
              <p style={{ margin: 0, fontSize: 13.5, color: '#94A3B8' }}>
                This Assessment Currently Has No Active Questions Loaded. Return To The Poker Academy Command Center To Select Another Quiz Or Boss Exam.
              </p>
              <div>
                <Link
                  href="/hub/poker-academy"
                  style={{
                    minHeight: 48,
                    padding: '0 16px',
                    borderRadius: 8,
                    background: '#00D4FF',
                    color: '#06101F',
                    fontWeight: 800,
                    fontSize: 13.5,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Back To Academy</span>
                </Link>
              </div>
            </div>
          )}

          {/* Graded Result Screen */}
          {gradedPayload && (
            <section style={{ display: 'grid', gap: 16 }}>
              <div
                style={{
                  padding: 22,
                  borderRadius: 8,
                  background: gradedPayload.graded.passed
                    ? 'rgba(74, 222, 128, 0.12)'
                    : 'rgba(59, 130, 246, 0.12)',
                  border: gradedPayload.graded.passed
                    ? '1px solid rgba(74, 222, 128, 0.4)'
                    : '1px solid rgba(59, 130, 246, 0.4)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                  {gradedPayload.graded.passed ? (
                    <Award size={26} color="#4ADE80" aria-hidden="true" />
                  ) : (
                    <RotateCcw size={24} color="#60A5FA" aria-hidden="true" />
                  )}
                  <h2 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>
                    {gradedPayload.graded.passed ? 'Assessment Passed!' : 'Keep Sharpening - Almost There!'}
                  </h2>
                </div>
                <p style={{ margin: '0 0 12px', fontSize: 15, color: '#E2E8F0', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                  <span>
                    Score: <strong>{gradedPayload.graded.correctCount}/{gradedPayload.graded.totalCount} ({gradedPayload.graded.scorePct}%)</strong>{' '}
                    · Passing Bar: {gradedPayload.graded.passThreshold}%
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13, color: '#BAE6FD', fontWeight: 700 }}>
                    <Clock size={14} color="#38BDF8" aria-hidden="true" />
                    <span>Study Pace: {formatElapsedClock(elapsedSec)}</span>
                  </span>
                </p>

                {gradedPayload?.testedOutLessonIds?.length > 0 && (
                  <div
                    role="status"
                    style={{
                      padding: 12,
                      borderRadius: 8,
                      background: 'rgba(74, 222, 128, 0.16)',
                      border: '1px solid rgba(74, 222, 128, 0.44)',
                      color: '#86EFAC',
                      fontSize: 13.5,
                      fontWeight: 800,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      marginBottom: 12,
                      marginRight: 10,
                    }}
                  >
                    <CheckCircle2 size={16} aria-hidden="true" />
                    <span>Course Tested Out! All 5 Lessons Marked Complete.</span>
                  </div>
                )}

                {gradedPayload.milestoneAwarded && (
                  <div
                    style={{
                      padding: 12,
                      borderRadius: 8,
                      background: 'rgba(56, 189, 248, 0.14)',
                      border: '1px solid rgba(56, 189, 248, 0.38)',
                      color: '#BAE6FD',
                      fontSize: 13.5,
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      marginBottom: 12,
                    }}
                  >
                    <Gem size={16} aria-hidden="true" />
                    <span>
                      Badge Unlocked: {gradedPayload.milestoneAwarded.badgeName}
                      {gradedPayload.milestoneAwarded.diamondsAwarded > 0
                        ? ` · +${gradedPayload.milestoneAwarded.diamondsAwarded} Diamonds Awarded`
                        : ''}
                    </span>
                  </div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {gradedPayload.graded.passed && nextStepLink && (
                    <Link
                      href={nextStepLink.href}
                      style={{
                        minHeight: 48,
                        padding: '0 18px',
                        borderRadius: 8,
                        background: '#4ADE80',
                        color: '#06101F',
                        fontWeight: 800,
                        fontSize: 13.5,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <span>{nextStepLink.label}</span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  )}

                  <Link
                    href="/hub/poker-academy"
                    style={{
                      minHeight: 48,
                      padding: '0 18px',
                      borderRadius: 8,
                      background: gradedPayload.graded.passed && nextStepLink ? 'rgba(255,255,255,0.06)' : '#00D4FF',
                      border: gradedPayload.graded.passed && nextStepLink ? '1px solid rgba(148,163,184,0.35)' : 'none',
                      color: gradedPayload.graded.passed && nextStepLink ? '#F8FAFC' : '#06101F',
                      fontWeight: 800,
                      fontSize: 13.5,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <span>Academy Roadmap</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>

                  {!gradedPayload.graded.passed && (
                    <button className="sd-button"
                      type="button"
                      onClick={() => {
                        setGradedPayload(null);
                        setAnswers({});
                        setFlaggedIds(new Set());
                        setElapsedSec(0);
                        setFocusIdx(0);
                        setJarvisCoachState(null);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      style={{
                        minHeight: 48,
                        padding: '0 16px',
                        borderRadius: 8,
                        border: '1px solid rgba(148,163,184,0.35)',
                        background: 'rgba(255,255,255,0.06)',
                        color: '#F8FAFC',
                        fontWeight: 700,
                        fontSize: 13.5,
                        cursor: 'pointer',
                      }}
                    >
                      Retake Assessment
                    </button>
                  )}
                </div>
              </div>

              {certificate && <GraduationCertificateCard certificate={certificate} />}

              {/* Concept-Mastery Breakdown Card */}
              {conceptBreakdown.length > 0 && (
                <div
                  aria-label="Concept-Mastery Breakdown"
                  style={{
                    padding: 18,
                    borderRadius: 8,
                    background: 'rgba(11, 18, 32, 0.88)',
                    border: '1px solid rgba(56, 189, 248, 0.28)',
                    display: 'grid',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <BarChart3 size={18} color="#38BDF8" aria-hidden="true" />
                      <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#F8FAFC' }}>
                        Concept-Mastery Breakdown
                      </h2>
                    </div>
                    <span style={{ fontSize: 12, color: '#94A3B8' }}>
                      Target 80%+ Per Concept - Tap Any Gap To Review Its Lesson
                    </span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
                    {conceptBreakdown.map((item) => {
                      const strong = item.accuracyPct >= 80;
                      const barColor = strong ? '#4ADE80' : '#F87171';
                      return (
                        <div
                          key={item.conceptTag}
                          style={{
                            padding: 12,
                            borderRadius: 6,
                            background: '#06101F',
                            border: strong
                              ? '1px solid rgba(74, 222, 128, 0.28)'
                              : '1px solid rgba(248, 113, 113, 0.34)',
                            display: 'grid',
                            gap: 8,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            <strong style={{ fontSize: 13, color: '#F8FAFC' }}>{item.label}</strong>
                            <span style={{ fontSize: 12, fontWeight: 800, color: strong ? '#86EFAC' : '#FCA5A5', whiteSpace: 'nowrap' }}>
                              {item.correctCount}/{item.totalCount} ({item.accuracyPct}%)
                            </span>
                          </div>
                          <div style={{ height: 6, borderRadius: 4, background: 'rgba(148, 163, 184, 0.2)', overflow: 'hidden' }}>
                            <div
                              style={{
                                height: '100%',
                                width: `${Math.min(100, Math.max(0, item.accuracyPct))}%`,
                                background: barColor,
                              }}
                            />
                          </div>
                          {item.accuracyPct < 100 && item.courseHref && (
                            <div>
                              <Link
                                href={item.courseHref}
                                style={{
                                  minHeight: 44,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                  fontSize: 12,
                                  fontWeight: 800,
                                  color: '#00D4FF',
                                  textDecoration: 'none',
                                }}
                              >
                                <span>Review Lesson</span>
                                <ArrowRight size={13} aria-hidden="true" />
                              </Link>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <h2 style={{ margin: '4px 0 0', fontSize: 18, fontWeight: 800 }}>
                  Detailed Answer Review (Missed Items Added To Your Mistake Vault)
                </h2>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="sd-button"
                    type="button"
                    aria-pressed={reviewFilter === 'all'}
                    onClick={() => setReviewFilter('all')}
                    style={{
                      minHeight: 48,
                      padding: '0 12px',
                      borderRadius: 6,
                      border: reviewFilter === 'all' ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.25)',
                      background: reviewFilter === 'all' ? 'rgba(0, 212, 255, 0.16)' : 'rgba(255,255,255,0.03)',
                      color: reviewFilter === 'all' ? '#E0F2FE' : '#94A3B8',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    All ({gradedPayload.graded.results.length})
                  </button>
                  <button className="sd-button"
                    type="button"
                    aria-pressed={reviewFilter === 'missed'}
                    onClick={() => setReviewFilter('missed')}
                    style={{
                      minHeight: 48,
                      padding: '0 12px',
                      borderRadius: 6,
                      border: reviewFilter === 'missed' ? '1px solid #F87171' : '1px solid rgba(148,163,184,0.25)',
                      background: reviewFilter === 'missed' ? 'rgba(248, 113, 113, 0.16)' : 'rgba(255,255,255,0.03)',
                      color: reviewFilter === 'missed' ? '#FCA5A5' : '#94A3B8',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Missed Only ({gradedPayload.graded.results.filter((item) => !item.isCorrect).length})
                  </button>
                </div>
              </div>

              {/* Inline Jarvis Missed-Question Coaching Panel */}
              {jarvisCoachState && (
                <div
                  ref={jarvisPanelRef}
                  role="region"
                  aria-label="Jarvis Missed Question Coach"
                  style={{
                    padding: 16,
                    borderRadius: 8,
                    background: 'rgba(6, 16, 31, 0.94)',
                    border: '1px solid rgba(0, 212, 255, 0.45)',
                    display: 'grid',
                    gap: 8,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Bot size={18} color="#00D4FF" aria-hidden="true" />
                      <strong style={{ fontSize: 14, color: '#F8FAFC' }}>
                        Jarvis Coaching: Question {jarvisCoachState.questionNumber} · {jarvisCoachState.conceptLabel}
                      </strong>
                    </div>
                    <button className="sd-button"
                      type="button"
                      onClick={() => setJarvisCoachState(null)}
                      aria-label="Close Jarvis coaching panel"
                      style={{
                        minHeight: 48,
                        padding: '4px 10px',
                        borderRadius: 6,
                        border: '1px solid rgba(148, 163, 184, 0.32)',
                        background: 'rgba(255, 255, 255, 0.04)',
                        color: '#CBD5E1',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <X size={14} aria-hidden="true" />
                      <span>Close</span>
                    </button>
                  </div>
                  <AcademyWidgetErrorBoundary label="Jarvis Beginner Tutor">
                    <JarvisBeginnerTutor
                      lessonId={jarvisCoachState.lessonId}
                      phaseNumber={jarvisCoachState.phaseNumber}
                      lessonTitle={jarvisCoachState.lessonTitle}
                      initialPrompt={jarvisCoachState.initialPrompt}
                      autoSubmitKey={jarvisCoachState.autoSubmitKey}
                      defaultOpen
                    />
                  </AcademyWidgetErrorBoundary>
                </div>
              )}

              <div style={{ display: 'grid', gap: 12 }}>
                {gradedPayload.graded.results
                  .map((r, idx) => ({ r, idx }))
                  .filter(({ r }) => reviewFilter === 'all' || !r.isCorrect)
                  .map(({ r, idx }) => {
                  const reviewMeta = r.reviewLessonId ? getLessonMetaById(r.reviewLessonId) : null;
                  const correctOpt = r.options.find((o) => o.id === r.correctOptionId);
                  const chosenOpt = r.options.find((o) => o.id === r.selectedOptionId);
                  const isActiveJarvisQuestion = jarvisCoachState?.questionId === r.questionId;
                  return (
                    <div
                      key={r.questionId}
                      data-review-question={r.questionId}
                      style={{
                        padding: 16,
                        borderRadius: 8,
                        background: 'rgba(15, 23, 42, 0.78)',
                        border: r.isCorrect
                          ? '1px solid rgba(74, 222, 128, 0.28)'
                          : '1px solid rgba(248, 113, 113, 0.35)',
                      }}
                    >
                      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 8 }}>
                        {r.isCorrect ? (
                          <CheckCircle2 size={18} color="#4ADE80" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                        ) : (
                          <XCircle size={18} color="#F87171" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                        )}
                        <strong style={{ fontSize: 14.5, color: '#F8FAFC' }}>
                          {idx + 1}. {r.prompt}
                        </strong>
                      </div>
                      <details><summary style={{ minHeight: 44, alignContent: 'center' }}>Question Help</summary><AcademySpotReport label={r.questionId} href={`/hub/training/academy/exam/${examId}?question=${r.questionId}`} excerpt={r.prompt} /></details>
                      <div style={{ fontSize: 13, color: '#CBD5E1', display: 'grid', gap: 4, paddingLeft: 26 }}>
                        <div>
                          <strong>Your Answer:</strong>{' '}
                          <span data-chosen-answer style={{ color: r.isCorrect ? '#86EFAC' : '#FCA5A5' }}>
                            {chosenOpt?.label || 'Unanswered'}
                          </span>
                        </div>
                        {!r.isCorrect && (
                          <div>
                            <strong>Best Answer:</strong>{' '}
                            <span data-best-answer style={{ color: '#86EFAC' }}>{correctOpt?.label}</span>
                          </div>
                        )}
                        <div style={{ marginTop: 4, color: '#E2E8F0', lineHeight: 1.55 }}>
                          <InlineLingoHighlighter text={r.explanation || ''} />
                        </div>
                        {!r.isCorrect && reviewMeta && (
                          <AcademyTransferCheck key={r.questionId} lessonId={reviewMeta.id} />
                        )}
                        {!r.isCorrect && (
                          <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                            <button className="sd-button"
                              type="button"
                              onClick={() => handleAskJarvisMissed(r, idx, chosenOpt, correctOpt, reviewMeta)}
                              style={{
                                minHeight: 48,
                                padding: '5px 12px',
                                borderRadius: 6,
                                border: isActiveJarvisQuestion
                                  ? '1px solid #00D4FF'
                                  : '1px solid rgba(0, 212, 255, 0.45)',
                                background: isActiveJarvisQuestion
                                  ? 'rgba(0, 212, 255, 0.22)'
                                  : 'rgba(0, 212, 255, 0.12)',
                                color: '#BAE6FD',
                                fontSize: 12.5,
                                fontWeight: 800,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                              }}
                            >
                              <Bot size={14} color="#00D4FF" aria-hidden="true" />
                              <span>Ask Jarvis Why I Missed This</span>
                            </button>

                            {reviewMeta && (
                              <Link
                                href={`/hub/training/academy/${reviewMeta.phaseId}/${reviewMeta.courseId}?lesson=${reviewMeta.id}`}
                                style={{
                                  minHeight: 44,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                  color: '#00D4FF',
                                  fontWeight: 700,
                                  fontSize: 12.5,
                                  textDecoration: 'none',
                                }}
                              >
                                <span>Review Lesson: {reviewMeta.title}</span>
                                <ArrowRight size={13} aria-hidden="true" />
                              </Link>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Active Unsubmitted Questions */}
          {!loading && !needsSignIn && !gradedPayload && assessment && questions.length > 0 && (
            <section style={{ display: 'grid', gap: 16 }}>
              <header className="sd-panel" style={{ display: 'grid', gap: 10 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900 }}>{assessment.title}</h2>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="sd-button"
                      type="button"
                      aria-pressed={focusMode}
                      onClick={() => setFocusMode(true)}
                      style={{
                        minHeight: 48,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: focusMode ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.25)',
                        background: focusMode ? 'rgba(0, 212, 255, 0.16)' : 'rgba(255,255,255,0.03)',
                        color: focusMode ? '#E0F2FE' : '#94A3B8',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Focus Card Mode
                    </button>
                    <button className="sd-button"
                      type="button"
                      aria-pressed={!focusMode}
                      onClick={() => setFocusMode(false)}
                      style={{
                        minHeight: 48,
                        padding: '0 12px',
                        borderRadius: 6,
                        border: !focusMode ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.25)',
                        background: !focusMode ? 'rgba(0, 212, 255, 0.16)' : 'rgba(255,255,255,0.03)',
                        color: !focusMode ? '#E0F2FE' : '#94A3B8',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      All Questions
                    </button>
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14, fontSize: 13, color: '#94A3B8' }}>
                  <span>{countLabel(questions.length, 'Question')}</span>
                  <span>Pass Threshold: {assessment.passThreshold}%</span>
                  <span style={{ color: '#00D4FF', fontWeight: 700 }}>
                    Answered: {answeredCount}/{questions.length}
                  </span>
                  {flaggedIds.size > 0 && (
                    <span style={{ color: '#60A5FA', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Flag size={13} aria-hidden="true" />
                      <span>Flagged: {flaggedIds.size}</span>
                    </span>
                  )}
                  <span
                    aria-label="Elapsed study pace clock"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      color: '#BAE6FD',
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <Clock size={13} color="#38BDF8" aria-hidden="true" />
                    <span>Pace: {formatElapsedClock(elapsedSec)}</span>
                  </span>
                  {focusMode && (
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 6,
                        background: 'rgba(6, 16, 31, 0.72)',
                        border: '1px solid rgba(148, 163, 184, 0.25)',
                        color: '#94A3B8',
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                    >
                      Keys: 1-4 Answer · F Flag · Left/Right Navigate
                    </span>
                  )}
                </div>
                <div style={{ height: 7, borderRadius: 6, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${Math.round((answeredCount / Math.max(1, questions.length)) * 100)}%`,
                      background: allAnswered ? '#4ADE80' : '#00D4FF',
                      transition: 'width 0.25s ease',
                    }}
                  />
                </div>

                <details>
                  <summary style={{ cursor: 'pointer', minHeight: 48, alignContent: 'center' }}>Jump To A Question</summary>
                <div
                  role="navigation"
                  aria-label="Question Navigator"
                  style={{ display: 'flex', flexWrap: 'wrap', gap: 6, paddingTop: 4 }}
                >
                  {questions.map((q, idx) => {
                    const isDone = Boolean(answers[q.id]);
                    const isFlagged = flaggedIds.has(q.id);
                    const isCur = idx === focusIdx;
                    const borderStyle = isCur
                      ? '2px solid #00D4FF'
                      : isFlagged
                        ? '1px dashed #60A5FA'
                        : isDone
                          ? '1px solid rgba(56, 189, 248, 0.55)'
                          : '1px solid rgba(148, 163, 184, 0.22)';
                    const bgStyle = isCur
                      ? 'rgba(0, 212, 255, 0.2)'
                      : isFlagged
                        ? 'rgba(96, 165, 250, 0.16)'
                        : isDone
                          ? 'rgba(56, 189, 248, 0.14)'
                          : 'rgba(255, 255, 255, 0.03)';
                    const textColor = isCur
                      ? '#F8FAFC'
                      : isFlagged || isDone
                        ? '#BAE6FD'
                        : '#94A3B8';
                    return (
                      <button className="sd-button"
                        key={q.id}
                        type="button"
                        onClick={() => handleNavigatorJump(idx, q.id)}
                        aria-label={`Jump To Question ${idx + 1}${isFlagged ? ' (Flagged)' : ''}${isDone ? ' (Answered)' : ''}`}
                        aria-current={isCur ? 'step' : undefined}
                        style={{
                          position: 'relative',
                          minWidth: 48,
                          minHeight: 48,
                          borderRadius: 6,
                          border: borderStyle,
                          background: bgStyle,
                          color: textColor,
                          fontSize: 12,
                          fontWeight: 800,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <span>{idx + 1}</span>
                        {isFlagged && (
                          <span
                            aria-hidden="true"
                            style={{
                              position: 'absolute',
                              top: 3,
                              right: 3,
                              width: 6,
                              height: 6,
                              borderRadius: 4,
                              background: '#60A5FA',
                            }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
                </details>
              </header>

              {focusMode && activeQuestion ? (
                <div style={{ display: 'grid', gap: 14 }}>
                  {/* Single Focused Question Card */}
                  <div
                    id={`exam-q-${activeQuestion.id}`}
                    style={{
                      padding: 20,
                      borderRadius: 8,
                      background: 'rgba(15, 23, 42, 0.78)',
                      border: flaggedIds.has(activeQuestion.id)
                        ? '1px dashed #60A5FA'
                        : '1px solid rgba(0, 212, 255, 0.26)',
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                      <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
                        Question {focusIdx + 1} Of {questions.length}
                      </div>
                      <button className="sd-button"
                        type="button"
                        aria-pressed={flaggedIds.has(activeQuestion.id)}
                        onClick={() => toggleFlag(activeQuestion.id)}
                        style={{
                          minHeight: 48,
                          padding: '0 10px',
                          borderRadius: 6,
                          border: flaggedIds.has(activeQuestion.id)
                            ? '1px dashed #60A5FA'
                            : '1px solid rgba(148, 163, 184, 0.25)',
                          background: flaggedIds.has(activeQuestion.id)
                            ? 'rgba(96, 165, 250, 0.16)'
                            : 'rgba(255, 255, 255, 0.03)',
                          color: flaggedIds.has(activeQuestion.id) ? '#BAE6FD' : '#94A3B8',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                        }}
                      >
                        <Flag size={13} color={flaggedIds.has(activeQuestion.id) ? '#60A5FA' : '#94A3B8'} aria-hidden="true" />
                        <span>{flaggedIds.has(activeQuestion.id) ? 'Flagged' : 'Flag For Review'}</span>
                      </button>
                    </div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: '#F8FAFC', marginBottom: 14, lineHeight: 1.5 }}>
                      {activeQuestion.prompt}
                    </div>
                    <QuestionVisual visual={activeQuestion.visual} deckStyle={activeDeckStyle} fourColorDeck={prefs.fourColorDeck} />
                    <div style={{ display: 'grid', gap: 8 }}>
                      {activeQuestion.options.map((opt, optIdx) => {
                        const selected = answers[activeQuestion.id] === opt.id;
                        return (
                          <button className="sd-button"
                            key={opt.id}
                            type="button"
                            aria-pressed={selected}
                            disabled={submitting}
                            onClick={() => {
                              haptic('light');
                              setAnswers((prev) => ({ ...prev, [activeQuestion.id]: opt.id }));
                            }}
                            style={{
                              minHeight: 48,
                              padding: '10px 14px',
                              borderRadius: 8,
                              border: selected ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.22)',
                              background: selected ? 'rgba(0, 212, 255, 0.16)' : 'rgba(255,255,255,0.03)',
                              color: '#F1F5F9',
                              textAlign: 'left',
                              fontSize: 14,
                              cursor: 'pointer',
                            }}
                          >
                            <span style={{ color: '#94A3B8', marginRight: 8, fontWeight: 700 }}>{optIdx + 1}.</span>
                            {opt.label}
                            {selected && <CheckCircle2 size={16} aria-hidden="true" style={{ marginLeft: 8, verticalAlign: 'middle' }} />}
                          </button>
                        );
                      })}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 16, gap: 10 }}>
                      <button className="sd-button"
                        type="button"
                        disabled={focusIdx === 0}
                        onClick={() => setFocusIdx((i) => Math.max(0, i - 1))}
                        style={{
                          minHeight: 48,
                          padding: '0 14px',
                          borderRadius: 8,
                          border: '1px solid rgba(148,163,184,0.28)',
                          background: 'rgba(255,255,255,0.04)',
                          color: focusIdx === 0 ? '#64748B' : '#F1F5F9',
                          fontWeight: 700,
                          fontSize: 13,
                          cursor: focusIdx === 0 ? 'not-allowed' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <ArrowLeft size={14} aria-hidden="true" />
                        <span>Previous</span>
                      </button>

                      {focusIdx < questions.length - 1 && (
                        <button className="sd-button"
                          type="button"
                          onClick={() => setFocusIdx((i) => Math.min(questions.length - 1, i + 1))}
                          style={{
                            minHeight: 48,
                            padding: '0 16px',
                            borderRadius: 8,
                            border: 'none',
                            background: '#00D4FF',
                            color: '#06101F',
                            fontWeight: 800,
                            fontSize: 13,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <span>Next Question</span>
                          <ArrowRight size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                questions.map((q, idx) => {
                  const isFlagged = flaggedIds.has(q.id);
                  return (
                    <div
                      key={q.id}
                      id={`exam-q-${q.id}`}
                      style={{
                        padding: 18,
                        borderRadius: 8,
                        background: 'rgba(15, 23, 42, 0.72)',
                        border: isFlagged
                          ? '1px dashed #60A5FA'
                          : '1px solid rgba(148, 163, 184, 0.16)',
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 12 }}>
                        <div style={{ fontSize: 15, fontWeight: 700, color: '#F8FAFC', flex: '1 1 260px' }}>
                          {idx + 1}. {q.prompt}
                        </div>
                        <button className="sd-button"
                          type="button"
                          aria-pressed={isFlagged}
                          onClick={() => toggleFlag(q.id)}
                          style={{
                            minHeight: 48,
                            padding: '0 10px',
                            borderRadius: 6,
                            border: isFlagged
                              ? '1px dashed #60A5FA'
                              : '1px solid rgba(148, 163, 184, 0.25)',
                            background: isFlagged
                              ? 'rgba(96, 165, 250, 0.16)'
                              : 'rgba(255, 255, 255, 0.03)',
                            color: isFlagged ? '#BAE6FD' : '#94A3B8',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            flexShrink: 0,
                          }}
                        >
                          <Flag size={13} color={isFlagged ? '#60A5FA' : '#94A3B8'} aria-hidden="true" />
                          <span>{isFlagged ? 'Flagged' : 'Flag For Review'}</span>
                        </button>
                      </div>
                      <QuestionVisual visual={q.visual} deckStyle={activeDeckStyle} fourColorDeck={prefs.fourColorDeck} />
                      <div style={{ display: 'grid', gap: 8 }}>
                        {q.options.map((opt) => {
                          const selected = answers[q.id] === opt.id;
                          return (
                            <button className="sd-button"
                              key={opt.id}
                              type="button"
                              aria-pressed={selected}
                              disabled={submitting}
                              onClick={() => {
                                haptic('light');
                                setFocusIdx(idx);
                                setAnswers((prev) => ({ ...prev, [q.id]: opt.id }));
                              }}
                              style={{
                                minHeight: 48,
                                padding: '10px 14px',
                                borderRadius: 8,
                                border: selected ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.22)',
                                background: selected ? 'rgba(0, 212, 255, 0.16)' : 'rgba(255,255,255,0.03)',
                                color: '#F1F5F9',
                                textAlign: 'left',
                                fontSize: 13.5,
                                cursor: 'pointer',
                              }}
                            >
                              {opt.label}
                              {selected && <CheckCircle2 size={16} aria-hidden="true" style={{ marginLeft: 8, verticalAlign: 'middle' }} />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}

              {error && (
                <p role="alert" style={{ color: '#F1F5F9' }}>
                  {error} Your Selections Are Still Here.
                </p>
              )}
              <button className="sd-button"
                type="button"
                disabled={!allAnswered || submitting}
                onClick={handleSubmit}
                style={{
                  minHeight: 52,
                  borderRadius: 8,
                  border: 'none',
                  background: allAnswered ? '#00D4FF' : 'rgba(148, 163, 184, 0.2)',
                  color: allAnswered ? '#06101F' : '#94A3B8',
                  fontWeight: 900,
                  fontSize: 15,
                  cursor: allAnswered && !submitting ? 'pointer' : 'not-allowed',
                }}
              >
                {submitting
                  ? 'Grading Answers On Server...'
                  : allAnswered
                    ? 'Check My Answers'
                    : `Answer All Questions To Submit (${answeredCount}/${questions.length})`}
              </button>
            </section>
          )}
        </main>
      </HubPageShell>
    </PageTransition>
  );
}
