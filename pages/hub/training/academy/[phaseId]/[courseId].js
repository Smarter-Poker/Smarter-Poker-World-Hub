import { reviewedGameId } from '../../../../../src/lib/training/trainingReviewCoverage.mjs';
import { SUPPORTED_LAB_OVERRIDES } from '../../../../../src/lib/academy/courseContinuation.mjs';
/**
 * ZERO-TO-HERO POKER ACADEMY - INTERACTIVE COURSE & LESSON PLAYER
 * ═══════════════════════════════════════════════════════════════════════════
 * Route: /hub/training/academy/[phaseId]/[courseId]
 *
 * Features:
 *   - Phase 1 Lessons 1-2 freely previewable even signed-out
 *   - One teaching point per screen, with Previous/Next and a separate Course Menu
 *   - Rich visual LessonCanvas (Card.tsx, Chip.tsx, Lingo popovers, pokerMath.js)
 *   - Embedded Phase-Locked "Explain Like I'm Brand New" Jarvis Tutor
 *   - Server-persisted Lesson Completion (+ Streak / Day progression)
 *   - Ordered lesson checks and chapter quiz progression
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  ArrowRight,
  CheckCircle2,
  Gamepad2,
} from 'lucide-react';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../../src/components/ui/HubPageShell';
import { getAuthUser, getAccessToken, authedFetch } from '../../../../../src/lib/authUtils';
import {
  clearGuestPreviewCredits,
  recordGuestLessonPreview,
  hasGuestCourseToTransfer,
  loadGuestProgress,
  syncGuestProgressToAccount,
} from '../../../../../src/lib/academy/academyPrefs';
import {
  clearAcademyProgressCache,
  flushOfflineCompletionQueue,
  loadAcademyProgressCache,
  loadOfflinePhasePack,
  verifiedOfflinePhasePack,
  queueOfflineLessonCompletion,
  saveAcademyProgressCache,
} from '../../../../../src/lib/academy/offlineCache';
import {
  OFFLINE_SAVED_STATUS,
  enqueueOfflineCompletion,
  flushOfflineCompletions,
  isOfflineOrTransientFailure,
  removeOfflineCompletion,
} from '../../../../../src/lib/academy/offlineCompletionQueue.mjs';
import { courseLabRun } from '../../../../../src/lib/academy/courseLabResult.mjs';
import { recordAcademyFunnelEvent } from '../../../../../src/lib/academy/academyTelemetry';
import {
  ACADEMY_PROVENANCE,
  ALL_COURSES,
  ALL_LESSONS,
  getCourseById,
  getGoalTrackPhase5Note,
  getPhaseById,
} from '../../../../../src/content/academy/curriculum';
import { buildCourseVideoSchema } from '../../../../../src/content/academy/videoSchema';
import {
  loadCourseLessonMap,
  loadPhaseLessons,
} from '../../../../../src/content/academy/phases/loadPhaseLessons';
import AcademyWidgetErrorBoundary from '../../../../../src/components/training/academy/AcademyWidgetErrorBoundary';
import { academyCourseOrder, academyTestOutHref } from '../../../../../src/lib/academy/courseOrder.mjs';
import { normalizeReaderPage, readerPageSuffix } from '../../../../../src/lib/academy/readerPage.mjs';
import AcademyReaderHeader from '../../../../../src/components/training/academy/AcademyReaderHeader';
import lessonStyles from '../../../../../src/components/training/academy/AcademyLesson.module.css';
import LessonCanvas from '../../../../../src/components/training/academy/LessonCanvas';
import { useCourseLanguage } from '../../../../../src/lib/academy/useCourseLanguage';
import { normalizeCourseLangPref } from '../../../../../src/lib/academy/academyPrefs';
import { lessonForCourseLang, loadSpanishLessonsForPhase } from '../../../../../src/content/academy/es/loadSpanish.mjs';
import { topicForLessonId } from '../../../../../src/content/academy/lessonRegistry.mjs';
import { trainingSounds } from '../../../../../src/utils/trainingSounds';
import { useHaptics } from '../../../../../src/hooks/useHaptics';

// Loaded on demand for lab mode and the closed Course Menu dialog so initial
// lesson pages stay well inside their First-Load JS bundle budget.
const AcademyShellHeader = dynamic(() => import('../../../../../src/components/training/academy/AcademyShellHeader'));
const CourseSeoGeoAeoSection = dynamic(() => import('../../../../../src/components/training/academy/CourseSeoGeoAeoSection'));
const AcademyCourseQuizReward = dynamic(
  () => import('../../../../../src/components/training/academy/AcademyCourseQuizReward'),
  { ssr: false }
);

// Readers load the lab catalogue when they enter a lab. The direct lab route
// still server-renders the same component and its accessible controls.
const LabDispatcher = dynamic(() => import('../../../../../src/components/training/academy/labs/LabDispatcher'));

const FirstSessionChecklist = dynamic(
  () => import('../../../../../src/components/training/academy/FirstSessionChecklist'),
  { ssr: false }
);

// The tutor sits inside a closed <details> at the foot of the lesson, so it is
// loaded after the lesson has painted instead of in the page's first script.
const JarvisBeginnerTutor = dynamic(
  () => import('../../../../../src/components/training/academy/JarvisBeginnerTutor'),
  { ssr: false }
);
// Spaced review: due cards, under a finished lesson. Loaded after paint.
const AcademyReaderReviewNudge = dynamic(
  () => import('../../../../../src/components/training/academy/AcademyReaderReviewNudge'),
  { ssr: false }
);
const AcademyInlineVideoButton = dynamic(
  () => import('../../../../../src/components/training/academy/AcademyInlineVideoButton'),
  { ssr: false }
);
const AcademySpotReport = dynamic(
  () => import('../../../../../src/components/training/academy/AcademySpotReport'),
  { ssr: false }
);

const PHASE_KICKOFF_VIDEO_SLUGS = Object.freeze({
  1: 'phase-1-intro-absolute-basics',
  2: 'phase-2-intro-lingo-and-live-etiquette',
  3: 'phase-3-intro-preflop-and-math',
  4: 'phase-4-intro-postflop-mastery',
  5: 'phase-5-intro-exploits-tournaments-mindset',
});

// The static page wrapper. This is exactly what PageTransition renders for
// `disableInitialAnimation` (an ordinary div, so server-rendered lesson text is
// never held at opacity 0). It is written here because importing PageTransition
// also imports framer-motion, which this page would then ship without using.
const STATIC_PAGE_STYLE = { width: '100%', minHeight: '100dvh' };



const PHASE5_GOAL_TRACK_COACHING = Object.freeze({
  live_cash: {
    badge: 'Live Casino Cash Focus · Days 26-30',
    headline: 'Apply Phase 5 Exploits & Table Discipline To Live 1/2 & 1/3 Cash',
    detail:
      'Practice Value Betting Against Frequent Callers, Protect Your Cards And Stop At Your Personal Time Or Loss Limit.',
    ctaHref: '/hub/poker-near-me/lobby',
    ctaLabel: 'Explore Live Rooms Near Me',
  },
  online_cash: {
    badge: 'Club Arena Online Cash Focus · Days 26-30',
    headline: 'Apply Phase 5 Range Reading & Tilt Control To 6-Max Play-Credit Cash',
    detail:
      'Focus On Fast 6-Max Positional Pressure, Spotting Capped Check-Back Lines, And Taking Disciplined Breaks Before Tilt Impacts Your Stack.',
    ctaHref: '/hub/club-arena',
    ctaLabel: 'Practice In Club Arena',
    externalAnchor: true,
  },
  home_game: {
    badge: 'Home Game Cash Focus · Days 26-30',
    headline: 'Apply Phase 5 Multiway Value & Etiquette To Friendly Home Games',
    detail:
      'Size Up Pre-Flop Isolation Raises Against Multiway Limpers, Avoid Fancy Bluffs Against Sticky Callers, And Keep Table Atmosphere Friendly.',
    ctaHref: '/hub/club-arena',
    ctaLabel: 'Play Friendly Club Tables',
    externalAnchor: true,
  },
  mtt: {
    badge: 'Tournament / MTT Focus · Days 26-30',
    headline: 'Apply Phase 5 Push/Fold, Bubble ICM & Short-Stack Mastery To Tournaments',
    detail:
      'Track Your Stack In Big Blinds Every Level, Attack Tight Bubble Stacks With Fold Equity, And Protect Tournament Survival Around Pay Jumps.',
    ctaHref: '/hub/training?category=MTT',
    ctaLabel: 'Open MTT Training Drills',
  },
});

export default function AcademyCoursePlayerPage({
  initialPhaseId = '',
  initialCourseId = '',
  ssrLessons = {},
  offlineReaderDocument = false,
  courseVideoSchema = null,
  courseSeoTitle = '',
  courseSeoDescription = '',
  courseJsonLd = null,
  courseSeoSectionData = null,
  bridgeGameNames = {},
  hasTournamentDrills = false,
  ssrSpanish = null,
}) {
  const router = useRouter();
  // Course language: ?lang=en|es for this view, else the saved preference,
  // else English. Spanish text is a lazy overlay on the English lesson; the
  // English lesson stays the reader authority (pages, answers, receipts).
  const [courseLang, setCourseLang] = useCourseLanguage(router);
  const [spanishByTopic, setSpanishByTopic] = useState(() => ssrSpanish?.lessons || {});
  function lessonTitle(meta) {
    return (courseLang === 'es' && spanishByTopic[topicForLessonId(meta.id)]?.lesson?.headline) || meta.title;
  }
  const [spanishPhases, setSpanishPhases] = useState(() => (ssrSpanish?.phaseId ? [ssrSpanish.phaseId] : []));
  const phaseId =
    (typeof router.query.phaseId === 'string' && router.query.phaseId) || initialPhaseId;
  const courseId =
    (typeof router.query.courseId === 'string' && router.query.courseId) || initialCourseId;
  const queryLesson = typeof router.query.lesson === 'string' ? router.query.lesson : '';
  const readerPage = normalizeReaderPage(router.query.step);
  const queryTab = typeof router.query.tab === 'string' ? router.query.tab : '';
  const queryLab = typeof router.query.lab === 'string' ? router.query.lab.trim().toLowerCase() : '';
  const labOverrideId = Object.prototype.hasOwnProperty.call(SUPPORTED_LAB_OVERRIDES, queryLab)
    ? queryLab
    : '';

  const phase = getPhaseById(phaseId);
  const course = getCourseById(courseId);

  const haptic = useHaptics();
  const [authUser, setAuthUser] = useState(null);
  const [identityReady, setIdentityReady] = useState(false);
  const [guestCredits, setGuestCredits] = useState([]);
  const [progress, setProgress] = useState(null);
  const [progressFailed, setProgressFailed] = useState(false);
  const [settledReader, setSettledReader] = useState(null);
  const [courseTransferPending, setCourseTransferPending] = useState(false);
  const [progressRequest, setProgressRequest] = useState(0);
  const [activeTab, setActiveTab] = useState(queryTab === 'lab' ? 'lab' : 'lesson');
  const [activeLessonId, setActiveLessonId] = useState(
    () => course?.lessons.some(lesson => lesson.id === queryLesson) ? queryLesson : course?.lessons?.[0]?.id || ''
  );
  const [clientLessonMap, setClientLessonMap] = useState(() => ssrLessons || {});
  const [offlinePack, setOfflinePack] = useState(null);
  const [verifiedPhase, setVerifiedPhase] = useState(null);
  const [checkedPhase, setCheckedPhase] = useState(null);
  const [disconnected, setDisconnected] = useState(offlineReaderDocument);
  useEffect(() => {
    const update = () => setDisconnected(navigator.onLine === false);
    setDisconnected(offlineReaderDocument || navigator.onLine === false);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, [offlineReaderDocument]);
  const [scrollFraction, setScrollFraction] = useState(0);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [labStatusMsg, setLabStatusMsg] = useState('');
  const [labGuestNotice, setLabGuestNotice] = useState(false);
  const [labCompletedLocal, setLabCompletedLocal] = useState(false);
  const [shieldActivated, setShieldActivated] = useState(false);
  const [playlistMode, setPlaylistMode] = useState(false);
  const helpRef = useRef(null);
  const [readerToolsHost, setReaderToolsHost] = useState(null);
  const [visibleReaderPlace, setVisibleReaderPlace] = useState(null);
  const completionView = [authUser?.id, courseId, activeLessonId, activeTab, readerPage].join('/');
  const currentCompletionView = useRef(null);
  useEffect(() => {
    currentCompletionView.current = completionView;
    return () => { currentCompletionView.current = null; };
  }, [completionView]);
  const rememberVisiblePage = useCallback((lessonId, page) => {
    const owner = authUser?.id || null;
    setVisibleReaderPlace(previous => previous?.owner === owner && previous.lessonId === lessonId && previous.page === page
      ? previous : { owner, lessonId, page });
  }, [authUser?.id]);
  const labRequestRef = useRef(0);
  const lastViewedLesson = useRef(null);
  const recordLessonView = useCallback((lessonId) => {
    if (!lessonId || lastViewedLesson.current === lessonId) return;
    lastViewedLesson.current = lessonId;
    recordAcademyFunnelEvent({ eventType: 'lesson_view', phaseId, courseId, lessonId });
  }, [phaseId, courseId]);

  const routerRef = useRef(router);
  routerRef.current = router;
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      window.navigator?.webdriver ||
      !phase?.id ||
      !course?.id
    ) {
      return undefined;
    }
    const idx = ALL_COURSES.findIndex((c) => c.id === course.id);
    const upcomingCourse = idx >= 0 ? ALL_COURSES[idx + 1] : null;
    const timer = window.setTimeout(() => {
      if (upcomingCourse && typeof routerRef.current?.prefetch === 'function') {
        routerRef.current
          .prefetch(`/hub/training/academy/${upcomingCourse.phaseId}/${upcomingCourse.id}`)
          .catch(() => {});
      }
      const kickoffSlug = PHASE_KICKOFF_VIDEO_SLUGS[phase.number];
      if (kickoffSlug && typeof window.fetch === 'function') {
        window.fetch(`/academy/clips/${kickoffSlug}.vtt`, { cache: 'force-cache' }).catch(() => {});
        window.fetch(`/academy/clips/${kickoffSlug}.es.vtt`, { cache: 'force-cache' }).catch(() => {});
      }
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [phase?.id, phase?.number, course?.id]);

  const activeLessonMeta = course
    ? course.lessons.find((l) => l.id === activeLessonId) || course.lessons[0]
    : null;
  const selectLesson = useCallback(
    (nextLessonId, { scrollTop = false, step = 1 } = {}) => {
      if (!nextLessonId) return;
      setActiveTab('lesson');
      setActiveLessonId(nextLessonId);
      setStatusMsg('');
      if (phase?.id && course?.id) {
        router.replace(
          {
            pathname: '/hub/training/academy/[phaseId]/[courseId]',
            query: { phaseId: phase.id, courseId: course.id, lesson: nextLessonId, ...(step === 1 ? {} : { step }) },
          },
          `/hub/training/academy/${phase.id}/${course.id}?lesson=${encodeURIComponent(nextLessonId)}${readerPageSuffix(step)}`,
          { shallow: true }
        );
      }
      if (scrollTop && typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
    },
    [phase?.id, course?.id, router]
  );

  const selectTab = useCallback(
    (nextTab, { scrollTop = false } = {}) => {
      const normalized = nextTab === 'lab' ? 'lab' : 'lesson';
      setActiveTab(normalized);
      if (phase?.id && course?.id) {
        if (normalized === 'lab') {
          const nextQuery = labOverrideId
            ? { phaseId: phase.id, courseId: course.id, tab: 'lab', lab: labOverrideId }
            : { phaseId: phase.id, courseId: course.id, tab: 'lab' };
          const nextAs = labOverrideId
            ? `/hub/training/academy/${phase.id}/${course.id}?tab=lab&lab=${encodeURIComponent(labOverrideId)}`
            : `/hub/training/academy/${phase.id}/${course.id}?tab=lab`;
          router.replace(
            {
              pathname: '/hub/training/academy/[phaseId]/[courseId]',
              query: nextQuery,
            },
            nextAs,
            { shallow: true }
          );
        } else {
          const targetLesson = activeLessonMeta?.id || course.lessons?.[0]?.id || '';
          const nextQuery = targetLesson
            ? { phaseId: phase.id, courseId: course.id, lesson: targetLesson, ...(readerPage === 1 ? {} : { step: readerPage }) }
            : { phaseId: phase.id, courseId: course.id };
          const nextAs = targetLesson
            ? `/hub/training/academy/${phase.id}/${course.id}?lesson=${encodeURIComponent(targetLesson)}${readerPageSuffix(readerPage)}`
            : `/hub/training/academy/${phase.id}/${course.id}`;
          router.replace(
            { pathname: '/hub/training/academy/[phaseId]/[courseId]', query: nextQuery },
            nextAs,
            { shallow: true }
          );
        }
      }
      if (scrollTop && typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
    },
    [phase?.id, course?.id, course?.lessons, activeLessonMeta?.id, labOverrideId, readerPage, router]
  );

  useEffect(() => {
    if (ssrLessons && typeof ssrLessons === 'object') {
      setClientLessonMap((prev) => ({ ...prev, ...ssrLessons }));
    }
  }, [ssrLessons]);

  // Offline Commute / Flight Mode Pack detection + seamless lesson body fallback
  useEffect(() => {
    if (!phase?.id) {
      setOfflinePack(null);
      return;
    }
    let active = true;
    setVerifiedPhase(null);
    setCheckedPhase(null);
    void verifiedOfflinePhasePack(phase.id).then(result => {
      if (active) {
        setVerifiedPhase(result?.phaseId || null);
        setCheckedPhase(phase.id);
      }
    });
    const pack = loadOfflinePhasePack(phase.id);
    setOfflinePack(pack);
    if (pack?.lessons && typeof pack.lessons === 'object') {
      setClientLessonMap((prev) => ({ ...pack.lessons, ...prev }));
    }
    return () => { active = false; };
  }, [phase?.id]);

  useEffect(() => {
    let active = true;
    const user = getAuthUser();
    setSettledReader(null);
    setCourseTransferPending(hasGuestCourseToTransfer(user?.id));
    setAuthUser(user);
    setIdentityReady(true);
    setGuestCredits(loadGuestProgress().previewedLessons);
    if (!user?.id) {
      setProgress(null);
      clearAcademyProgressCache();
      return undefined;
    }
    setProgressFailed(false);
    const cached = loadAcademyProgressCache(user.id);
    setProgress(cached || null);
    if (!getAccessToken() || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      setProgressFailed(true);
      setSettledReader(user.id);
      return undefined;
    }

    (async () => {
      try {
        const flushed = await flushOfflineCompletionQueue(authedFetch, user.id, () => getAuthUser()?.id);
        const queuedSync = await flushOfflineCompletions({
          userId: user.id,
          courseType: 'course-1',
          currentUserId: () => getAuthUser()?.id,
          sendFn: (item) => authedFetch('/api/training/academy/lesson-complete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              expectedUserId: user.id,
              lessonId: item.lessonId,
              labCompleted: Boolean(item.payload?.labCompleted),
              page: item.payload?.page,
              answerIndex: item.payload?.answerIndex,
            }),
          }),
        });
        if (active && flushed.flushedCount > 0 && flushed.lastProgress) {
          setProgress(flushed.lastProgress);
          saveAcademyProgressCache(flushed.lastProgress, user.id);
          setStatusMsg('Offline Progress Synced To Server!');
        } else if (active && queuedSync.flushedCount > 0) {
          setStatusMsg('Offline Progress Synced To Server!');
        }
      } catch {
        // Keep queue intact for next retry
      }

      try {
        const res = await authedFetch('/api/training/academy/progress');
        const data = res.ok ? await res.json() : null;
        if (!active) return;
        if (!data?.success || data.userId !== user.id) throw new Error('No account progress receipt');
        if (getAuthUser()?.id !== user.id) return;
        const synced = await syncGuestProgressToAccount({
          userId: user.id, authedFetchFn: authedFetch,
          completedLessons: data.completedLessonIds || [],
        });
        if (!active || getAuthUser()?.id !== user.id) return;
        if (synced.courseTransferPending) {
          setCourseTransferPending(true);
          throw new Error('Guest course transfer needs a retry');
        }
        let confirmed = data;
        if (synced?.syncedLessons > 0 || synced?.syncedReaderPage > 0) {
          const refreshed = await authedFetch('/api/training/academy/progress');
          confirmed = refreshed.ok ? await refreshed.json() : null;
          if (!active || getAuthUser()?.id !== user.id) return;
          if (!confirmed?.success || confirmed.userId !== user.id) throw new Error('No transferred progress receipt');
          setStatusMsg(synced.syncedLessons > 0 ? 'Guest Preview Lessons Synced To Your Academy Account!' : 'Your Reading Place Was Saved.');
        }
        setCourseTransferPending(false);
        setProgress(confirmed);
        saveAcademyProgressCache(confirmed, user.id);
      } catch {
        if (active) setProgressFailed(true);
      } finally {
        if (active) setSettledReader(user.id);
      }
    })();

    return () => {
      active = false;
    };
  }, [progressRequest]);

  useEffect(() => {
    function refreshIdentity() {
      const owner = getAuthUser()?.id || null;
      if (owner !== (authUser?.id || null)) {
        setProgress(null);
        setVisibleReaderPlace(null);
        setProgressRequest(n => n + 1);
      }
      if (!owner) setGuestCredits(loadGuestProgress().previewedLessons);
    }
    window.addEventListener('storage', refreshIdentity);
    window.addEventListener('focus', refreshIdentity);
    return () => {
      window.removeEventListener('storage', refreshIdentity);
      window.removeEventListener('focus', refreshIdentity);
    };
  }, [authUser?.id]);

  useEffect(() => {
    const handleOnline = () => setProgressRequest(n => n + 1);
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  // Sync deep-linked ?lesson= ONLY when course or queryLesson changes (never trap clicks on other lessons)
  useEffect(() => {
    if (!course) return;
    if (queryLesson && course.lessons.some((l) => l.id === queryLesson)) {
      setActiveLessonId(queryLesson);
    } else {
      setActiveLessonId((prev) =>
        prev && course.lessons.some((l) => l.id === prev) ? prev : course.lessons[0]?.id || ''
      );
    }
  }, [course?.id, queryLesson]);

  // Reset tab & transient status cleanly whenever switching courses (or honoring ?tab=lab deep link)
  useEffect(() => {
    setActiveTab(queryTab === 'lab' ? 'lab' : 'lesson');
    setStatusMsg('');
    setLabStatusMsg('');
    setLabGuestNotice(false);
    setLabCompletedLocal(false);
    setShieldActivated(false);
    setPlaylistMode(false);
    labRequestRef.current += 1;
  }, [courseId, queryTab, queryLab, authUser?.id]);

  useEffect(() => {
    if (courseLang !== 'es' || !phase?.id || spanishPhases.includes(phase.id)) return undefined;
    let cancelled = false;
    loadSpanishLessonsForPhase(phase.id)
      .then((entries) => {
        if (cancelled) return;
        setSpanishByTopic((prev) => ({ ...prev, ...entries }));
        setSpanishPhases((prev) => (prev.includes(phase.id) ? prev : [...prev, phase.id]));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [courseLang, phase?.id, spanishPhases]);

  // Lazy per-phase fallback ONLY if client navigation ever requests a lesson not in ssrLessons
  useEffect(() => {
    const targetId = activeLessonMeta?.id;
    if (!phase?.id || !targetId) return undefined;
    if (ssrLessons?.[targetId] || clientLessonMap?.[targetId]) return undefined;
    const cachedPack = loadOfflinePhasePack(phase.id);
    if (cachedPack?.lessons?.[targetId]) {
      setOfflinePack(cachedPack);
      setClientLessonMap((prev) => ({ ...cachedPack.lessons, ...prev }));
      return undefined;
    }
    let cancelled = false;
    loadPhaseLessons(phase.id)
      .then((phaseMap) => {
        if (cancelled || !phaseMap || typeof phaseMap !== 'object') return;
        setClientLessonMap((prev) => ({ ...prev, ...phaseMap }));
      })
      .catch(() => {
        const offlineFallback = loadOfflinePhasePack(phase.id);
        if (!cancelled && offlineFallback?.lessons) {
          setOfflinePack(offlineFallback);
          setClientLessonMap((prev) => ({ ...offlineFallback.lessons, ...prev }));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [phase?.id, activeLessonMeta?.id, ssrLessons, clientLessonMap]);

  // Selecting a locked lesson must not replace the last page the reader could open.
  const highestUnlockedPhase = progress?.enrollment?.highestUnlockedPhase || 1;
  const phaseLocked = phase?.number > highestUnlockedPhase;
  const isFreePreview = Boolean(activeLessonMeta?.previewFree);
  const requiresLogin = !authUser?.id && !isFreePreview;
  const effectiveLabId = labOverrideId || course?.labId;

  const orderedCourse = useMemo(() => academyCourseOrder(
    authUser?.id ? progress?.completedLessonIds : guestCredits,
    authUser?.id ? progress?.bestScoresByTarget : {}
  ), [authUser?.id, progress, guestCredits]);
  const orderLocked = activeTab === 'lesson' && !orderedCourse.canReadLesson(activeLessonMeta?.id);
  // An older offline snapshot cannot decide whether a signed-in learner's deep link is earned.
  const cachedPage = progress?.readerPages?.[activeLessonMeta?.id] || 1;
  const offlineStudy = disconnected && verifiedPhase === phase?.id && !requiresLogin && !orderLocked;
  const needsFreshReceipt = !progress || orderLocked || (!offlineStudy && !progress.completedLessonIds?.includes(activeLessonMeta?.id) &&
    (readerPage === 'last' || readerPage > cachedPage));
  const cannotRestorePage = Boolean(authUser?.id && progressFailed && (courseTransferPending || needsFreshReceipt));
  const readerAccountPending = !identityReady || (disconnected && checkedPhase !== phase?.id) || Boolean(authUser?.id &&
    (settledReader !== authUser.id || !progress || cannotRestorePage));
  useEffect(() => {
    if (!router.isReady || !activeLessonMeta || phase?.id !== course?.phaseId) return;
    const routeTab = queryTab === 'lab' ? 'lab' : 'lesson';
    if (activeTab !== routeTab) return;
    if (activeTab === 'lab' ? !effectiveLabId : requiresLogin || orderLocked || readerAccountPending) return;
    if (activeTab === 'lesson' && (visibleReaderPlace?.lessonId !== activeLessonMeta.id ||
        visibleReaderPlace.owner !== (authUser?.id || null))) return;
    if (queryLesson && course.lessons.some(lesson => lesson.id === queryLesson) && queryLesson !== activeLessonMeta.id) return;
    if ((getAuthUser()?.id || null) !== (authUser?.id || null)) return;
    let cancelled = false;
    import('../../../../../src/lib/academy/studyNotesSync')
      .then(({ hydrateAcademyStudyNotes, saveLastVisitedForReader }) => {
        if (cancelled || (getAuthUser()?.id || null) !== (authUser?.id || null)) return;
        saveLastVisitedForReader({
          phaseId: phase.id,
          courseId: course.id,
          lessonId: activeLessonMeta.id,
          lessonTitle: activeLessonMeta.title,
          courseTitle: course.title,
          tab: activeTab,
          readerPage: activeTab === 'lesson' ? visibleReaderPlace.page : undefined,
          labId: activeTab === 'lab' ? effectiveLabId : undefined,
        }, authUser?.id, authedFetch);
        // LessonCanvas hydrates study notes for lessons. Labs also need their visit synced.
        if (activeTab === 'lab' && authUser?.id) {
          hydrateAcademyStudyNotes({
            userId: authUser.id, authedFetchFn: authedFetch, getAccessTokenFn: getAccessToken,
          }).catch(() => {});
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [authUser?.id, router.isReady, phase?.id, course, activeLessonMeta, activeTab, queryTab,
    queryLesson, visibleReaderPlace, effectiveLabId, requiresLogin, orderLocked, readerAccountPending]);

  // Track in-lesson scroll reading progress for the in-flow hairline progress bar
  useEffect(() => {
    if (activeTab !== 'lab' || typeof window === 'undefined') return undefined;
    const updateScroll = () => {
      try {
        const docEl = document.documentElement;
        const scrollable = Math.max(1, docEl.scrollHeight - window.innerHeight);
        const raw = window.scrollY / scrollable;
        setScrollFraction(Math.min(1, Math.max(0, raw)));
      } catch {
        setScrollFraction(0);
      }
    };
    updateScroll();
    window.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('resize', updateScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateScroll);
      window.removeEventListener('resize', updateScroll);
    };
  }, [activeLessonMeta?.id, activeTab]);

  const completedSet = useMemo(
    () => new Set(progress?.completedLessonIds || []),
    [progress?.completedLessonIds]
  );

  if (!router.isReady && (!phase || !course)) {
    return (
      <HubPageShell className="training" maxWidth={1120} header={<UniversalHeader />}>
        <main className={`smarterdesign ${lessonStyles.coursePage}`}>
          <AcademyShellHeader activeTab="chapters" />
          <p className="sd-panel" role="status">Loading Course...</p>
        </main>
      </HubPageShell>
    );
  }

  if (!phase || !course || course.phaseId !== phase.id) {
    return (
      <HubPageShell className="training" maxWidth={1120} header={<UniversalHeader />}>
        <main className={`smarterdesign ${lessonStyles.coursePage}`}>
          <AcademyShellHeader activeTab="chapters" pageTitle="Course Not Found" />
          <Link href="/hub/poker-academy" style={{ color: '#00D4FF' }}>
            Return To Course Home
          </Link>
        </main>
      </HubPageShell>
    );
  }

  const goalTrack = progress?.enrollment?.goalTrack || 'live_cash';
  const showTrainingLink = href => href !== '/hub/training?category=MTT'
    || hasTournamentDrills;
  const isClubArenaHref = href => typeof href === 'string' && (href === '/hub/club-arena' || /^\/hub\/club-arena[/?#]/.test(href));
  const phase5Coaching = PHASE5_GOAL_TRACK_COACHING[goalTrack] || PHASE5_GOAL_TRACK_COACHING.live_cash;
  const phase5CourseNote = phase?.number === 5 ? getGoalTrackPhase5Note(goalTrack, course.id) : null;
  const courseQuizId = course.quizId || course.id;
  const effectiveLabTitle =
    (labOverrideId && SUPPORTED_LAB_OVERRIDES[labOverrideId]) || course.labTitle;
  const canOpenLabPreview = Boolean(effectiveLabId) && activeTab === 'lab';
  const labClearedInProgress =
    labCompletedLocal ||
    (effectiveLabId === course.labId && progress?.completedLabCourseIds?.includes(course.id)) ||
    progress?.completedCourseLabs?.[course.id]?.includes(effectiveLabId);
  const englishLessonContent =
    ssrLessons?.[activeLessonMeta.id] ||
    clientLessonMap?.[activeLessonMeta.id] ||
    offlinePack?.lessons?.[activeLessonMeta.id] ||
    null;
  const lessonContent = lessonForCourseLang(englishLessonContent, courseLang, spanishByTopic);
  const lessonIdx = course.lessons.findIndex((l) => l.id === activeLessonMeta.id);
  const nextLessonMeta = course.lessons[lessonIdx + 1] || null;
  const doneInCourse = course.lessons.filter((l) => completedSet.has(l.id)).length;
  const coursePct = Math.round((doneInCourse / Math.max(1, course.lessons.length)) * 100);
  const totalTrackUnits = Math.max(1, course.lessons.length + 1); // 5 lessons + interactive lab
  const activeStepUnits =
    activeTab === 'lab'
      ? course.lessons.length + Math.max(0.25, scrollFraction)
      : Math.max(0, lessonIdx) + scrollFraction;
  const readingHairlinePct = Math.min(
    100,
    Math.max(
      coursePct,
      Math.max(4, Math.round((activeStepUnits / totalTrackUnits) * 100))
    )
  );
  const courseGlobalIdx = ALL_COURSES.findIndex((c) => c.id === course.id);
  const nextCourseMeta = courseGlobalIdx >= 0 ? ALL_COURSES[courseGlobalIdx + 1] || null : null;
  const lessonNumber = ALL_LESSONS.findIndex(lesson => lesson.id === activeLessonMeta.id) + 1;
  const previousUnit = orderedCourse.previousUnit(activeLessonMeta.id);
  const quizAvailable = orderedCourse.canTakeAssessment(courseQuizId);
  const lockedQuiz = courseLang === 'es' ? 'Cuestionario Del Curso · Bloqueado' : 'Course Quiz · Locked';

  const courseUrl = `https://smarter.poker/hub/training/academy/${phase.id}/${course.id}`;
  const courseDescription =
    course.subtitle ||
    `Interactive Beginner Poker Course: ${course.title}. Part of ${phase.title} (${phase.subtitle || 'Zero-To-Hero Poker Academy'}) inside Smarter.Poker Training Games.`;
  const learningResourceJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'LearningResource',
        name: `Course ${course.number}: ${course.title}`,
        description: courseDescription,
        url: courseUrl,
        educationalLevel: 'Beginner',
        learningResourceType: 'Interactive Poker Course',
        isAccessibleForFree: true,
        inLanguage: 'en-US',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
          category: 'Free',
          availability: 'https://schema.org/InStock',
          url: courseUrl,
        },
        timeRequired: `PT${course.estMinutes || 20}M`,
        isPartOf: {
          '@type': 'Course',
          name: 'Smarter.Poker Poker Academy',
          url: 'https://smarter.poker/hub/poker-academy',
        },
        provider: {
          '@type': 'Organization',
          name: 'Smarter.Poker',
          url: 'https://smarter.poker',
        },
        teaches: (course.lessons || []).map((l) => l.title),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: 'https://smarter.poker',
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Training',
            item: 'https://smarter.poker/hub/training',
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: 'Poker Academy',
            item: 'https://smarter.poker/hub/poker-academy',
          },
          {
            '@type': 'ListItem',
            position: 4,
            name: course.title,
            item: courseUrl,
          },
        ],
      },
      ...(courseVideoSchema ? [courseVideoSchema] : []),
    ],
  };


  async function handleLabComplete(labResult = null) {
    const run = courseLabRun(labResult, { courseId: course.id, phaseId: phase.id, labId: effectiveLabId, mode: course.labMode });
    if (!run) {
      setLabStatusMsg('This Run Has No Measured Score To Save.');
      return;
    }
    if (run.metadata.completed) {
      trainingSounds.play('correct');
      haptic('success');
      setLabCompletedLocal(true);
      recordAcademyFunnelEvent({
        eventType: 'lab_complete', phaseId: phase.id, courseId: course.id,
        labId: effectiveLabId, result: run.accuracyPct >= 80 ? 'pass' : 'complete',
      });
    }
    const request = ++labRequestRef.current;
    const activeUser = getAuthUser();
    if (!activeUser?.id || !getAccessToken() || labResult.saveStatus === 'guest') {
      setLabGuestNotice(true);
      return;
    }
    setLabGuestNotice(false);
    const saveUnconfirmed = 'We Could Not Confirm Your Score Was Saved. Check Your Connection And Your Academy Profile.';
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setLabStatusMsg('You Are Offline. This Score Has Not Been Confirmed On Your Profile.');
      return;
    }
    setLabStatusMsg('Saving Your Practice Score...');
    try {
      let snapshot;
      if (effectiveLabId === 'felt-lab') {
        // Felt Lab handles its own tier and orbit persistence, including standalone play.
        if (labResult.saveStatus !== 'saved') throw new Error('No Felt Lab receipt');
        snapshot = labResult.progress;
      } else {
        const res = await authedFetch('/api/training/academy/lab-run', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...run, expectedUserId: activeUser.id }),
        });
        const data = res.ok ? await res.json() : null;
        if (!data?.success || !data.run?.id) throw new Error('No lab run receipt');
        snapshot = data.progress;
      }
      if (request !== labRequestRef.current || getAuthUser()?.id !== activeUser.id) return;
      if (snapshot) {
        setProgress(snapshot);
        saveAcademyProgressCache(snapshot, activeUser.id);
      }
      setLabStatusMsg('Practice Score Saved To Your Profile.');
    } catch {
      if (request === labRequestRef.current) setLabStatusMsg(saveUnconfirmed);
    }
  }

  function rememberEarnedPage(value) {
    const owner = authUser?.id;
    const lessonId = activeLessonMeta.id;
    if (!owner || getAuthUser()?.id !== owner) return;
    function withReceipt(snapshot) {
      if (snapshot?.userId !== owner || (snapshot.readerPages?.[lessonId] || 1) >= value) return snapshot;
      return { ...snapshot, readerPages: { ...snapshot.readerPages, [lessonId]: value } };
    }
    // A confirmed topic must survive losing connectivity before the next full progress read.
    saveAcademyProgressCache(withReceipt(loadAcademyProgressCache(owner) || progress), owner);
    setProgress(withReceipt);
  }

  function changeReaderPage(value) {
    const step = normalizeReaderPage(value);
    if (step === readerPage) return;
    const query = { ...router.query, phaseId: phase.id, courseId: course.id, lesson: activeLessonMeta.id };
    if (step === 1) delete query.step;
    else query.step = step;
    return router.replace({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false });
  }

  function previousReaderLesson(step = 1) {
    if (!previousUnit) return;
    if (previousUnit.lesson?.courseId === course.id) {
      return selectLesson(previousUnit.id, { scrollTop: true, step });
    }
    const suffix = previousUnit.kind === 'lesson' ? readerPageSuffix(step) : '?step=last';
    return router.push(previousUnit.href + suffix);
  }

  function resetGuestPreview() {
    clearGuestPreviewCredits();
    setGuestCredits([]);
    setVisibleReaderPlace(null);
    const first = academyCourseOrder().next;
    if (first.lesson.courseId === course.id) selectLesson(first.id, { scrollTop: true });
    else router.replace(first.href);
  }

  async function markLessonComplete({ page, answerIndex, guestProof } = {}) {
    if (!authUser?.id) {
      if (!isFreePreview || !guestProof) return;
      const saved = recordGuestLessonPreview(activeLessonMeta.id, guestProof);
      setGuestCredits(saved.previewedLessons);
      const next = academyCourseOrder(saved.previewedLessons).nextAfter(activeLessonMeta.id);
      if (next.lesson?.previewFree) {
        if (next.lesson.courseId === course.id) selectLesson(next.id, { scrollTop: true });
        else await router.push(next.href);
      } else await router.push(`/auth/login?redirect=${encodeURIComponent(next.href)}`);
      return;
    }
    if (completedSet.has(activeLessonMeta.id)) {
      const next = orderedCourse.nextAfter(activeLessonMeta.id);
      if (next.lesson?.courseId === course.id) selectLesson(next.id, { scrollTop: true });
      else await router.push(next.href);
      return;
    }
    if (saving) return;

    const queueOfflineFallback = () => {
      const queuedLegacy = queueOfflineLessonCompletion(
        { lessonId: activeLessonMeta.id, labCompleted: false, userId: authUser.id, page, answerIndex },
        authUser.id
      );
      const queuedAccount = enqueueOfflineCompletion({
        userId: authUser.id,
        lessonId: activeLessonMeta.id,
        courseType: 'course-1',
        payload: { labCompleted: false, page, answerIndex },
      });
      if (!queuedLegacy.some(item => item.lessonId === activeLessonMeta.id) &&
          !queuedAccount.some(item => item.lessonId === activeLessonMeta.id)) {
        setStatusMsg('Reconnect And Select Next To Save This Lesson.');
        return;
      }
      setStatusMsg(OFFLINE_SAVED_STATUS);
    };

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      queueOfflineFallback();
      return;
    }

    setSaving(true);
    setStatusMsg('');
    try {
      const res = await authedFetch('/api/training/academy/lesson-complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedUserId: authUser.id, lessonId: activeLessonMeta.id, labCompleted: false, page, answerIndex }),
      });
      if (isOfflineOrTransientFailure(res)) {
        if (currentCompletionView.current === completionView && getAuthUser()?.id === authUser.id) queueOfflineFallback();
        return;
      }
      const data = await res.json();
      if (getAuthUser()?.id !== authUser.id || currentCompletionView.current === null) return;
      if (data?.success) {
        if (data.userId !== authUser.id || !data.completedLessonIds?.includes(activeLessonMeta.id)) {
          if (currentCompletionView.current === completionView) setStatusMsg('Your Completion Could Not Be Confirmed. Please Try Saving Again.');
          return;
        }
        removeOfflineCompletion(authUser.id, activeLessonMeta.id);
        setProgress(data);
        saveAcademyProgressCache(data, authUser.id);
        // Keep earned credit, but only the reader that requested the save may turn the page.
        if (currentCompletionView.current !== completionView) return;
        trainingSounds.play('correct');
        haptic('success');
        recordAcademyFunnelEvent({
          eventType: 'lesson_complete',
          phaseId: phase.id,
          courseId: course.id,
          lessonId: activeLessonMeta.id,
          result: 'complete',
        });
        if (data.shieldConsumed === true) {
          setShieldActivated(true);
        }
        setStatusMsg('Lesson Marked Complete!');
        const next = academyCourseOrder(data.completedLessonIds, data.bestScoresByTarget).nextAfter(activeLessonMeta.id);
        if (next.lesson?.courseId === course.id) selectLesson(next.id, { scrollTop: true });
        else await router.push(next.href);
      } else if (currentCompletionView.current === completionView) {
        setStatusMsg(data?.error || 'Could Not Save Progress.');
      }
    } catch {
      if (currentCompletionView.current === completionView && getAuthUser()?.id === authUser.id) queueOfflineFallback();
    } finally {
      if (currentCompletionView.current !== null) setSaving(false);
    }
  }

  const courseReference = <CourseSeoGeoAeoSection data={courseSeoSectionData} />;
  return (
    <div className="" style={STATIC_PAGE_STYLE}>
      <SEOHead
        title={courseSeoTitle || `Course ${course.number}: ${course.title}`.slice(0, 44)}
        description={courseSeoDescription || courseDescription}
        canonical={`/hub/training/academy/${phase.id}/${course.id}`}
        ogImage={`/api/og/academy-certificate?course=${encodeURIComponent(course.id)}`}
        jsonLd={courseJsonLd || learningResourceJsonLd}
      />

      <HubPageShell className="training" maxWidth={activeTab === 'lesson' ? 760 : 1180} header={activeTab === 'lesson' ? null : <UniversalHeader />}>
        <main
          id="main"
          className={`sp-academy-course-main smarterdesign ${lessonStyles.coursePage} ${activeTab === 'lesson' ? lessonStyles.focusPage : ''}`}
          data-training-authority={ACADEMY_PROVENANCE.authority}
        >
          {activeTab === 'lesson' ? (
            <AcademyReaderHeader courseReference={courseReference} courseLang={courseLang} onCourseLangChange={setCourseLang}>
              <div ref={setReaderToolsHost} />
              <AcademySpotReport label={lessonTitle(activeLessonMeta)}
                href={`/hub/training/academy/${phaseId}/${courseId}?lesson=${activeLessonMeta.id}${readerPageSuffix(readerPage)}`} />
              {orderedCourse?.canTestOut?.(course.id) && (
                <Link className="sd-button" href={academyTestOutHref(course.id)} data-academy-test-out=""
                  style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>
                  {courseLang === 'es' ? '¿Ya Conoces Este Tema? Haz La Prueba De Nivel' : 'Already Know This Course? Test Out'}
                </Link>
              )}
              <details className={lessonStyles.courseOutline}>
                <summary>{courseLang === 'es' ? `Temario · ${course.lessons.length} Lecciones` : `Course Outline · ${course.lessons.length} Lessons`}</summary>
                <aside aria-label={courseLang === 'es' ? 'Lecciones Del Curso' : 'Course lessons'} className={lessonStyles.syllabus}>
                {course.lessons.map((l, idx) => {
                  const selected = activeTab === 'lesson' && l.id === activeLessonMeta.id;
                  const done = completedSet.has(l.id);
                  return (
                    <button
                      key={l.id}
                      className="sd-button"
                      type="button"
                      aria-pressed={selected}
                      aria-current={selected ? 'step' : undefined}
                      disabled={!orderedCourse.canReadLesson(l.id)}
                      data-close-reader-menu="" onClick={() => selectLesson(l.id, { scrollTop: true })}
                    >
                      {done ? (
                        <CheckCircle2 size={16} color="#7DD3FC" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                      ) : (
                        <span className={lessonStyles.lessonIndex}>{idx + 1}.</span>
                      )}
                      <span>
                        {lessonTitle(l)}
                      </span>
                    </button>
                  );
                })}
                <div data-course-outline-quiz="" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', minHeight: 44 }}>
                  {quizAvailable
                    ? <Link href={`/hub/training/academy/exam/${courseQuizId}`} data-close-reader-menu="">{courseLang === 'es' ? 'Cuestionario Del Curso' : 'Course Quiz'}</Link>
                    : <span aria-disabled="true">{lockedQuiz}</span>}
                  <AcademyCourseQuizReward courseId={course.id} signedIn={Boolean(authUser?.id)} milestones={progress?.milestones} />
                </div>

                </aside>
              </details>
              {completedSet.has(activeLessonMeta.id) && effectiveLabId && <Link className="sd-button" href={`/hub/training/academy/${phase.id}/${course.id}?tab=lab&lesson=${activeLessonMeta.id}${readerPageSuffix(readerPage)}`}>
                Interactive Mini-Lab: {effectiveLabTitle}
              </Link>}
              {completedSet.has(activeLessonMeta.id) && <details className={lessonStyles.disclosure}>
                <summary>{courseLang === 'es' ? 'Recursos Del Curso' : 'Course Resources'}</summary>
                <div className={lessonStyles.resourceLinks}>
                  <span>{courseLang === 'es' ? 'Progreso Del Curso' : 'Course Progress'}: {doneInCourse}/{course.lessons.length} {courseLang === 'es' ? 'Lecciones' : 'Lessons'}</span>
                  {verifiedPhase && verifiedPhase === phase?.id && <span data-offline-ready="true">Offline Ready</span>}
                  {shieldActivated && <span role="status">Streak Shield Activated</span>}
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    {quizAvailable
                      ? <Link href={`/hub/training/academy/exam/${courseQuizId}`}>{courseLang === 'es' ? 'Tomar El Cuestionario Del Curso' : 'Take Course Quiz'}</Link>
                      : <span aria-disabled="true">{lockedQuiz}</span>}
                    <AcademyCourseQuizReward courseId={course.id} signedIn={Boolean(authUser?.id)} milestones={progress?.milestones} />
                  </span>
                  {orderedCourse.canTakeAssessment(phase.examId) && <Link href={`/hub/training/academy/exam/${phase.examId}`}>{courseLang === 'es' ? 'Tomar El Examen Del Capítulo' : 'Take Chapter Quiz'}</Link>}
                  {nextCourseMeta && orderedCourse.canReadLesson(nextCourseMeta.lessons[0].id) && <Link href={`/hub/training/academy/${nextCourseMeta.phaseId}/${nextCourseMeta.id}?lesson=${nextCourseMeta.lessons[0].id}`}>{courseLang === 'es' ? 'Continuar Al Siguiente Curso' : 'Continue To Next Course'}</Link>}
                  {(coursePct === 100 || phase.number >= 3) && Object.keys(bridgeGameNames).map(gid => (
                    <Link key={gid} href={`/hub/training?autoLaunch=${encodeURIComponent(gid)}`}>{bridgeGameNames[gid] || gid}</Link>
                  ))}
                  {phase.number === 5 && <div>
                    <strong>{phase5Coaching.headline}</strong><p>{phase5Coaching.detail}</p>
                    {showTrainingLink(phase5Coaching.ctaHref) && (phase5Coaching.externalAnchor || isClubArenaHref(phase5Coaching.ctaHref)
                      ? <a href={phase5Coaching.ctaHref}>{phase5Coaching.ctaLabel}</a>
                      : <Link href={phase5Coaching.ctaHref}>{phase5Coaching.ctaLabel}</Link>)}
                  </div>}
                  {phase5CourseNote && <div data-goal-track-course-note={phase5CourseNote.courseId}>
                    <strong>{phase5CourseNote.headline}</strong><p>{phase5CourseNote.callout}</p>
                    {showTrainingLink(phase5CourseNote.actionHref) && (phase5CourseNote.externalAnchor || isClubArenaHref(phase5CourseNote.actionHref)
                      ? <a href={phase5CourseNote.actionHref}>{phase5CourseNote.actionLabel}</a>
                      : <Link href={phase5CourseNote.actionHref}>{phase5CourseNote.actionLabel}</Link>)}
                    {phase5CourseNote.courseId === 'course-5-4' && <Link href="/hub/training/academy/first-session-card">Print Your First Session Card</Link>}
                  </div>}
                </div>
              </details>}
              {completedSet.has(activeLessonMeta.id) && !phaseLocked && !requiresLogin && <>
                {course.id === 'course-2-4' && <FirstSessionChecklist />}
                {authUser?.id && progress?.reviewSchedule?.dueNow > 0 && <AcademyReaderReviewNudge schedule={progress.reviewSchedule} />}
                <details className={lessonStyles.optionalTutor}>
                  <summary>Ask For Another Explanation</summary>
                  <AcademyWidgetErrorBoundary label="Jarvis Beginner Tutor">
                    <JarvisBeginnerTutor lessonId={activeLessonMeta.id} phaseNumber={phase.number}
                      lessonTitle={activeLessonMeta.title} goalTrack={goalTrack} defaultOpen />
                  </AcademyWidgetErrorBoundary>
                </details>
              </>}
            </AcademyReaderHeader>
          ) : <>
            <AcademyShellHeader activeTab="practice" pageTitle={effectiveLabTitle || 'Course Lab'}
              helpLabel="Open Lesson Help" helpControls="academy-reader-help" onHelp={() => {
                if (helpRef.current) {
                  helpRef.current.open = true;
                  helpRef.current.querySelector('summary')?.focus();
                }
              }} />
            <button type="button" className="sd-button" onClick={() => selectTab('lesson', { scrollTop: true })}>Return To The Lesson</button>
            <details ref={helpRef} id="academy-reader-help" className={lessonStyles.disclosure}>
              <summary>Need Help?</summary>
              <AcademySpotReport label={effectiveLabTitle || effectiveLabId}
                href={`/hub/training/academy/${phaseId}/${courseId}?tab=lab&lab=${effectiveLabId}`} includeLab />
            </details>
            {labClearedInProgress && <span>Practice Completed</span>}
            {verifiedPhase && verifiedPhase === phase?.id && <span data-offline-ready="true">Offline Ready</span>}
            <div role="progressbar" aria-label="Lesson And Lab Reading Progress"
              aria-valuenow={readingHairlinePct} aria-valuemin={0} aria-valuemax={100}
              className={lessonStyles.readingProgress}><div style={{ width: `${readingHairlinePct}%` }} /></div>
          </>}

          {activeTab === 'lesson' && (orderLocked || cannotRestorePage) && (
            <section className={`sd-panel ${lessonStyles.orderLock}`}>
              {readerAccountPending && authUser?.id ? <>
                <h1>{progressFailed ? 'Your Progress Could Not Be Loaded' : 'Loading Your Course Progress...'}</h1>
                {progressFailed && <button className="sd-button" type="button" onClick={() => setProgressRequest(n => n + 1)}>Try Again</button>}
              </> : <>
                <h1>Complete The Previous Lesson First</h1>
                <p>Your Next Step Is {orderedCourse.next.title}.</p>
                <Link className="sd-button sd-primary" href={orderedCourse.next.href}>Go To My Next Page</Link>
              </>}
            </section>
          )}
          {/* Locked-Phase Interactive Lab Preview Workspace */}
          {phaseLocked && canOpenLabPreview && (
            <div style={{ display: 'grid', gap: 14 }}>
              <div
                role="status"
                style={{
                  padding: '14px 16px',
                  borderRadius: 8,
                  background: 'rgba(56, 189, 248, 0.1)',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ display: 'grid', gap: 3, flex: '1 1 260px' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 800, color: '#BAE6FD' }}>
                    <Gamepad2 size={15} color="#00D4FF" aria-hidden="true" />
                    <span>Interactive Lab Preview Mode (Phase {phase.number})</span>
                  </div>
                  <div style={{ fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.45 }}>
                    You Can Practice This Lab Now. Complete Chapter {phase.number - 1} And Pass Its Quiz To Unlock Chapter {phase.number}.
                  </div>
                </div>
                <Link
                  href="/hub/poker-academy"
                  style={{
                    minHeight: 44,
                    padding: '0 14px',
                    borderRadius: 6,
                    border: '1px solid rgba(0, 212, 255, 0.42)',
                    background: '#06101F',
                    color: '#00D4FF',
                    fontSize: 12.5,
                    fontWeight: 800,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <span>Course Home</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>

              {PHASE_KICKOFF_VIDEO_SLUGS[phase.number] && (
                <AcademyInlineVideoButton
                  slug={PHASE_KICKOFF_VIDEO_SLUGS[phase.number]}
                  label={`Watch Phase ${phase.number} Kickoff Video`}
                />
              )}

              {labGuestNotice && !authUser?.id && (
                <div
                  role="status"
                  aria-live="polite"
                  style={{
                    padding: '14px 16px',
                    borderRadius: 8,
                    background: 'rgba(0, 212, 255, 0.12)',
                    border: '1px solid #00D4FF',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'grid', gap: 3, flex: '1 1 260px' }}>
                    <div style={{ fontSize: 14, fontWeight: 900, color: '#00D4FF' }}>
                      Sign In To Save Your Lab Badge
                    </div>
                    <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.45 }}>
                      Great Run! Your Completed Lab Result Stays Right Here Below. Sign In Free To Save Your Lab Badge, Personal Best Accuracy, And Academy Streak.
                    </div>
                  </div>
                  <Link
                    href={`/auth/login?redirect=${encodeURIComponent(router.asPath)}`}
                    rel="nofollow"
                    style={{
                      minHeight: 44,
                      padding: '0 16px',
                      borderRadius: 8,
                      background: '#00D4FF',
                      color: '#06101F',
                      fontWeight: 800,
                      fontSize: 13,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <span>Sign In To Save Your Lab Badge</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              )}

              {labStatusMsg && !labGuestNotice && (
                <div
                  role="status"
                  aria-live="polite"
                  style={{
                    padding: '12px 14px',
                    borderRadius: 8,
                    background: '#10263a',
                    border: '1px solid #466480',
                    color: '#e2e8f0',
                    fontSize: 13,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <span>{labStatusMsg}</span>
                </div>
              )}

              <AcademyWidgetErrorBoundary label={effectiveLabTitle || 'Interactive Course Lab'}>
                <LabDispatcher
                  labId={effectiveLabId}
                  courseContext={{ courseId: course.id, phaseId: phase.id, courseLabId: effectiveLabId, source: 'course_player' }}
                  labMode={course.labMode}
                  phaseNumber={phase.number}
                  onComplete={handleLabComplete}
                />
              </AcademyWidgetErrorBoundary>
            </div>
          )}

          {/* Main Content Layout */}
          {!orderLocked && !(activeTab === 'lesson' && cannotRestorePage) && (!phaseLocked || activeTab === 'lesson') && (
            <div className={lessonStyles.workspace}>
              {/* Main Lesson OR Interactive Lab Workspace */}
              <div className={lessonStyles.content}>
                {activeTab === 'lab' ? (
                  <div style={{ display: 'grid', gap: 14 }}>
                    {labGuestNotice && !authUser?.id && (
                      <div
                        role="status"
                        aria-live="polite"
                        style={{
                          padding: '14px 16px',
                          borderRadius: 8,
                          background: 'rgba(0, 212, 255, 0.12)',
                          border: '1px solid #00D4FF',
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                        }}
                      >
                        <div style={{ display: 'grid', gap: 3, flex: '1 1 260px' }}>
                          <div style={{ fontSize: 14, fontWeight: 900, color: '#00D4FF' }}>
                            Sign In To Save Your Lab Badge
                          </div>
                          <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.45 }}>
                            Great Run! Your Completed Lab Result Stays Right Here Below. Sign In Free To Save Your Lab Badge, Personal Best Accuracy, And Academy Streak.
                          </div>
                        </div>
                        <Link
                          href={`/auth/login?redirect=${encodeURIComponent(router.asPath)}`}
                          rel="nofollow"
                          style={{
                            minHeight: 44,
                            padding: '0 16px',
                            borderRadius: 8,
                            background: '#00D4FF',
                            color: '#06101F',
                            fontWeight: 800,
                            fontSize: 13,
                            textDecoration: 'none',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <span>Sign In To Save Your Lab Badge</span>
                          <ArrowRight size={14} aria-hidden="true" />
                        </Link>
                      </div>
                    )}

                    {labStatusMsg && !labGuestNotice && (
                      <div
                        role="status"
                        aria-live="polite"
                        style={{
                          padding: '12px 14px',
                          borderRadius: 8,
                          background: '#10263a',
                          border: '1px solid #466480',
                          color: '#e2e8f0',
                          fontSize: 13,
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <span>{labStatusMsg}</span>
                      </div>
                    )}

                    <AcademyWidgetErrorBoundary label={effectiveLabTitle || 'Interactive Course Lab'}>
                      <LabDispatcher
                        labId={effectiveLabId}
                        courseContext={{ courseId: course.id, phaseId: phase.id, courseLabId: effectiveLabId, source: 'course_player' }}
                        labMode={course.labMode}
                        phaseNumber={phase.number}
                        onComplete={handleLabComplete}
                      />
                    </AcademyWidgetErrorBoundary>
                  </div>
                ) : requiresLogin ? (
                  <div className="sd-panel">
                    <h2 style={{ margin: '0 0 8px' }}>Sign In Free To Continue</h2>
                    <p style={{ margin: '0 0 14px', fontSize: 14, color: '#CBD5E1' }}>
                      Sign In To Read This Lesson And Save Your Place. Your Course Starts With The Cards, The Bets And The Order Of Play.
                    </p>
                    <Link
                      href={`/auth/login?redirect=${encodeURIComponent(router.asPath)}`}
                      rel="nofollow"
                      style={{
                        minHeight: 46,
                        padding: '0 20px',
                        borderRadius: 8,
                        background: '#00D4FF',
                        color: '#06101F',
                        fontWeight: 800,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                      }}
                    >
                      Sign In To Continue
                    </Link>
                  </div>
                ) : (
                  <>
                    <LessonCanvas
                      readerPage={readerPage} offlineStudy={offlineStudy} onReaderPageChange={changeReaderPage} onReaderPageVisible={offlineStudy ? undefined : rememberVisiblePage}
                      onGuestReaderProofInvalid={resetGuestPreview} readerToolsHost={readerToolsHost} lessonNumber={lessonNumber} totalLessons={ALL_LESSONS.length}
                      readerUserId={authUser?.id || null} readerAccountPending={readerAccountPending}
                      readerCompleted={completedSet.has(activeLessonMeta.id)}
                      readerMaxPage={progress?.readerPages?.[activeLessonMeta.id] || 1}
                      onReaderPageEarned={rememberEarnedPage}
                      courseAction={{
                        onSave: markLessonComplete,
                        label: courseLang === 'es'
                          ? (!authUser?.id
                            ? nextLessonMeta?.previewFree ? 'Siguiente Lección' : 'Inicia Sesión Para Continuar'
                            : nextLessonMeta ? 'Completar Y Siguiente Lección'
                              : 'Completar Y Tomar El Cuestionario Del Curso')
                          : (!authUser?.id
                            ? nextLessonMeta?.previewFree ? 'Next Lesson' : 'Sign In To Continue'
                            : nextLessonMeta ? 'Complete & Next Lesson'
                              : 'Complete & Take Course Quiz'),
                        saving, status: statusMsg,
                      }}
                      key={activeLessonMeta.id}
                      lesson={lessonContent}
                      lang={courseLang}
                      onLessonView={recordLessonView}
                      course={course}
                      playlistMode={playlistMode}
                      onTogglePlaylistMode={() => setPlaylistMode((p) => !p)}
                      onRequestNextLesson={() => {
                        if (nextLessonMeta) {
                          selectLesson(nextLessonMeta.id, { scrollTop: true });
                        } else {
                          setPlaylistMode(false);
                        }
                      }}
                      onRequestPrevLesson={previousReaderLesson}
                      hasNextLesson={Boolean(nextLessonMeta)}
                      hasPrevLesson={Boolean(previousUnit)}
                    />

                  </>
                )}
              </div>
            </div>
          )}
          {activeTab !== 'lesson' && courseReference}
        </main>
      </HubPageShell>

    </div>
  );
}

export async function getServerSideProps({ params, res, query }) {
  const phaseId = typeof params?.phaseId === 'string' ? params.phaseId : '';
  const courseId = typeof params?.courseId === 'string' ? params.courseId : '';
  const phase = getPhaseById(phaseId);
  const course = getCourseById(courseId);

  if (!phase || !course || course.phaseId !== phase.id) {
    return { notFound: true };
  }

  if (res && typeof res.setHeader === 'function') {
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=600, stale-while-revalidate=86400');
    res.setHeader('Vary', 'Accept');
    res.setHeader(
      'Link',
      `<https://smarter.poker/hub/training/academy/${phase.id}/${course.id}.md>; rel="alternate"; type="text/markdown", </llms.txt>; rel="llms-txt"`
    );
  }

  const {
    buildAcademyCourseSeoTitle,
    buildPokerAcademyCourseSeoBundle,
  } = await import('../../../../../src/lib/seo/pokerAcademySeo.mjs');
  const lessonIds = (course.lessons || []).map((l) => l.id);
  const ssrLessons = await loadCourseLessonMap(phase.id, lessonIds);
  const { getGameById, getGamesByCategory } = await import('../../../../../src/data/TRAINING_LIBRARY');
  const bridgeGameNames = Object.fromEntries(
    (course.gtoBridgeGames || []).filter(reviewedGameId).map(id => [id, getGameById(id)?.name || id])
  );
  const courseVideoSchema = buildCourseVideoSchema(lessonIds, 'https://smarter.poker', {
    pagePath: `/hub/training/academy/${phase.id}/${course.id}`,
  });
  const seoBundle = buildPokerAcademyCourseSeoBundle(phase, course, ssrLessons, courseVideoSchema);
  // ?lang=es renders the reader in Spanish on the server. Only this course's
  // Spanish entries travel with the page; the canonical stays the English URL.
  let ssrSpanish = null;
  if (normalizeCourseLangPref(Array.isArray(query?.lang) ? query.lang[0] : query?.lang) === 'es') {
    const phaseSpanish = await loadSpanishLessonsForPhase(phase.id);
    const courseTopics = new Set((course.lessons || []).map((l) => topicForLessonId(l.id)));
    const lessons = Object.fromEntries(Object.entries(phaseSpanish).filter(([topic]) => courseTopics.has(topic)));
    ssrSpanish = { phaseId: null, lessons };
  }

  return {
    props: {
      initialPhaseId: phase.id,
      initialCourseId: course.id,
      ssrLessons,
      courseVideoSchema,
      courseSeoTitle: seoBundle?.seoTitle || buildAcademyCourseSeoTitle(course),
      courseSeoDescription: seoBundle?.seoDescription || '',
      courseJsonLd: seoBundle?.jsonLd || null,
      courseSeoSectionData: seoBundle?.sectionData || null,
      bridgeGameNames,
      hasTournamentDrills: getGamesByCategory('MTT').some(game => reviewedGameId(game.id)),
      ...(ssrSpanish ? { ssrSpanish } : {}),
    },
  };
}
