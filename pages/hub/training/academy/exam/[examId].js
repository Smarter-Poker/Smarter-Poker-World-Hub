/**
 * ZERO-TO-HERO POKER ACADEMY - SERVER-GRADED EXAM & QUIZ RUNNER
 * ═══════════════════════════════════════════════════════════════════════════
 * Route: /hub/training/academy/exam/[examId]
 *
 * Supports:
 *   - Course Quizzes:  /hub/training/academy/exam/course-1-1 .. course-5-4 (80% pass)
 *   - Course Test-Outs: /hub/training/academy/exam/course-1-1?mode=testout (90% pass,
 *     once per course, for the course being read; a pass completes its lessons)
 *   - Phase Boss Exams: /hub/training/academy/exam/phase-1 .. phase-5 (85% pass)
 *   - Day 30 Capstone: /hub/training/academy/exam/capstone (85% pass -> Graduate Certificate)
 *
 * BLIND GRADING CONTRACT:
 *   Questions come strictly from GET /api/training/academy/assessment with
 *   correctOptionId & explanation stripped. Grading, unlocks, Mistake Vault
 *   updates, and Diamond milestone payouts run exclusively on POST
 *   /api/training/academy/grade, with the signed attempt the assessment API
 *   issued. A reload or language switch resumes the same attempt.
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
  X,
  XCircle,
} from 'lucide-react';
import styles from '../../../../../src/components/training/academy/AcademyActivities.module.css';
import AcademyReaderHeader from '../../../../../src/components/training/academy/AcademyReaderHeader';
import reader from '../../../../../src/components/training/academy/LessonReader.module.css';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import HubPageShell from '../../../../../src/components/ui/HubPageShell';
import { TableCard } from '../../../../../src/components/sandbox/TableCard';
import { cardAccessibleName } from '../../../../../src/components/training/academy/cardAccessibleName.mjs';
import {
  resolveAcademyDeckStyle,
  useAcademyPrefs,
} from '../../../../../src/lib/academy/academyPrefs';
import { academyCourseOrder } from '../../../../../src/lib/academy/courseOrder.mjs';
import { saveAcademyProgressCache } from '../../../../../src/lib/academy/offlineCache';
import { getAuthUser, getAccessToken, authedFetch, useAuthUser } from '../../../../../src/lib/authUtils';
import {
  ACADEMY_PROVENANCE,
  ALL_LESSONS,
  getLessonMetaById,
} from '../../../../../src/content/academy/curriculum';
import AcademyWidgetErrorBoundary from '../../../../../src/components/training/academy/AcademyWidgetErrorBoundary';
import { recordAcademyFunnelEvent } from '../../../../../src/lib/academy/academyTelemetry';
import { academyRewardReceipts, academyRewardReceiptText } from '../../../../../src/lib/academy/rewardReceipts.mjs';
import { phaseExamPracticeCta } from '../../../../../src/lib/academy/phaseTableHandoff.mjs';
import { trainingSounds } from '../../../../../src/utils/trainingSounds';
import { useHaptics } from '../../../../../src/hooks/useHaptics';
import { academyScrollBehavior } from '../../../../../src/components/training/academy/reducedMotion.mjs';
import { useCourseLanguage } from '../../../../../src/lib/academy/useCourseLanguage';
import { academyUi } from '../../../../../src/content/academy/es/readerUi.mjs';
import { applyLanguageSwitch, createExamRequestGuard, REOPEN_ATTEMPT_CODES } from '../../../../../src/lib/academy/examRequestGuard.mjs';

const GraduationCertificateCard = dynamic(
  () => import('../../../../../src/components/training/academy/GraduationCertificateCard'),
  { ssr: false }
);
const AcademySpotReport = dynamic(
  () => import('../../../../../src/components/training/academy/AcademySpotReport'),
  { ssr: false }
);

// The static page wrapper matches PageTransition disableInitialAnimation
// without shipping unused framer-motion JS in the exam bundle.
const STATIC_PAGE_STYLE = { width: '100%', minHeight: '100dvh' };

// Glossary highlighting renders only inside post-grading explanations, so load
// InlineLingoHighlighter on demand with an instant plain-text fallback.
let examLingoHighlighter = null;
let examLingoHighlighterLoading = null;
function loadExamLingoHighlighter() {
  if (examLingoHighlighter) return Promise.resolve(examLingoHighlighter);
  examLingoHighlighterLoading ||= import('../../../../../src/components/training/academy/InlineLingoHighlighter').then(
    (mod) => {
      examLingoHighlighter = mod.default;
      return examLingoHighlighter;
    },
    () => {
      examLingoHighlighterLoading = null;
      return null;
    }
  );
  return examLingoHighlighterLoading;
}

function ExamExplanationText({ text }) {
  const [Highlighter, setHighlighter] = useState(() => examLingoHighlighter);
  useEffect(() => {
    if (Highlighter) return undefined;
    let live = true;
    loadExamLingoHighlighter().then((loaded) => {
      if (live && loaded) setHighlighter(() => loaded);
    });
    return () => {
      live = false;
    };
  }, [Highlighter]);
  if (Highlighter) return <Highlighter text={text} />;
  return <span style={{ display: 'inline' }}>{text}</span>;
}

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

function sequenceDestination(data) {
  const href = data?.nextHref || data?.next?.href;
  return typeof href === 'string' && (/^\/hub\/poker-academy(?:\?|$)/.test(href) || href.startsWith('/hub/training/academy/'))
    ? href : '/hub/poker-academy';
}

function clearAttempt(key) {
  for (const storage of ['localStorage', 'sessionStorage']) {
    try { window[storage].removeItem(key); } catch { /* Storage is optional. */ }
  }
}

