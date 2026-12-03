/**
 * ZERO-TO-HERO POKER ACADEMY - INTERACTIVE COURSE & LESSON PLAYER
 * ═══════════════════════════════════════════════════════════════════════════
 * Route: /hub/training/academy/[phaseId]/[courseId]
 *
 * Features:
 *   - Phase 1 Lessons 1-2 freely previewable even signed-out
 *   - Full 5-lesson syllabus switcher + Interactive Mini-Lab tab
 *   - Rich visual LessonCanvas (Card.tsx, Chip.tsx, Lingo popovers, pokerMath.js)
 *   - Embedded Phase-Locked "Explain Like I'm Brand New" Jarvis Tutor
 *   - Server-persisted Lesson Completion (+ Streak / Day progression)
 *   - Direct Course Quiz launcher + GTO Training Library Bridge cards
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookMarked,
  BookOpen,
  CheckCircle2,
  Gamepad2,
  Lock,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../../src/components/ui/HubPageShell';
import PageTransition from '../../../../../src/components/transitions/PageTransition';
import { getAuthUser, getAccessToken, authedFetch } from '../../../../../src/lib/authUtils';
import {
  recordGuestLessonPreview,
  saveLastVisited,
  syncGuestProgressToAccount,
} from '../../../../../src/lib/academy/academyPrefs';
import {
  clearAcademyProgressCache,
  flushOfflineCompletionQueue,
  loadAcademyProgressCache,
  loadOfflinePhasePack,
  queueOfflineLessonCompletion,
  saveAcademyProgressCache,
} from '../../../../../src/lib/academy/offlineCache';
import { recordAcademyFunnelEvent } from '../../../../../src/lib/academy/academyTelemetry';
import {
  ACADEMY_PROVENANCE,
  ALL_COURSES,
  getCourseById,
  getPhaseById,
} from '../../../../../src/content/academy/curriculum';
import {
  loadCourseLessonMap,
  loadPhaseLessons,
} from '../../../../../src/content/academy/phases/loadPhaseLessons';
import { getGameById } from '../../../../../src/data/TRAINING_LIBRARY';
import AcademyWidgetErrorBoundary from '../../../../../src/components/training/academy/AcademyWidgetErrorBoundary';
import LessonCanvas from '../../../../../src/components/training/academy/LessonCanvas';
import JarvisBeginnerTutor from '../../../../../src/components/training/academy/JarvisBeginnerTutor';
import LabDispatcher from '../../../../../src/components/training/academy/labs/LabDispatcher';
import { trainingSounds } from '../../../../../src/utils/trainingSounds';
import { useHaptics } from '../../../../../src/hooks/useHaptics';
import { countLabel } from '../../../../../src/lib/format/countLabel.mjs';

const CheatSheetDrawer = dynamic(
  () => import('../../../../../src/components/training/academy/CheatSheetDrawer'),
  { ssr: false }
);
const LingoEncyclopediaModal = dynamic(
  () => import('../../../../../src/components/training/academy/LingoEncyclopediaModal'),
  { ssr: false }
);
const FirstSessionChecklist = dynamic(
  () => import('../../../../../src/components/training/academy/FirstSessionChecklist'),
  { ssr: false }
);

const COURSE_PLAYER_STYLES = `
  .sp-academy-course-main button:focus-visible,
  .sp-academy-course-main a:focus-visible,
  .sp-academy-mobile-action-bar button:focus-visible {
    outline: 2px solid #00D4FF;
    outline-offset: 2px;
  }
  .sp-academy-mobile-action-bar {
    display: none;
  }
  @media (max-width: 768px) {
    .sp-academy-course-main {
      padding-bottom: 148px !important;
    }
    .sp-academy-mobile-action-bar {
      display: flex;
      position: fixed;
      left: 10px;
      right: 10px;
      bottom: 72px;
      z-index: 40;
      padding: 8px;
      gap: 8px;
      align-items: center;
      justify-content: space-between;
      border-radius: 8px;
      background: #0B1220;
      border: 1px solid rgba(0, 212, 255, 0.36);
      box-shadow: 0 8px 24px rgba(4, 13, 24, 0.85);
    }
  }
`;

const SUPPORTED_LAB_OVERRIDES = Object.freeze({
  'plo-variant-trap': 'PLO 2-Card Trap & Bomb Pot Lab',
  'villain-story': '3-Street Villain Story Hand-Reading Lab',
});

export default function AcademyCoursePlayerPage({
  initialPhaseId = '',
  initialCourseId = '',
  ssrLessons = {},
}) {
  const router = useRouter();
  const phaseId =
    (typeof router.query.phaseId === 'string' && router.query.phaseId) || initialPhaseId;
  const courseId =
    (typeof router.query.courseId === 'string' && router.query.courseId) || initialCourseId;
  const queryLesson = typeof router.query.lesson === 'string' ? router.query.lesson : '';
  const queryTab = typeof router.query.tab === 'string' ? router.query.tab : '';
  const queryLab = typeof router.query.lab === 'string' ? router.query.lab.trim().toLowerCase() : '';
  const labOverrideId = Object.prototype.hasOwnProperty.call(SUPPORTED_LAB_OVERRIDES, queryLab)
    ? queryLab
    : '';

  const phase = getPhaseById(phaseId);
  const course = getCourseById(courseId);

  const haptic = useHaptics();
  const [authUser, setAuthUser] = useState(null);
  const [progress, setProgress] = useState(null);
  const [activeTab, setActiveTab] = useState('lesson'); // 'lesson' | 'lab'
  const [activeLessonId, setActiveLessonId] = useState(
    () => course?.lessons?.[0]?.id || ''
  );
  const [clientLessonMap, setClientLessonMap] = useState(() => ssrLessons || {});
  const [offlinePack, setOfflinePack] = useState(null);
  const [scrollFraction, setScrollFraction] = useState(0);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [labStatusMsg, setLabStatusMsg] = useState('');
  const [labGuestNotice, setLabGuestNotice] = useState(false);
  const [labCompletedLocal, setLabCompletedLocal] = useState(false);
  const [shieldActivated, setShieldActivated] = useState(false);
  const [playlistMode, setPlaylistMode] = useState(false);
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const [lingoOpen, setLingoOpen] = useState(false);
  const syncedCourseIdRef = useRef(courseId);
  const lastLabRunAtRef = useRef(0);

  const activeLessonMeta = course
    ? course.lessons.find((l) => l.id === activeLessonId) || course.lessons[0]
    : null;

  const selectLesson = useCallback(
    (nextLessonId, { scrollTop = false } = {}) => {
      if (!nextLessonId) return;
      setActiveTab('lesson');
      setActiveLessonId(nextLessonId);
      setStatusMsg('');
      if (phase?.id && course?.id) {
        router.replace(
          {
            pathname: '/hub/training/academy/[phaseId]/[courseId]',
            query: { phaseId: phase.id, courseId: course.id, lesson: nextLessonId },
          },
          `/hub/training/academy/${phase.id}/${course.id}?lesson=${encodeURIComponent(nextLessonId)}`,
          { shallow: true }
        );
      }
      if (scrollTop && typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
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
            ? { phaseId: phase.id, courseId: course.id, lesson: targetLesson }
            : { phaseId: phase.id, courseId: course.id };
          const nextAs = targetLesson
            ? `/hub/training/academy/${phase.id}/${course.id}?lesson=${encodeURIComponent(targetLesson)}`
            : `/hub/training/academy/${phase.id}/${course.id}`;
          router.replace(
            { pathname: '/hub/training/academy/[phaseId]/[courseId]', query: nextQuery },
            nextAs,
            { shallow: true }
          );
        }
      }
      if (scrollTop && typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [phase?.id, course?.id, course?.lessons, activeLessonMeta?.id, labOverrideId, router]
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
    const pack = loadOfflinePhasePack(phase.id);
    setOfflinePack(pack);
    if (pack?.lessons && typeof pack.lessons === 'object') {
      setClientLessonMap((prev) => ({ ...pack.lessons, ...prev }));
    }
  }, [phase?.id]);

  useEffect(() => {
    let active = true;
    const user = getAuthUser();
    setAuthUser(user);
    if (!user?.id) {
      setProgress(null);
      clearAcademyProgressCache();
      return undefined;
    }
    const cached = loadAcademyProgressCache(user.id);
    if (cached) setProgress(cached);
    if (!getAccessToken()) return undefined;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return undefined;

    (async () => {
      try {
        const flushed = await flushOfflineCompletionQueue(authedFetch, user.id);
        if (active && flushed.flushedCount > 0 && flushed.lastProgress) {
          setProgress(flushed.lastProgress);
          saveAcademyProgressCache(flushed.lastProgress, user.id);
          setStatusMsg('Offline Progress Synced To Server!');
        }
      } catch {
        // Keep queue intact for next retry
      }

      try {
        const res = await authedFetch('/api/training/academy/progress');
        const data = res.ok ? await res.json() : null;
        if (!active || !data?.success) return;
        setProgress(data);
        saveAcademyProgressCache(data, user.id);

        const synced = await syncGuestProgressToAccount({
          authedFetchFn: authedFetch,
          completedLessons: data.completedLessonIds || [],
        }).catch(() => null);
        if (active && synced?.syncedLessons > 0) {
          setStatusMsg('Guest Preview Lessons Synced To Your Academy Account!');
          const refreshedRes = await authedFetch('/api/training/academy/progress').catch(() => null);
          const refreshed = refreshedRes && refreshedRes.ok ? await refreshedRes.json().catch(() => null) : null;
          if (active && refreshed?.success) {
            setProgress(refreshed);
            saveAcademyProgressCache(refreshed, user.id);
          }
        }
      } catch {
        // Retain cached snapshot cleanly
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleOnline = async () => {
      const user = getAuthUser();
      if (!user?.id || !getAccessToken()) return;
      try {
        const flushed = await flushOfflineCompletionQueue(authedFetch, user.id);
        if (flushed.flushedCount > 0 && flushed.lastProgress) {
          setProgress(flushed.lastProgress);
          saveAcademyProgressCache(flushed.lastProgress, user.id);
          setStatusMsg('Offline Progress Synced To Server!');
        }
      } catch {
        // Keep queue intact for next retry
      }
    };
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
    syncedCourseIdRef.current = courseId;
    setActiveTab(queryTab === 'lab' ? 'lab' : 'lesson');
    setStatusMsg('');
    setLabStatusMsg('');
    setLabGuestNotice(false);
    setLabCompletedLocal(false);
    setShieldActivated(false);
    setPlaylistMode(false);
    lastLabRunAtRef.current = 0;
  }, [courseId, queryTab]);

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

  // Exact "Resume Where You Left Off" persistence (never persist stale tab: 'lab' across course transitions)
  useEffect(() => {
    if (!phase?.id || !course?.id) return;
    const isSyncedCourse = syncedCourseIdRef.current === course.id;
    const safeTab = isSyncedCourse
      ? activeTab
      : queryTab === 'lab'
        ? 'lab'
        : 'lesson';
    saveLastVisited({
      phaseId: phase.id,
      courseId: course.id,
      lessonId: activeLessonMeta?.id,
      lessonTitle: activeLessonMeta?.title,
      courseTitle: course.title,
      tab: safeTab,
    });
  }, [
    phase?.id,
    course?.id,
    course?.title,
    activeLessonMeta?.id,
    activeLessonMeta?.title,
    activeTab,
    queryTab,
  ]);

  // Guest preview continuity (credits signed-out Phase 1 previews automatically upon sign-in)
  useEffect(() => {
    if (authUser?.id || getAuthUser()?.id) return;
    if (activeTab !== 'lesson') return;
    if (!activeLessonMeta?.id || !activeLessonMeta?.previewFree) return;
    recordGuestLessonPreview(activeLessonMeta.id);
  }, [authUser?.id, activeTab, activeLessonMeta?.id, activeLessonMeta?.previewFree]);

  // Track in-lesson scroll reading progress for the in-flow hairline progress bar
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;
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

  // Keyboard shortcuts for Lesson Player (ArrowLeft/ArrowRight lesson nav, L lab toggle, C cheat sheet, V lingo vault)
  useEffect(() => {
    if (!course || cheatSheetOpen || lingoOpen) return undefined;
    function onKey(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const key = e.key.toLowerCase();
      if (key === 'c') {
        setCheatSheetOpen(true);
      } else if (key === 'v') {
        setLingoOpen(true);
      } else if (key === 'l') {
        selectTab(activeTab === 'lab' ? 'lesson' : 'lab');
      } else if (activeTab === 'lesson' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        const idx = course.lessons.findIndex((l) => l.id === activeLessonId);
        if (idx < 0) return;
        const target = e.key === 'ArrowRight' ? course.lessons[idx + 1] : course.lessons[idx - 1];
        if (target) {
          selectLesson(target.id, { scrollTop: true });
        }
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [course, activeTab, activeLessonId, cheatSheetOpen, lingoOpen, selectLesson, selectTab]);

  const completedSet = useMemo(
    () => new Set(progress?.completedLessonIds || []),
    [progress?.completedLessonIds]
  );

  if (!router.isReady && (!phase || !course)) {
    return (
      <HubPageShell className="training" maxWidth={1120} header={<UniversalHeader />}>
        <main style={{ padding: 32, color: '#94A3B8' }}>Loading Course...</main>
      </HubPageShell>
    );
  }

  if (!phase || !course || course.phaseId !== phase.id) {
    return (
      <HubPageShell className="training" maxWidth={1120} header={<UniversalHeader />}>
        <main style={{ padding: 32, color: '#F1F5F9' }}>
          <h1>Course Not Found</h1>
          <Link href="/hub/training/academy" style={{ color: '#00D4FF' }}>
            Return To Zero-To-Hero Academy
          </Link>
        </main>
      </HubPageShell>
    );
  }

  const highestUnlockedPhase = progress?.enrollment?.highestUnlockedPhase || 1;
  const phaseLocked = phase.number > highestUnlockedPhase;
  const effectiveLabId = labOverrideId || course.labId;
  const effectiveLabTitle =
    (labOverrideId && SUPPORTED_LAB_OVERRIDES[labOverrideId]) || course.labTitle;
  const canOpenLabPreview = Boolean(effectiveLabId) && activeTab === 'lab';
  const labClearedInProgress =
    labCompletedLocal ||
    (Array.isArray(progress?.completedLabCourseIds) && progress.completedLabCourseIds.includes(course.id)) ||
    Number(progress?.labSummary?.bestByLab?.[effectiveLabId]?.runsCount || 0) > 0;
  const lessonContent =
    ssrLessons?.[activeLessonMeta.id] ||
    clientLessonMap?.[activeLessonMeta.id] ||
    offlinePack?.lessons?.[activeLessonMeta.id] ||
    null;
  const lessonIdx = course.lessons.findIndex((l) => l.id === activeLessonMeta.id);
  const prevLessonMeta = lessonIdx > 0 ? course.lessons[lessonIdx - 1] : null;
  const nextLessonMeta = course.lessons[lessonIdx + 1] || null;
  const doneInCourse = course.lessons.filter((l) => completedSet.has(l.id)).length;
  const remainingLessonsCount = Math.max(0, course.lessons.length - doneInCourse);
  const estLessonMin = Math.max(1, Math.round((course.estMinutes || 20) / Math.max(1, course.lessons.length)));
  const estRemainingMin = remainingLessonsCount * estLessonMin;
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
  const isFreePreview = Boolean(activeLessonMeta.previewFree);
  const requiresLogin = !authUser?.id && !isFreePreview;
  const isCompleted = completedSet.has(activeLessonMeta.id);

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
        timeRequired: `PT${course.estMinutes || 20}M`,
        isPartOf: {
          '@type': 'Course',
          name: 'Smarter.Poker Zero-To-Hero Poker Academy',
          url: 'https://smarter.poker/hub/training/academy',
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
            name: 'Zero-to-Hero Poker Academy',
            item: 'https://smarter.poker/hub/training/academy',
          },
          {
            '@type': 'ListItem',
            position: 4,
            name: course.title,
            item: courseUrl,
          },
        ],
      },
    ],
  };

  const gtoBridges = (course.gtoBridgeGames || [])
    .map((gid) => getGameById(gid))
    .filter(Boolean);

  async function handleLabComplete(labResult = null) {
    trainingSounds.play('correct');
    haptic('success');
    setLabCompletedLocal(true);

    const totalCount = Math.max(
      1,
      Math.floor(Number(labResult?.totalCount ?? labResult?.total ?? 1))
    );
    const correctCount = Math.max(
      0,
      Math.min(
        totalCount,
        Math.floor(Number(labResult?.correctCount ?? labResult?.score ?? totalCount))
      )
    );
    const accuracyPct =
      labResult?.accuracyPct != null && Number.isFinite(Number(labResult.accuracyPct))
        ? Math.max(0, Math.min(100, Math.round(Number(labResult.accuracyPct))))
        : Math.round((correctCount / totalCount) * 100);
    const bestStreak = Math.max(0, Math.floor(Number(labResult?.bestStreak ?? correctCount)));

    recordAcademyFunnelEvent({
      eventType: 'lab_complete',
      phaseId: phase.id,
      courseId: course.id,
      labId: effectiveLabId,
      result: accuracyPct >= 80 ? 'pass' : 'complete',
    });

    const activeUser = authUser?.id ? authUser : getAuthUser();
    if (!activeUser?.id || !getAccessToken()) {
      setLabGuestNotice(true);
      setLabStatusMsg('Lab Complete! Sign In Free To Save Your Lab Badge And Personal Best.');
      return;
    }

    setLabGuestNotice(false);
    const now = Date.now();
    if (now - lastLabRunAtRef.current < 1500) {
      return;
    }
    lastLabRunAtRef.current = now;

    setLabStatusMsg('Interactive Lab Recorded To Your Academy Profile!');
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return;
    }

    try {
      const res = await authedFetch('/api/training/academy/lab-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          labId: effectiveLabId,
          mode: course.labMode || 'course_lab',
          tier: phase.number,
          correctCount,
          totalCount,
          accuracyPct,
          bestStreak,
          metadata: {
            courseId: course.id,
            phaseId: phase.id,
            source: 'course_player',
          },
        }),
      });
      const data = res.ok ? await res.json().catch(() => null) : null;
      if (data?.success && data.progress) {
        setProgress(data.progress);
        saveAcademyProgressCache(data.progress, activeUser.id);
      }
    } catch {
      // Keep local lab completion badge visible even if network drops
    }
  }

  async function markLessonComplete(labCompleted = false, advanceToNext = false) {
    if (!authUser?.id) {
      router.push(`/auth/login?redirect=${encodeURIComponent(router.asPath)}`);
      return;
    }
    if (saving) return;

    const queueOfflineFallback = () => {
      queueOfflineLessonCompletion(
        { lessonId: activeLessonMeta.id, labCompleted, userId: authUser.id },
        authUser.id
      );
      setProgress((prev) => {
        const prevIds = Array.isArray(prev?.completedLessonIds) ? prev.completedLessonIds : [];
        const mergedIds = prevIds.includes(activeLessonMeta.id)
          ? prevIds
          : [...prevIds, activeLessonMeta.id];
        const nextSnapshot = {
          ...(prev || {}),
          completedLessonIds: mergedIds,
          summary: {
            ...(prev?.summary || {}),
            completedLessonsCount: mergedIds.length,
          },
        };
        saveAcademyProgressCache(nextSnapshot, authUser.id);
        return nextSnapshot;
      });
      trainingSounds.play('correct');
      haptic('success');
      recordAcademyFunnelEvent({
        eventType: 'lesson_complete',
        phaseId: phase.id,
        courseId: course.id,
        lessonId: activeLessonMeta.id,
        result: 'offline_queued',
      });
      setStatusMsg('Saved Offline - Will Sync Automatically When Back Online');
      if (advanceToNext && nextLessonMeta) {
        selectLesson(nextLessonMeta.id, { scrollTop: true });
      }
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
        body: JSON.stringify({ lessonId: activeLessonMeta.id, labCompleted }),
      });
      const data = await res.json();
      if (data?.success) {
        setProgress(data);
        saveAcademyProgressCache(data, authUser.id);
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
        if (advanceToNext && nextLessonMeta) {
          selectLesson(nextLessonMeta.id, { scrollTop: true });
        }
      } else {
        setStatusMsg(data?.error || 'Could Not Save Progress.');
      }
    } catch {
      queueOfflineFallback();
    } finally {
      setSaving(false);
    }
  }

  return (
    <PageTransition disableInitialAnimation>
      <SEOHead
        title={`Course ${course.number}: ${course.title} - Zero-To-Hero Poker Academy`}
        description={courseDescription}
        canonical={`/hub/training/academy/${phase.id}/${course.id}`}
        ogImage={`/api/og/academy-certificate?course=${encodeURIComponent(course.id)}`}
      />
      <Head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(learningResourceJsonLd) }}
        />
      </Head>

      <HubPageShell className="training" maxWidth={1180} header={<UniversalHeader />}>
        <style dangerouslySetInnerHTML={{ __html: COURSE_PLAYER_STYLES }} />
        <main
          id="main"
          className="sp-academy-course-main"
          data-training-authority={ACADEMY_PROVENANCE.authority}
          style={{ padding: '20px 16px 64px', color: '#F1F5F9', display: 'grid', gap: 18 }}
        >
          {/* Top Bar */}
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <Link
              href="/hub/training/academy"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#94A3B8', fontWeight: 700, fontSize: 13, textDecoration: 'none', minHeight: 44 }}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Academy Roadmap</span>
            </Link>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                onClick={() => setLingoOpen(true)}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 8,
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  background: 'rgba(56, 189, 248, 0.1)',
                  color: '#BAE6FD',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <BookOpen size={15} color="#38BDF8" aria-hidden="true" />
                <span>Lingo Vault (120)</span>
              </button>

              <button
                type="button"
                onClick={() => setCheatSheetOpen(true)}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 8,
                  border: '1px solid rgba(0, 212, 255, 0.35)',
                  background: 'rgba(0, 212, 255, 0.1)',
                  color: '#E0F2FE',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <BookMarked size={15} color="#00D4FF" aria-hidden="true" />
                <span>Pocket Cheat Sheet</span>
              </button>

              {!phaseLocked && doneInCourse < course.lessons.length && (
                <Link
                  href={`/hub/training/academy/exam/testout-${course.id}`}
                  style={{
                    minHeight: 44,
                    padding: '0 14px',
                    borderRadius: 8,
                    border: '1px solid rgba(74, 222, 128, 0.42)',
                    background: 'rgba(74, 222, 128, 0.14)',
                    color: '#86EFAC',
                    fontWeight: 800,
                    fontSize: 13,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Zap size={15} aria-hidden="true" />
                  <span>5-Q Rapid Test-Out</span>
                </Link>
              )}

              {!phaseLocked && (
                <Link
                  href={`/hub/training/academy/exam/${course.id}`}
                  style={{
                    minHeight: 44,
                    padding: '0 16px',
                    borderRadius: 8,
                    background: '#38BDF8',
                    color: '#06101F',
                    fontWeight: 800,
                    fontSize: 13,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Award size={15} aria-hidden="true" />
                  <span>Take Course {course.number} Quiz</span>
                </Link>
              )}
            </div>
          </div>

          {/* Course Title Header + In-Flow 3px Reading Progress Hairline Bar */}
          <header
            style={{
              padding: '18px 20px 0',
              borderRadius: 8,
              background: 'rgba(15, 23, 42, 0.85)',
              border: `1px solid ${phase.color}55`,
              overflow: 'hidden',
            }}
          >
            <div style={{ paddingBottom: 18 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: phase.color, textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                  {phase.title} · Course {course.number} · Day {course.days.join('-')}
                </div>
                <div style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                  <span
                    data-study-pace="true"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '3px 9px',
                      borderRadius: 6,
                      background: 'rgba(56, 189, 248, 0.12)',
                      border: '1px solid rgba(56, 189, 248, 0.32)',
                      color: '#BAE6FD',
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    <span>
                      Study Pace:{' '}
                      {remainingLessonsCount === 0
                        ? 'Course Mastered'
                        : `${countLabel(remainingLessonsCount, 'Lesson')} Left · ${countLabel(estRemainingMin, 'Min')}`}
                    </span>
                  </span>
                  {offlinePack && (
                    <span
                      data-offline-ready="true"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '3px 9px',
                        borderRadius: 6,
                        background: 'rgba(74, 222, 128, 0.14)',
                        border: '1px solid rgba(74, 222, 128, 0.42)',
                        color: '#86EFAC',
                        fontSize: 12,
                        fontWeight: 800,
                      }}
                    >
                      <ShieldCheck size={13} color="#4ADE80" aria-hidden="true" />
                      <span>Offline Ready</span>
                    </span>
                  )}
                </div>
              </div>
              <h1 style={{ margin: '6px 0 10px', fontSize: 'clamp(21px, 3vw, 28px)', fontWeight: 900 }}>
                {course.title}
              </h1>

              {/* Course Progress Bar */}
              <div style={{ marginBottom: 12, maxWidth: 460 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#94A3B8', marginBottom: 4 }}>
                  <span>Course Progress: {doneInCourse}/{course.lessons.length} Lessons</span>
                  <strong style={{ color: coursePct === 100 ? '#4ADE80' : '#00D4FF' }}>{coursePct}%</strong>
                </div>
                <div style={{ height: 7, borderRadius: 6, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${coursePct}%`, background: coursePct === 100 ? '#4ADE80' : '#00D4FF', transition: 'width 0.25s ease' }} />
                </div>
              </div>

              {/* Mode Switch: Lesson vs Interactive Lab */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => selectTab('lesson')}
                  style={{
                    minHeight: 44,
                    padding: '0 16px',
                    borderRadius: 8,
                    border: activeTab === 'lesson' ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.22)',
                    background: activeTab === 'lesson' ? 'rgba(0, 212, 255, 0.16)' : 'rgba(255,255,255,0.03)',
                    color: activeTab === 'lesson' ? '#E0F2FE' : '#CBD5E1',
                    fontWeight: 800,
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  Lessons ({course.lessons.length})
                </button>
                <button
                  type="button"
                  onClick={() => selectTab('lab')}
                  style={{
                    minHeight: 44,
                    padding: '0 16px',
                    borderRadius: 8,
                    border: activeTab === 'lab' ? '1px solid #4ADE80' : '1px solid rgba(148,163,184,0.22)',
                    background: activeTab === 'lab' ? 'rgba(74, 222, 128, 0.16)' : 'rgba(255,255,255,0.03)',
                    color: activeTab === 'lab' ? '#86EFAC' : '#CBD5E1',
                    fontWeight: 800,
                    fontSize: 13,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Gamepad2 size={15} aria-hidden="true" />
                  <span>Interactive Lab: {effectiveLabTitle}</span>
                  {labClearedInProgress && (
                    <CheckCircle2 size={14} color="#4ADE80" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {/* In-Lesson Reading Progress Hairline Bar (In-Flow, 3px Cyan) */}
            <div
              role="progressbar"
              aria-label="Lesson And Lab Reading Progress"
              aria-valuenow={readingHairlinePct}
              aria-valuemin={0}
              aria-valuemax={100}
              style={{
                margin: '0 -20px',
                height: 3,
                background: 'rgba(0, 212, 255, 0.14)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${readingHairlinePct}%`,
                  background: 'linear-gradient(90deg, #00D4FF 0%, #38BDF8 65%, #4ADE80 100%)',
                  transition: 'width 0.18s ease-out',
                }}
              />
            </div>
          </header>

          {/* Streak Shield Activated Callout */}
          {shieldActivated && (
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
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: '1 1 260px' }}>
                <ShieldCheck size={20} color="#00D4FF" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                <div style={{ display: 'grid', gap: 3 }}>
                  <div style={{ fontSize: 14, fontWeight: 900, color: '#00D4FF' }}>
                    Streak Shield Activated!
                  </div>
                  <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.45 }}>
                    Your Automatic Streak Shield Covered A 1-Day Gap And Kept Your Academy Study Streak Alive.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShieldActivated(false)}
                style={{
                  minHeight: 36,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: '1px solid rgba(0, 212, 255, 0.45)',
                  background: '#0B1220',
                  color: '#BAE6FD',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Course Completion Celebration Banner */}
          {!phaseLocked && coursePct === 100 && (
            <div
              role="status"
              aria-live="polite"
              style={{
                padding: '16px 18px',
                borderRadius: 8,
                background: 'linear-gradient(135deg, rgba(74, 222, 128, 0.14) 0%, rgba(0, 212, 255, 0.12) 100%)',
                border: '1px solid #4ADE80',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: '1 1 280px' }}>
                <Award size={22} color="#4ADE80" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                <div style={{ display: 'grid', gap: 4 }}>
                  <div style={{ fontSize: 15, fontWeight: 900, color: '#86EFAC' }}>
                    Course {course.number} Complete - All {course.lessons.length} Lessons Mastered!
                  </div>
                  <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.5 }}>
                    You Completed Every Lesson In {course.title}. Lock In Your Mastery With The 10-Question Course Quiz.
                  </div>
                </div>
              </div>
              <Link
                href={`/hub/training/academy/exam/${course.id}`}
                style={{
                  minHeight: 44,
                  padding: '0 16px',
                  borderRadius: 6,
                  background: '#4ADE80',
                  color: '#06101F',
                  fontWeight: 900,
                  fontSize: 13,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Award size={15} aria-hidden="true" />
                <span>Take Course {course.number} Quiz</span>
              </Link>
            </div>
          )}

          {/* Phase Lock Gate (Lessons & Exams remain locked; Interactive Lab Preview stays playable) */}
          {phaseLocked && !canOpenLabPreview && (
            <div style={{ padding: 24, borderRadius: 8, background: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.35)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#93C5FD', fontWeight: 800, fontSize: 15 }}>
                <Lock size={18} aria-hidden="true" />
                <span>Phase {phase.number} Lessons &amp; Exams Are Currently Locked</span>
              </div>
              <p style={{ margin: '8px 0 14px', fontSize: 14, color: '#E2E8F0' }}>
                Pass Phase {phase.number - 1} Boss Exam (≥85%) Or Take The 60-Second Placement Check To Unlock Full Lessons And Quizzes For This Course.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <Link
                  href={`/hub/training/academy/exam/phase-${phase.number - 1}`}
                  style={{
                    minHeight: 44,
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
                  <span>Go To Phase {phase.number - 1} Boss Exam</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
                {effectiveLabId && (
                  <button
                    type="button"
                    onClick={() => selectTab('lab')}
                    style={{
                      minHeight: 44,
                      padding: '0 16px',
                      borderRadius: 8,
                      border: '1px solid rgba(74, 222, 128, 0.45)',
                      background: 'rgba(74, 222, 128, 0.14)',
                      color: '#86EFAC',
                      fontWeight: 800,
                      fontSize: 13.5,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Gamepad2 size={15} aria-hidden="true" />
                    <span>Try Free Interactive Lab Preview</span>
                  </button>
                )}
              </div>
            </div>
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
                    Practice This Interactive Lab Freely Right Now. Pass Phase {phase.number - 1} Boss Exam (≥85%) Or The 60-Second Placement Check To Unlock Phase {phase.number} Lessons And Graded Quizzes.
                  </div>
                </div>
                <Link
                  href="/hub/training/academy"
                  style={{
                    minHeight: 40,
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
                  <span>Academy Roadmap</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>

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
                    background: 'rgba(74, 222, 128, 0.12)',
                    border: '1px solid rgba(74, 222, 128, 0.4)',
                    color: '#86EFAC',
                    fontSize: 13,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <CheckCircle2 size={16} aria-hidden="true" />
                  <span>{labStatusMsg}</span>
                </div>
              )}

              <AcademyWidgetErrorBoundary label={effectiveLabTitle || 'Interactive Course Lab'}>
                <LabDispatcher
                  labId={effectiveLabId}
                  labMode={course.labMode}
                  phaseNumber={phase.number}
                  onComplete={handleLabComplete}
                />
              </AcademyWidgetErrorBoundary>
            </div>
          )}

          {/* Main Content Layout */}
          {!phaseLocked && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 18, alignItems: 'start' }}>
              {/* Syllabus Selector */}
              <aside
                aria-label="Course Lessons"
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background: 'rgba(15, 23, 42, 0.72)',
                  border: '1px solid rgba(148, 163, 184, 0.16)',
                  display: 'grid',
                  gap: 8,
                  maxWidth: 360,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.07em', padding: '0 4px' }}>
                  Course {course.number} Syllabus
                </div>
                {course.lessons.map((l, idx) => {
                  const selected = activeTab === 'lesson' && l.id === activeLessonMeta.id;
                  const done = completedSet.has(l.id);
                  return (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => selectLesson(l.id)}
                      style={{
                        minHeight: 48,
                        padding: '10px 12px',
                        borderRadius: 8,
                        border: selected ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.14)',
                        background: selected ? 'rgba(0, 212, 255, 0.14)' : 'rgba(255,255,255,0.02)',
                        color: '#F1F5F9',
                        textAlign: 'left',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 8,
                      }}
                    >
                      {done ? (
                        <CheckCircle2 size={16} color="#4ADE80" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                      ) : (
                        <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', minWidth: 18 }}>{idx + 1}.</span>
                      )}
                      <span style={{ fontSize: 13, lineHeight: 1.35, fontWeight: selected ? 700 : 500 }}>
                        {l.title}
                      </span>
                    </button>
                  );
                })}

                {/* GTO Training Bridge */}
                <div style={{ marginTop: 8, paddingTop: 10, borderTop: '1px solid rgba(148,163,184,0.16)', display: 'grid', gap: 6 }}>
                  {gtoBridges.length > 0 && (
                    <>
                      <div style={{ fontSize: 12, fontWeight: 800, color: '#60A5FA', display: 'flex', alignItems: 'center', gap: 5 }}>
                        <Sparkles size={13} aria-hidden="true" /> PRACTICE IN GTO TRAINING GAMES
                      </div>
                      {gtoBridges.map((g) => (
                        <Link
                          key={g.id}
                          href={`/hub/training?autoLaunch=${g.id}`}
                          style={{
                            padding: '8px 10px',
                            borderRadius: 8,
                            background: 'rgba(96, 165, 250, 0.1)',
                            border: '1px solid rgba(96, 165, 250, 0.28)',
                            color: '#DBEAFE',
                            fontSize: 12.5,
                            fontWeight: 700,
                            textDecoration: 'none',
                          }}
                        >
                          {g.name} - {g.focus} →
                        </Link>
                      ))}
                    </>
                  )}
                  <Link
                    href="/hub/training/spot-lab"
                    data-academy-spot-lab-bridge="true"
                    style={{
                      padding: '9px 10px',
                      borderRadius: 8,
                      background: 'rgba(14, 165, 233, 0.18)',
                      border: '1px solid #38bdf8',
                      color: '#e2e8f0',
                      fontSize: 12.5,
                      fontWeight: 800,
                      textDecoration: 'none',
                      textAlign: 'center',
                    }}
                  >
                    Open Live V31 Spot Lab →
                  </Link>
                </div>
              </aside>

              {/* Main Lesson OR Interactive Lab Workspace */}
              <div style={{ gridColumn: 'span 2', minWidth: 0 }}>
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
                          background: 'rgba(74, 222, 128, 0.12)',
                          border: '1px solid rgba(74, 222, 128, 0.4)',
                          color: '#86EFAC',
                          fontSize: 13,
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <CheckCircle2 size={16} aria-hidden="true" />
                        <span>{labStatusMsg}</span>
                      </div>
                    )}

                    <AcademyWidgetErrorBoundary label={effectiveLabTitle || 'Interactive Course Lab'}>
                      <LabDispatcher
                        labId={effectiveLabId}
                        labMode={course.labMode}
                        phaseNumber={phase.number}
                        onComplete={handleLabComplete}
                      />
                    </AcademyWidgetErrorBoundary>
                  </div>
                ) : requiresLogin ? (
                  <div style={{ padding: 24, borderRadius: 8, background: 'rgba(15, 23, 42, 0.85)', border: '1px solid rgba(0, 212, 255, 0.3)' }}>
                    <h2 style={{ margin: '0 0 8px' }}>Sign In Free To Continue</h2>
                    <p style={{ margin: '0 0 14px', fontSize: 14, color: '#CBD5E1' }}>
                      You Have Previewed The Opening Lessons! Sign In Free To Unlock All 100 Lessons, 10 Interactive Labs,
                      Server-Graded Boss Exams, And Up To 300 Diamonds In Lifetime Academy Milestones.
                    </p>
                    <Link
                      href={`/auth/login?redirect=${encodeURIComponent(router.asPath)}`}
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
                      Sign In Free To Unlock Full Academy
                    </Link>
                  </div>
                ) : (
                  <>
                    <LessonCanvas
                      key={activeLessonMeta.id}
                      lesson={lessonContent}
                      lessonMeta={activeLessonMeta}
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
                      onRequestPrevLesson={() => {
                        if (prevLessonMeta) {
                          selectLesson(prevLessonMeta.id, { scrollTop: true });
                        }
                      }}
                      hasNextLesson={Boolean(nextLessonMeta)}
                      hasPrevLesson={Boolean(prevLessonMeta)}
                    />

                    {course.id === 'course-2-4' && <FirstSessionChecklist />}

                    {/* Completion & Next Action Bar */}
                    <div
                      style={{
                        marginTop: 18,
                        padding: 16,
                        borderRadius: 8,
                        background: 'rgba(15, 23, 42, 0.88)',
                        border: '1px solid rgba(148, 163, 184, 0.2)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <div style={{ fontSize: 13, color: isCompleted ? '#86EFAC' : '#CBD5E1' }}>
                        {statusMsg || (isCompleted ? 'Completed & Saved To Your Academy Progress.' : 'Finish This Lesson To Advance Your 30-Day Progress.')}
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                        {prevLessonMeta && (
                          <button
                            type="button"
                            onClick={() => selectLesson(prevLessonMeta.id, { scrollTop: true })}
                            style={{
                              minHeight: 46,
                              padding: '0 14px',
                              borderRadius: 8,
                              border: '1px solid rgba(148,163,184,0.3)',
                              background: 'rgba(255,255,255,0.04)',
                              color: '#E2E8F0',
                              fontWeight: 700,
                              fontSize: 13,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                            }}
                          >
                            <ArrowLeft size={14} aria-hidden="true" />
                            <span>Prev</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => markLessonComplete(false, Boolean(nextLessonMeta))}
                          style={{
                            minHeight: 46,
                            padding: '0 18px',
                            borderRadius: 8,
                            border: 'none',
                            background: isCompleted ? '#4ADE80' : '#00D4FF',
                            color: '#06101F',
                            fontWeight: 800,
                            fontSize: 13.5,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <CheckCircle2 size={16} aria-hidden="true" />
                          <span>
                            {saving
                              ? 'Saving...'
                              : isCompleted
                                ? 'Completed'
                                : nextLessonMeta
                                  ? 'Complete & Next Lesson'
                                  : 'Mark Lesson Complete'}
                          </span>
                        </button>

                        {nextLessonMeta ? (
                          <button
                            type="button"
                            onClick={() => selectLesson(nextLessonMeta.id, { scrollTop: true })}
                            style={{
                              minHeight: 46,
                              padding: '0 16px',
                              borderRadius: 8,
                              border: '1px solid rgba(148,163,184,0.3)',
                              background: 'rgba(255,255,255,0.05)',
                              color: '#F1F5F9',
                              fontWeight: 700,
                              fontSize: 13.5,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                            }}
                          >
                            <span>Next Lesson</span>
                            <ArrowRight size={15} aria-hidden="true" />
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => selectTab('lab', { scrollTop: true })}
                              style={{
                                minHeight: 46,
                                padding: '0 16px',
                                borderRadius: 8,
                                border: '1px solid rgba(74, 222, 128, 0.45)',
                                background: 'rgba(74, 222, 128, 0.14)',
                                color: '#86EFAC',
                                fontWeight: 800,
                                fontSize: 13.5,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                              }}
                            >
                              <Gamepad2 size={15} aria-hidden="true" />
                              <span>Open Course Lab</span>
                            </button>
                            {nextCourseMeta && nextCourseMeta.phaseId === phase.id && (
                              <Link
                                href={`/hub/training/academy/${nextCourseMeta.phaseId}/${nextCourseMeta.id}`}
                                style={{
                                  minHeight: 46,
                                  padding: '0 16px',
                                  borderRadius: 8,
                                  border: '1px solid rgba(56, 189, 248, 0.4)',
                                  background: 'rgba(56, 189, 248, 0.12)',
                                  color: '#BAE6FD',
                                  fontWeight: 700,
                                  fontSize: 13,
                                  textDecoration: 'none',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 6,
                                }}
                              >
                                <span>Next: Course {nextCourseMeta.number}</span>
                                <ArrowRight size={14} aria-hidden="true" />
                              </Link>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    <AcademyWidgetErrorBoundary label="Jarvis Beginner Tutor">
                      <JarvisBeginnerTutor
                        lessonId={activeLessonMeta.id}
                        phaseNumber={phase.number}
                        lessonTitle={activeLessonMeta.title}
                      />
                    </AcademyWidgetErrorBoundary>
                  </>
                )}
              </div>
            </div>
          )}
        </main>
      </HubPageShell>

      {/* Mobile Sticky Bottom Lesson Action Bar */}
      {!phaseLocked && activeTab === 'lesson' && !requiresLogin && (
        <nav
          className="sp-academy-mobile-action-bar"
          aria-label="Mobile Lesson Navigation"
        >
          <button
            type="button"
            disabled={!prevLessonMeta}
            onClick={() => {
              if (!prevLessonMeta) return;
              selectLesson(prevLessonMeta.id, { scrollTop: true });
            }}
            style={{
              minHeight: 44,
              padding: '0 12px',
              borderRadius: 6,
              border: '1px solid rgba(148, 163, 184, 0.32)',
              background: '#06101F',
              color: prevLessonMeta ? '#E2E8F0' : '#94A3B8',
              opacity: prevLessonMeta ? 1 : 0.45,
              fontSize: 12.5,
              fontWeight: 800,
              cursor: prevLessonMeta ? 'pointer' : 'not-allowed',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Prev</span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => markLessonComplete(false, Boolean(nextLessonMeta))}
            style={{
              flex: 1,
              minHeight: 44,
              padding: '0 12px',
              borderRadius: 6,
              border: 'none',
              background: isCompleted ? '#4ADE80' : '#00D4FF',
              color: '#06101F',
              fontSize: 12.5,
              fontWeight: 900,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <CheckCircle2 size={15} aria-hidden="true" />
            <span>{saving ? 'Saving...' : isCompleted ? 'Completed' : 'Mark Complete'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (nextLessonMeta) {
                selectLesson(nextLessonMeta.id, { scrollTop: true });
              } else {
                selectTab('lab', { scrollTop: true });
              }
            }}
            style={{
              minHeight: 44,
              padding: '0 12px',
              borderRadius: 6,
              border: '1px solid rgba(56, 189, 248, 0.4)',
              background: '#06101F',
              color: '#BAE6FD',
              fontSize: 12.5,
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <span>{nextLessonMeta ? 'Next' : 'Lab'}</span>
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        </nav>
      )}

      {cheatSheetOpen && (
        <CheatSheetDrawer isOpen={cheatSheetOpen} onClose={() => setCheatSheetOpen(false)} />
      )}
      {lingoOpen && (
        <LingoEncyclopediaModal isOpen={lingoOpen} onClose={() => setLingoOpen(false)} />
      )}
    </PageTransition>
  );
}

export async function getServerSideProps({ params }) {
  const phaseId = typeof params?.phaseId === 'string' ? params.phaseId : '';
  const courseId = typeof params?.courseId === 'string' ? params.courseId : '';
  const phase = getPhaseById(phaseId);
  const course = getCourseById(courseId);

  if (!phase || !course || course.phaseId !== phase.id) {
    return { notFound: true };
  }

  const lessonIds = (course.lessons || []).map((l) => l.id);
  const ssrLessons = await loadCourseLessonMap(phase.id, lessonIds);

  return {
    props: {
      initialPhaseId: phase.id,
      initialCourseId: course.id,
      ssrLessons,
    },
  };
}