function hasGradeReceipt(data, ownerId) {
  return data?.success === true && typeof data.graded?.passed === 'boolean' &&
    Array.isArray(data.graded.results) && (!data.progress || data.progress.userId === ownerId);
}

function readAttempt(key, questions) {
  try {
    let saved;
    // Quiz drafts follow the account when a browser tab is closed. Read earlier tab-only drafts too.
    for (const storage of ['localStorage', 'sessionStorage']) {
      try {
        const candidate = JSON.parse(window[storage].getItem(key));
        if (candidate && (!saved || (candidate.savedAt || 0) > (saved.savedAt || 0))) saved = candidate;
      } catch { /* A private or full storage area may be unavailable. */ }
    }
    const answers = {};
    let reachable = 0;
    for (const question of questions) {
      const optionId = saved?.answers?.[question.id];
      if (question.versionId && saved?.versions?.[question.id] !== question.versionId) break;
      if (!question.options.some(option => option.id === optionId)) break;
      answers[question.id] = optionId;
      reachable += 1;
    }
    const index = Number.isInteger(saved?.index) ? Math.max(0, Math.min(saved.index, reachable, questions.length - 1)) : 0;
    const flags = Array.isArray(saved?.flags) ? saved.flags : [];
    const flagged = questions.filter((q, position) => position <= reachable && flags.includes(q.id)).map(q => q.id);
    const elapsedSec = Number.isSafeInteger(saved?.elapsedSec) && saved.elapsedSec >= 0 ? saved.elapsedSec : 0;
    const submissionId = typeof saved?.submissionId === 'string' && /^[a-f0-9-]{36}$/i.test(saved.submissionId)
      ? saved.submissionId : null;
    const attemptToken = typeof saved?.attempt === 'string' && saved.attempt.length <= 2048 ? saved.attempt : null;
    return { answers, index, flagged, elapsedSec, submissionId, attemptToken };
  } catch {
    return { answers: {}, index: 0, flagged: [], elapsedSec: 0 };
  }
}

// The attempt saved with this draft, sent back so the server resumes it.
function savedAttemptToken(key) {
  if (!key) return null;
  for (const storage of ['localStorage', 'sessionStorage']) {
    try {
      const token = JSON.parse(window[storage].getItem(key))?.attempt;
      if (typeof token === 'string' && token.length <= 2048) return token;
    } catch { /* Storage is optional. */ }
  }
  return null;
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

function QuestionVisual({ visual, deckStyle, fourColorDeck, lang = 'en', ui = academyUi(lang) }) {
  if (!visual) return null;
  const activeDeckStyle = deckStyle || (fourColorDeck === false ? '2color' : '4color');
  const renderRow = (codes, label) =>
    Array.isArray(codes) && codes.length > 0 ? (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase' }}>{label}</span>
        <div role="group" aria-label={label} style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {codes.map((card, i) => (
            <span key={`${card}-${i}`} role="img" aria-label={cardAccessibleName(card, undefined, lang)} data-academy-card-name="">
              <span aria-hidden="true" style={{ display: 'contents' }}>
                <TableCard card={card} deckStyle={activeDeckStyle} />
              </span>
            </span>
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
      {renderRow(visual.heroCards, ui.heroHand)}
      {renderRow(visual.board, ui.board)}
      {renderRow(visual.villainCards, ui.opponentHand)}
      {(visual.pot != null || visual.bet != null || visual.heroPosition || visual.caption) && (
        <div style={{ fontSize: 12.5, color: '#CBD5E1', display: 'grid', gap: 3 }}>
          {visual.heroPosition && <div><strong>{ui.position}</strong> {visual.heroPosition}</div>}
          {visual.pot != null && <div><strong>{ui.pot}</strong> {visual.pot}</div>}
          {visual.bet != null && <div><strong>{ui.facingBet}</strong> {visual.bet}</div>}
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
  // Course language for prompts, options and graded explanations. Grading is
  // by question id, version and option id, so switching never changes a score.
  const [courseLang, setCourseLang] = useCourseLanguage(router);
  const ui = academyUi(courseLang);
  const courseLangRef = useRef(courseLang);
  courseLangRef.current = courseLang;
  const examId = typeof router.query.examId === 'string' ? router.query.examId : '';
  const queryMode = typeof router.query.mode === 'string' ? router.query.mode.trim().toLowerCase() : '';
  const resolved = resolveAssessmentKind(examId, queryMode);

  const haptic = useHaptics();
  const { user: authUser, loading: authLoading } = useAuthUser();
  const accountId = authUser?.id;
  const isTestOut = resolved?.type === 'course_testout';
  // A test-out draft never mixes with the course quiz draft for the same course.
  const attemptKey = accountId && examId ? `sp_academy_exam_v1:${accountId}:${examId}${isTestOut ? ':testout' : ''}` : null;
  const enteredFromNext = router.query.step === 'last';
  const requestedQuestion = typeof router.query.question === 'string' ? router.query.question : '';
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [assessment, setAssessment] = useState(null);
  const [answers, setAnswers] = useState({});
  const [flaggedIds, setFlaggedIds] = useState(() => new Set());
  const [elapsedSec, setElapsedSec] = useState(0);
  const elapsedRef = useRef(elapsedSec);
  elapsedRef.current = elapsedSec;
  const [gradedPayload, setGradedPayload] = useState(null);
  const [reviewTitles, setReviewTitles] = useState(null);
  useEffect(() => {
    if (!gradedPayload || courseLang !== 'es' || reviewTitles) return undefined;
    let active = true;
    import('../../../../../src/content/academy/es/navigation.mjs')
      .then(({ academyNavigationTitle }) => {
        if (active) setReviewTitles(() => academyNavigationTitle);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [gradedPayload, courseLang, reviewTitles]);
  const [certificate, setCertificate] = useState(null);
  const [certificateError, setCertificateError] = useState(false);
  const [certificateRequest, setCertificateRequest] = useState(0);
  const [assessmentRequest, setAssessmentRequest] = useState(0);
  const [lockedNext, setLockedNext] = useState(null);
  const [testOutClosed, setTestOutClosed] = useState(null);
  const questionHeading = useRef(null);
  const fetchId = useRef(0);
  const requestGuard = useRef(null);
  if (!requestGuard.current) requestGuard.current = createExamRequestGuard();
  const openedReport = useRef(null);
  const [focusIdx, setFocusIdx] = useState(0);
  const [reviewFilter, setReviewFilter] = useState('all'); // 'all' | 'missed'
  const [jarvisCoachState, setJarvisCoachState] = useState(null);
  const jarvisPanelRef = useRef(null);

  useEffect(() => {
    if (!router.isReady || authLoading) return undefined;

    fetchId.current += 1;
    // Clear all exam state on every client-side examId/mode transition
    setAssessment(null);
    setGradedPayload(null);
    setCertificate(null);
    setCertificateError(false);
    setAnswers({});
    setFlaggedIds(new Set());
    setElapsedSec(0);
    setFocusIdx(0);
    setReviewFilter('all');
    setJarvisCoachState(null);
    setError(null);
    setLockedNext(null);
    setTestOutClosed(null);
    setSubmitting(false);

    if (!resolved) {
      setNeedsSignIn(false);
      setLoading(false);
      setError('This Exam Could Not Be Found. Please Return To The Poker Academy Command Center.');
      return undefined;
    }

    const user = getAuthUser();
    if (!user?.id || !getAccessToken()) {
      setNeedsSignIn(true);
      setLoading(false);
      return undefined;
    }

    let active = true;
    setNeedsSignIn(false);
    setLoading(true);

    requestGuard.current.invalidate();
    const resumeAttempt = savedAttemptToken(attemptKey);
    authedFetch(`/api/training/academy/assessment?type=${resolved.type}&targetId=${resolved.targetId}${courseLangRef.current === 'es' ? '&lang=es' : ''}${resumeAttempt ? `&attempt=${encodeURIComponent(resumeAttempt)}` : ''}`)
      .then(async (res) => {
        if (res.status === 401) {
          if (active) setNeedsSignIn(true);
          return null;
        }
        return res.json();
      })
      .then(async (data) => {
        if (!active || !data || getAuthUser()?.id !== user.id) return;
        if (data.success && data.recoverPass === true) {
          // Finish the award for the recorded pass before asking for another attempt.
          try {
            const response = await authedFetch('/api/training/academy/grade', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ assessmentType: resolved.type, targetId: resolved.targetId,
                expectedUserId: user.id, restoreRecordedPass: true,
                ...(courseLangRef.current === 'es' ? { lang: 'es' } : {}) }),
            });
            const restored = await response.json();
            if (!active || getAuthUser()?.id !== user.id) return;
            if (!response.ok || !hasGradeReceipt(restored, user.id) || !restored.graded.passed || restored.progress?.userId !== user.id) {
              throw new Error('Missing recorded pass');
            }
            const questions = Array.isArray(data.questions) ? data.questions : [];
            setFlaggedIds(new Set(readAttempt(attemptKey, questions).flagged));
            setAssessment({ ...data, questions, ownerId: user.id });
            setGradedPayload(restored);
            saveAcademyProgressCache(restored.progress, user.id);
            clearAttempt(attemptKey);
          } catch {
            if (active && getAuthUser()?.id === user.id) setError('Your Passing Score Is Saved. Retry To Finish Recording Your Progress.');
          }
          return;
        }
        if (data?.success) {
          if (!Array.isArray(data.questions) || data.questions.length === 0) {
            setAssessment(null);
            setError('No Questions Are Currently Available For This Assessment. Please Return To The Poker Academy Command Center.');
          } else {
            const saved = readAttempt(attemptKey, data.questions);
            setAnswers(saved.answers);
            setElapsedSec(saved.elapsedSec);
            setFlaggedIds(new Set(saved.flagged));
            setFocusIdx(enteredFromNext && data.passedBefore ? data.questions.length - 1 : saved.index);
            setAssessment({ ...data, ownerId: user.id, submissionId: saved.submissionId || crypto.randomUUID() });
          }
        } else if (data?.code === 'ACADEMY_SEQUENCE_LOCKED') {
          setLockedNext(sequenceDestination(data));
        } else if (data?.code === 'ACADEMY_TESTOUT_USED' || data?.code === 'ACADEMY_TESTOUT_UNAVAILABLE') {
          setTestOutClosed({ code: data.code, href: sequenceDestination(data) });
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
  }, [router.isReady, authLoading, accountId, attemptKey, examId, queryMode, enteredFromNext, assessmentRequest]);

  useEffect(() => {
    if (!assessment || !requestedQuestion) { openedReport.current = null; return; }
    if (openedReport.current?.assessment === assessment && openedReport.current.question === requestedQuestion) return;
    openedReport.current = { assessment, question: requestedQuestion };
    const questions = assessment.questions;
    const index = questions.findIndex(q => q.id === requestedQuestion);
    const firstUnanswered = questions.findIndex(q => !answers[q.id]);
    if (index >= 0 && (assessment.passedBefore || firstUnanswered < 0 || index <= firstUnanswered)) setFocusIdx(index);
  }, [assessment, requestedQuestion, answers]);

  // A language switch with questions on screen fetches the same questions in
  // the new language and swaps only their text: order, answers, flags and the
  // draft stay as they are.
  // The request carries this attempt, so the server resumes it; a late reply
  // for an earlier language, account or attempt is dropped by the guard.
  const assessmentLang = assessment?.lang || 'en';
  const assessmentOwner = assessment?.ownerId;
  const attemptToken = assessment?.attempt?.token || null;
  const attemptId = assessment?.attempt?.id || null;
  const attemptIdRef = useRef(attemptId);
  attemptIdRef.current = attemptId;
  useEffect(() => {
    if (!resolved || !assessmentOwner || gradedPayload || assessmentLang === courseLang) return undefined;
    let active = true;
    const request = fetchId.current;
    const ticket = requestGuard.current.begin({ accountId: assessmentOwner, language: courseLang, attemptId });
    authedFetch(`/api/training/academy/assessment?type=${resolved.type}&targetId=${resolved.targetId}${courseLang === 'es' ? '&lang=es' : ''}${attemptToken ? `&attempt=${encodeURIComponent(attemptToken)}` : ''}`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!active || fetchId.current !== request || !requestGuard.current.accepts(ticket, {
          accountId: getAuthUser()?.id, language: courseLangRef.current, attemptId: attemptIdRef.current })) return;
        setAssessment(current => applyLanguageSwitch(current, data, { accountId: assessmentOwner, language: courseLang }) || current);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [courseLang, assessmentLang, assessmentOwner, attemptToken, attemptId, gradedPayload, resolved?.type, resolved?.targetId]);

  const reviewingPassed = Boolean(assessment?.passedBefore && (enteredFromNext ||
    (requestedQuestion && assessment.questions.some(q => q.id === requestedQuestion))));
  useEffect(() => {
    if (!attemptKey || !assessment || gradedPayload || reviewingPassed || assessment.ownerId !== accountId || assessment.targetId !== resolved?.targetId) return;
    let lastWrite = null;
    function saveDraft(background = false) {
      if (getAuthUser()?.id !== accountId) return;
      const draft = JSON.stringify({ answers, submissionId: assessment.submissionId, attempt: assessment.attempt?.token || null, versions: Object.fromEntries(assessment.questions.map(q => [q.id, q.versionId])), index: focusIdx, flags: [...flaggedIds], elapsedSec: elapsedRef.current, savedAt: Date.now() });
      for (const storage of ['localStorage', 'sessionStorage']) {
        try {
          const area = window[storage];
          // Closing an older tab cannot overwrite a later answer or resurrect a graded attempt.
          if (background && area.getItem(attemptKey) !== lastWrite) return;
          area.setItem(attemptKey, draft);
          lastWrite = draft;
          break;
        } catch { /* Try tab storage when durable storage is full. */ }
      }
    }
    const saveOnExit = () => saveDraft(true);
    const saveWhenHidden = () => { if (document.hidden) saveOnExit(); };
    const saveBeforeNavigation = (url, options) => {
      // Shallow question-link updates already save the new question with its answers.
      if (!options?.shallow || new URL(url, window.location.href).pathname !== window.location.pathname) saveOnExit();
    };
    saveDraft();
    router.events.on('routeChangeStart', saveBeforeNavigation);
    window.addEventListener('pagehide', saveOnExit);
    document.addEventListener('visibilitychange', saveWhenHidden);
    return () => {
      router.events.off('routeChangeStart', saveBeforeNavigation);
      window.removeEventListener('pagehide', saveOnExit);
      document.removeEventListener('visibilitychange', saveWhenHidden);
    };
  }, [router.events, accountId, attemptKey, assessment, gradedPayload, reviewingPassed, resolved?.targetId, answers, focusIdx, flaggedIds]);

  const questions = assessment?.questions || [];
  const answeredCount = questions.filter((q) => Boolean(answers[q.id])).length;
  const allAnswered = questions.length > 0 && answeredCount === questions.length;
  const activeQuestion = questions[focusIdx] || questions[0] || null;
  const conceptBreakdown = useMemo(
    () => (gradedPayload?.graded ? resolveConceptBreakdown(gradedPayload.graded) : []),
    [gradedPayload]
  );

  // Informational Elapsed Pace Clock (counts up while answering, freezes on submit)
  useEffect(() => {
    if (loading || submitting || error || gradedPayload || reviewingPassed || questions.length === 0) return undefined;
    const timer = window.setInterval(() => {
      if (!document.hidden) setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [loading, submitting, error, gradedPayload, reviewingPassed, questions.length]);

  useEffect(() => {
    if (resolved?.type !== 'capstone' || !gradedPayload?.graded?.passed || assessment?.ownerId !== accountId || !accountId) return undefined;
    let active = true;
    setCertificateError(false);
    async function loadCertificate() {
      try {
        const response = await authedFetch('/api/training/academy/certificate');
        const data = await response.json();
        if (!response.ok || !data?.success || !data.certificate?.code) throw new Error('Missing certificate');
        if (active && getAuthUser()?.id === accountId) setCertificate(data.certificate);
      } catch {
        if (active && getAuthUser()?.id === accountId) setCertificateError(true);
      }
    }
    loadCertificate();
    return () => { active = false; };
  }, [accountId, assessment?.ownerId, resolved?.type, gradedPayload, certificateRequest]);

  function toggleFlag(questionId) {
    haptic('light');
    setFlaggedIds((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  }

  function moveToQuestion(index) {
    if (submitting || index < 0 || index >= questions.length) return;
    if (index > focusIdx && !answers[activeQuestion?.id] && !reviewingPassed) return;
    setFocusIdx(index);
    if (requestedQuestion) {
      router.replace({ pathname: router.pathname, query: { ...router.query, question: questions[index].id } },
        undefined, { shallow: true, scroll: false });
    }
    window.requestAnimationFrame(() => {
      questionHeading.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  }

  const progress = gradedPayload?.progress;
  const order = progress && academyCourseOrder(progress.completedLessonIds, progress.bestScoresByTarget);
  const nextUnit = resolved && order?.nextAfter(resolved.targetId);
  const nextStepLink = nextUnit ? { href: nextUnit.href, label: nextUnit.kind === 'complete' ? 'Return To My Study' : `Continue To ${nextUnit.title}` } : null;
  const testOutMissed = isTestOut && gradedPayload && !gradedPayload.graded.passed;
  const backToLessons = testOutMissed && order?.next ? order.next.href : null;

  function previousQuestion() {
    if (focusIdx > 0) moveToQuestion(focusIdx - 1);
    else if (assessment?.previousHref && !submitting) router.push(sequenceDestination({ nextHref: assessment.previousHref }));
  }

  function nextQuestion() {
    if ((!answers[activeQuestion?.id] && !reviewingPassed) || submitting) return;
    if (focusIdx < questions.length - 1) moveToQuestion(focusIdx + 1);
    else if (reviewingPassed && assessment.nextHref) router.push(sequenceDestination(assessment));
    else handleSubmit();
  }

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
        jarvisPanelRef.current?.scrollIntoView({ behavior: academyScrollBehavior(), block: 'center' });
      }, 60);
    }
  }

  async function handleSubmit() {
    if (!allAnswered || focusIdx !== questions.length - 1 || submitting || !resolved) return;
    if (!accountId || getAuthUser()?.id !== accountId) return;
    const request = fetchId.current;
    const ticket = requestGuard.current.begin({ accountId, language: courseLang, attemptId: assessment.attempt?.id || null });
    setSubmitting(true);
    setError(null);
    try {
      const res = await authedFetch('/api/training/academy/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expectedUserId: accountId,
          assessmentType: resolved.type,
          targetId: resolved.targetId,
          bankVersion: assessment.bankVersion,
          attempt: assessment.attempt?.token,
          submissionId: assessment.submissionId,
          ...(courseLang === 'es' ? { lang: 'es' } : {}),
          answers: questions.map(q => ({ questionId: q.id, versionId: q.versionId, selectedOptionId: answers[q.id] })),
        }),
      });
      const data = await res.json();
      if (fetchId.current !== request || getAuthUser()?.id !== accountId) return;
      // Only the account and attempt that submitted may receive this grade;
      // the language may change while grading (the results follow the request).
      if (ticket.accountId !== accountId || ticket.attemptId !== (attemptIdRef.current || null)) return;
      if (res.ok && hasGradeReceipt(data, accountId)) {
        if (data.progress && authUser?.id) {
          saveAcademyProgressCache(data.progress, authUser.id);
        }
        clearAttempt(attemptKey);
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
        window.scrollTo({ top: 0, behavior: academyScrollBehavior() });
        if (data.graded?.passed && typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          import('canvas-confetti')
            .then((mod) => mod.default?.({ particleCount: 70, spread: 70, origin: { y: 0.65 } }))
            .catch(() => {});
        }
      } else if (data?.code === 'ACADEMY_SEQUENCE_LOCKED') {
        setLockedNext(sequenceDestination(data));
      } else if (data?.code === 'ACADEMY_TESTOUT_USED' || data?.code === 'ACADEMY_TESTOUT_UNAVAILABLE') {
        clearAttempt(attemptKey);
        setTestOutClosed({ code: data.code, href: sequenceDestination(data) });
      } else {
        if (data?.code === 'ACADEMY_ASSESSMENT_VERSION_CHANGED') {
          setAssessment(null);
          setError('This Assessment Was Updated. Reload It To Review The Current Questions.');
        } else if (REOPEN_ATTEMPT_CODES.includes(data?.code)) {
          setAssessment(null);
          setError('This Attempt Needs To Be Reopened. Reload It To Continue With Your Saved Answers.');
        } else setError(data?.error || 'Could Not Grade Assessment.');
      }
    } catch {
      if (fetchId.current === request) setError('We Could Not Confirm That This Attempt Was Graded.');
    } finally {
      if (fetchId.current === request) setSubmitting(false);
    }
  }


  return (
    <div style={STATIC_PAGE_STYLE}>
      <SEOHead
        title={`${assessment?.title || 'Academy Assessment'}: Zero-To-Hero Poker Academy`}
        description="Server-Graded Poker Academy Quiz & Phase Boss Exam inside Smarter.Poker Training Games."
        canonical={`/hub/training/academy/exam/${examId || 'phase-1'}`}
        noindex
      />

      <HubPageShell className="training" maxWidth={760} header={null}>
        <main id="main" data-training-authority={ACADEMY_PROVENANCE.authority} className={`smarterdesign ${styles.page} ${styles.resultPage}`}>
          <AcademyReaderHeader courseLang={courseLang} onCourseLangChange={setCourseLang}>
            <p>{ui.examHelp}</p>
            {activeQuestion && !gradedPayload && !lockedNext && <button type="button" className="sd-button"
              aria-pressed={flaggedIds.has(activeQuestion.id)} onClick={() => toggleFlag(activeQuestion.id)}>
              <Flag size={15} aria-hidden="true" /> {flaggedIds.has(activeQuestion.id) ? ui.flagged : ui.flagForReview}
            </button>}
            <AcademySpotReport label={activeQuestion?.id || examId} href={`/hub/training/academy/exam/${examId}?question=${activeQuestion?.id || ''}`} excerpt={activeQuestion?.prompt} />
          </AcademyReaderHeader>

          {needsSignIn && !loading && (
            <section className="sd-panel" aria-labelledby="assessment-first-step" style={{ display: 'grid', gap: 10 }}>
              <h1 id="assessment-first-step" className="sd-section-title">Start With Your First Lesson</h1>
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
                <Link className="sd-button" href={`/auth/login?redirect=${encodeURIComponent(router.asPath)}`} rel="nofollow">
                  Sign In To Take This Quiz
                </Link>
              </details>
            </section>
          )}

          {loading && (
            <div role="status" className={`sd-panel ${styles.status}`}>
              <Loader2 size={26} aria-hidden="true" />
              <p>{ui.loadingAssessment}</p>
            </div>
          )}

          {testOutClosed && !loading && <section className={reader.screen} data-academy-testout-closed={testOutClosed.code}>
            <h1>{testOutClosed.code === 'ACADEMY_TESTOUT_USED' ? 'Your Test-Out For This Course Is Used' : 'This Course Is Already Complete'}</h1>
            <p>{testOutClosed.code === 'ACADEMY_TESTOUT_USED'
              ? 'Each Course Has One Test-Out. Keep Reading The Lessons, Then Take The Course Quiz.'
              : 'You Do Not Need A Test-Out Here. Pick Up Where You Left Off.'}</p>
            <Link className="sd-button sd-primary" href={testOutClosed.href}>Go To My Next Page</Link>
          </section>}

          {lockedNext && !loading && <section className={reader.screen}>
            <h1>Complete The Previous Lesson First</h1>
            <p>Finish Your Current Course Activity To Unlock This Assessment.</p>
            <Link className="sd-button sd-primary" href={lockedNext}>Go To My Next Page</Link>
          </section>}

          {error && !lockedNext && !testOutClosed && !needsSignIn && (!assessment || gradedPayload) && (
            <div className="sd-panel"
              role="alert"
              style={{
                color: '#FCA5A5',
                display: 'grid',
                gap: 12,
              }}
            >
              <div style={{ fontSize: 15, fontWeight: 700 }}>{error}</div>
              {resolved && !assessment && <button type="button" className="sd-button" onClick={() => setAssessmentRequest(n => n + 1)}>Retry Assessment</button>}
              <div>
                <Link className="sd-button sd-primary"
                  href="/hub/poker-academy"
                  style={{
                    minHeight: 48,
                    padding: '0 16px',
                    fontSize: 13.5,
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
            <div className="sd-panel"
              role="status"
              style={{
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
                <Link className="sd-button sd-primary"
                  href="/hub/poker-academy"
                  style={{
                    minHeight: 48,
                    padding: '0 16px',
                    fontSize: 13.5,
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
              <div className="sd-panel" aria-live="polite" data-graded-summary="">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                  {gradedPayload.graded.passed ? (
                    <Award size={26} color="#4ADE80" aria-hidden="true" />
                  ) : (
                    <RotateCcw size={24} color="#60A5FA" aria-hidden="true" />
                  )}
                  <h1 style={{ margin: 0 }}>
                    {isTestOut
                      ? (gradedPayload.graded.passed ? 'Course Tested Out' : 'Keep Reading This Course')
                      : (gradedPayload.graded.passed ? ui.assessmentPassed : ui.reviewTryAgain)}
                  </h1>
                </div>
                {isTestOut && <p data-academy-testout-result style={{ margin: '0 0 10px', fontSize: 14, lineHeight: 1.5, color: '#CBD5E1' }}>
                  {gradedPayload.graded.passed
                    ? 'You Passed The Test-Out. These Lessons Are Marked Complete And Stay Open For Review.'
                    : 'Nothing Is Lost. Your Lessons Pick Up Where You Left Off, And The Course Quiz Is Still Ahead.'}
                </p>}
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

                {academyRewardReceipts(gradedPayload).map(reward => (
                  <div
                    key={reward.milestoneKey}
                    data-academy-reward-receipt={reward.milestoneKey}
                    style={{
                      padding: 12,
                      borderRadius: 8,
                      background: 'rgba(56, 189, 248, 0.14)',
                      border: '1px solid rgba(56, 189, 248, 0.38)',
                      color: '#BAE6FD',
                      fontSize: 13.5,
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      marginBottom: 8,
                    }}
                  >
                    <Gem size={16} aria-hidden="true" />
                    <span>{academyRewardReceiptText(reward)}</span>
                  </div>
                ))}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {gradedPayload.graded.passed && nextStepLink && (
                    <Link className="sd-button sd-primary"
                      href={nextStepLink.href}
                      style={{
                        minHeight: 48,
                        padding: '0 18px',
                        fontSize: 13.5,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <span>{nextStepLink.label}</span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  )}

                  {gradedPayload.graded.passed && !nextStepLink && <Link className="sd-button sd-primary" href="/hub/poker-academy">Return To Poker Academy</Link>}

                  {(() => {
                    // Phases 1 to 4 end at the practice table: 20 hands with play credits, then a review.
                    const practiceCta = phaseExamPracticeCta({ assessmentType: resolved?.type, targetId: resolved?.targetId, passed: gradedPayload.graded.passed });
                    return practiceCta && (
                      <Link className="sd-button" href={practiceCta.href} data-phase-practice-cta={resolved.targetId}
                        style={{ minHeight: 48, padding: '0 16px', fontSize: 13.5, display: 'inline-flex', alignItems: 'center' }}>
                        {practiceCta.label}
                      </Link>
                    );
                  })()}

                  {testOutMissed && <Link className="sd-button sd-primary" href={backToLessons || '/hub/poker-academy'}>
                    Back To My Lessons
                  </Link>}

                  {!gradedPayload.graded.passed && !isTestOut && (
                    <button className="sd-button"
                      type="button"
                      onClick={() => {
                        setGradedPayload(null);
                        setAssessment(current => ({ ...current, submissionId: crypto.randomUUID() }));
                        setAnswers({});
                        setFlaggedIds(new Set());
                        setElapsedSec(0);
                        setFocusIdx(0);
                        setJarvisCoachState(null);
                        window.scrollTo({ top: 0, behavior: academyScrollBehavior() });
                      }}
                      style={{ minHeight: 48, padding: '0 16px', fontSize: 13.5 }}
                    >
                      Retake Assessment
                    </button>
                  )}
                </div>
              </div>

              {certificate && <GraduationCertificateCard certificate={certificate} />}
              {certificateError && <div className="sd-panel" role="status">
                <p>Your Final Exam Is Passed. Your Certificate Could Not Be Loaded.</p>
                <button type="button" className="sd-button" onClick={() => setCertificateRequest(n => n + 1)}>Retry Certificate</button>
              </div>}

              {(gradedPayload.graded.results.length > 0 || conceptBreakdown.length > 0) && <details className={styles.review}>
                <summary>{gradedPayload.graded.results.length > 0 ? ui.detailedReview : ui.whereToFocus}</summary>
              {/* Concept-Mastery Breakdown Card */}
              {conceptBreakdown.length > 0 && (
                <div className="sd-panel"
                  aria-label="Concept-Mastery Breakdown"
                  style={{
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

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 10 }}>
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
                          {item.accuracyPct < 100 && item.courseHref && order?.canReadLesson(item.reviewLessonId) && (
                            <div>
                              <Link className="sd-button"
                                href={item.courseHref}
                                style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12 }}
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

              {gradedPayload.graded.results.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <h2 style={{ margin: '4px 0 0', fontSize: 18, fontWeight: 800 }}>
                  Detailed Answer Review (Missed Items Added To Your Mistake Vault)
                </h2>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <button className="sd-button"
                    type="button"
                    aria-pressed={reviewFilter === 'all'}
                    onClick={() => setReviewFilter('all')}
                    style={{ minHeight: 48, padding: '0 12px', fontSize: 12 }}
                  >
                    All ({gradedPayload.graded.results.length})
                  </button>
                  <button className="sd-button"
                    type="button"
                    aria-pressed={reviewFilter === 'missed'}
                    onClick={() => setReviewFilter('missed')}
                    style={{ minHeight: 48, padding: '0 12px', fontSize: 12 }}
                  >
                    Missed Only ({gradedPayload.graded.results.filter((item) => !item.isCorrect).length})
                  </button>
                  {flaggedIds.size > 0 && <button className="sd-button" type="button" aria-pressed={reviewFilter === 'flagged'}
                    onClick={() => setReviewFilter('flagged')} style={{ minHeight: 48, padding: '0 12px', fontSize: 12 }}>
                    Flagged ({flaggedIds.size})
                  </button>}
                </div>
              </div>}

              {/* Inline Jarvis Missed-Question Coaching Panel */}
              {jarvisCoachState && (
                <div className="sd-panel"
                  ref={jarvisPanelRef}
                  role="region"
                  aria-label="Jarvis Missed Question Coach"
                  style={{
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
                        fontSize: 12,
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
                  .filter(({ r }) => reviewFilter === 'all' || (reviewFilter === 'flagged' ? flaggedIds.has(r.questionId) : !r.isCorrect))
                  .map(({ r, idx }) => {
                  const reviewMeta = order?.canReadLesson(r.reviewLessonId) ? getLessonMetaById(r.reviewLessonId) : null;
                  const correctOpt = r.options.find((o) => o.id === r.correctOptionId);
                  const chosenOpt = r.options.find((o) => o.id === r.selectedOptionId);
                  return (
                    <div className="sd-panel"
                      key={r.questionId}
                      data-review-question={r.questionId}
                    >
                      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 8 }}>
                        {r.isCorrect ? (
                          <CheckCircle2 size={18} color="#4ADE80" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                        ) : (
                          <XCircle size={18} color="#F87171" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                        )}
                        <strong style={{ fontSize: 14.5, color: '#F8FAFC' }}>
                          {idx + 1}. {r.prompt}{' '}
                          <span data-review-verdict="" style={{ fontSize: 12, fontWeight: 800, color: r.isCorrect ? '#86EFAC' : '#FCA5A5' }}>
                            {r.isCorrect ? '(Correct)' : '(Missed)'}
                          </span>
                        </strong>
                      </div>
                      <details><summary style={{ minHeight: 44, alignContent: 'center' }}>Question Help</summary><AcademySpotReport label={r.questionId} href={`/hub/training/academy/exam/${examId}?question=${r.questionId}`} excerpt={r.prompt} /></details>
                      <div style={{ fontSize: 13, color: '#CBD5E1', display: 'grid', gap: 4, paddingLeft: 26 }}>
                        <div>
                          <strong>{ui.yourAnswer}</strong>{' '}
                          <span data-chosen-answer style={{ color: r.isCorrect ? '#86EFAC' : '#FCA5A5' }}>
                            {chosenOpt?.label || ui.unanswered}
                          </span>
                        </div>
                        {!r.isCorrect && (
                          <div>
                            <strong>{ui.bestAnswer}</strong>{' '}
                            <span data-best-answer style={{ color: '#86EFAC' }}>{correctOpt?.label}</span>
                          </div>
                        )}
                        <div style={{ marginTop: 4, color: '#E2E8F0', lineHeight: 1.55 }}>
                          <ExamExplanationText text={r.explanation || ''} />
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
                                fontSize: 12.5,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                              }}
                            >
                              <Bot size={14} color="#00D4FF" aria-hidden="true" />
                              <span>Ask Jarvis Why I Missed This</span>
                            </button>

                            {reviewMeta && (
                              <Link className="sd-button"
                                href={`/hub/training/academy/${reviewMeta.phaseId}/${reviewMeta.courseId}?lesson=${reviewMeta.id}`}
                                style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5 }}
                              >
                                <span>{courseLang === 'es' ? 'Repasar la lección:' : 'Review Lesson:'} {reviewTitles?.(courseLang, reviewMeta.id, reviewMeta.title) || reviewMeta.title}</span>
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
              </details>}
            </section>
          )}

          {!loading && !needsSignIn && !gradedPayload && !lockedNext && !testOutClosed && activeQuestion && (
            <article className={reader.reader} aria-label="Assessment" lang={assessment.lang === 'es' ? 'es' : 'en'}>
              <section className={reader.screen} aria-labelledby="exam-question">
                <p className={reader.number}>{ui.questionCounter(assessment.title, focusIdx + 1, questions.length)}</p>
                {isTestOut && focusIdx === 0 && <p data-academy-testout-intro style={{ margin: '0 0 10px', fontSize: 14, lineHeight: 1.5, color: '#BAE6FD' }}>
                  {ui.testOutIntro(assessment.passThreshold)}
                </p>}
                <h1 id="exam-question" ref={questionHeading} tabIndex={-1}>{activeQuestion.prompt}</h1>
                <QuestionVisual visual={activeQuestion.visual} lang={courseLang} deckStyle={activeDeckStyle} fourColorDeck={prefs.fourColorDeck} ui={ui} />
                <div className={reader.answers} role="group" aria-labelledby="exam-question">
                  {activeQuestion.options.map(opt => (
                    <button key={opt.id} type="button" data-training-raw-control="true"
                      className={styles.examAnswer} aria-pressed={answers[activeQuestion.id] === opt.id} disabled={submitting}
                      onClick={() => {
                        haptic('light');
                        setAnswers(previous => ({ ...previous, [activeQuestion.id]: opt.id }));
                      }}>
                      <span className={reader.optionText}>{opt.label}</span>
                    </button>
                  ))}
                </div>
                {error && <p role="alert" className={reader.feedback}>{error}</p>}
              </section>
              <nav className={reader.turns} aria-label={ui.assessmentPages}>
                <button type="button" data-training-raw-control="true" disabled={submitting || (focusIdx === 0 && !assessment.previousHref)}
                  aria-label={focusIdx === 0 ? ui.previousPage : ui.previousQuestion}
                  onClick={previousQuestion}>
                  <ArrowLeft size={16} aria-hidden="true" /> {ui.previous}
                </button>
                <button type="button" data-training-raw-control="true" disabled={submitting || (!answers[activeQuestion.id] && !reviewingPassed)}
                  aria-label={focusIdx + 1 < questions.length ? ui.nextQuestion : reviewingPassed ? ui.nextContinue : ui.nextSubmit}
                  aria-busy={submitting || undefined}
                  onClick={nextQuestion}>
                  {ui.next} <ArrowRight size={16} aria-hidden="true" />
                </button>
              </nav>
            </article>
          )}
        </main>
      </HubPageShell>
    </div>
  );
}
